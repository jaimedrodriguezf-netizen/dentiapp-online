# Runbook — Migración 014 (estados de agenda, modelo text + CHECK)

Migration: `supabase/migrations/014_appointment_status_flow.sql`
Riesgo: **medio**. No recrea tipos: reemplaza el CHECK de `appointments.status` y traduce filas.
Afecta el cambio de estado de turnos.
Tiempo estimado: 2 minutos + verificación.

## Modelo real (importante)

Producción **no tiene** el enum `public.appointment_status`. El estado del turno es:

```sql
public.appointments.status  text NOT NULL DEFAULT 'scheduled'
CONSTRAINT appointments_status_check CHECK (status = ANY (ARRAY[
  'scheduled','confirmed','in_progress','completed','cancelled','no_show'
]))
```

Esta migración deja el CHECK con los **7** valores del flujo operativo:

```
scheduled · confirmed · waiting_room · in_chair · completed · cancelled · no_show
```

`in_progress` desaparece del CHECK porque se traduce a `in_chair` (mismo concepto:
"en atención"). No se pierde ningún turno.

## 0. Antes de empezar

- [ ] Confirmá que tenés un backup o snapshot reciente de la base (Supabase → Settings → Database → Backups).
- [ ] Contá cuántos turnos se van a renombrar (la migración también lo informa con `RAISE NOTICE`):

```sql
SELECT count(*) AS turnos_in_progress
FROM public.appointments
WHERE status = 'in_progress';
```

**Este UPDATE es irreversible en cuanto al dato**: después de aplicar, esos turnos
quedan como `in_chair` y ya no se distingue cuáles eran `in_progress`. Si necesitás
conservar esa diferencia, copiá los ids antes (o restaurá desde backup):

```sql
SELECT id FROM public.appointments WHERE status = 'in_progress';
```

- [ ] Avisá al equipo: durante la ventana, el botón "Iniciar" de la agenda seguirá fallando hasta que la migración corra.
- [ ] Verificá que no haya otra migración sin aplicar por delante.

```bash
supabase migration list
```

## Qué hace la migración

1. **Guardia**: consulta `information_schema.columns` y exige que
   `appointments.status` sea `text`. Si en otro entorno fuera un enum (u otro
   tipo), aborta con un mensaje claro sin tocar nada.
2. `DROP CONSTRAINT IF EXISTS appointments_status_check`.
3. `UPDATE appointments SET status = 'in_chair' WHERE status = 'in_progress'`.
4. `ADD CONSTRAINT appointments_status_check` con los 7 valores.

**El orden no es casual.** El CHECK viejo **no admite `in_chair`**, así que la
traducción no puede correr antes de soltar la constraint: PostgreSQL la
rechazaría con `violates check constraint "appointments_status_check"`. Por eso
se suelta el CHECK, se traduce y recién entonces se agrega el nuevo (que valida
las filas ya traducidas).

Es idempotente: `DROP IF EXISTS` + `UPDATE` acotado + `ADD`. Re-ejecutarla es
seguro. Si la migración se interrumpe entre el `DROP` y el `ADD`, la tabla queda
temporalmente sin CHECK; volver a aplicarla la deja consistente.

No usa `ALTER TYPE` en ninguna forma.

## Aplicar

### Vía CLI (recomendada)

```bash
supabase link --project-ref <TU_PROJECT_REF>
supabase db push
```

### Vía psql (si no usás la CLI)

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/014_appointment_status_flow.sql
```

> No hace falta ninguna consideración de transacciones de `ALTER TYPE`: ya no se
> usan tipos enum.

## Verificación 1 — el CHECK tiene los 7 valores

```sql
SELECT pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.appointments'::regclass
  AND conname  = 'appointments_status_check';
```

Esperado: un `CHECK` con exactamente
`scheduled, confirmed, waiting_room, in_chair, completed, cancelled, no_show`.

También podés correr el health check (la sección 1 lo valida y compara el set):

```bash
psql "$SUPABASE_DB_URL" -f supabase/scripts/verify-schema-health.sql
```

**Falla si** el constraint no existe o si sigue apareciendo `in_progress`.
**Falla si** `appointments.status` no es `text` (la guardia habría abortado).

## Verificación 2 — el flujo funciona de punta a punta

En la app, con un turno en estado `scheduled`:

- [ ] Pulsá **Iniciar**. El turno pasa a "En atención" y aparece el botón **Completar**.
- [ ] Si falla, ahora **se ve el mensaje de error** debajo del botón (antes el fallo era invisible).
- [ ] Pulsá **Completar** → estado "Atendido".
- [ ] En el dashboard, el paciente en atención aparece como **"En Atención"** y suma en el contador del día.
- [ ] En la vista semanal, el turno en sillón se muestra "En atención" con color azul, no "Pendiente" ni el literal `in_chair`.

## Verificación 3 — la base no quedó sucia

```sql
SELECT status, count(*) FROM public.appointments GROUP BY status ORDER BY 2 DESC;
```

**Falla si** aparece algún valor fuera de los 7. En particular:

```sql
SELECT count(*) FROM public.appointments WHERE status = 'in_progress';  -- debe dar 0
```

Los turnos que estaban en `in_progress` ahora figuran como `in_chair` (traducción
intencional). Si necesitás distinguirlos retroactivamente, solo el backup los
conserva.

## Rollback

El rollback es **trivial**: no hay tipo que recrear, solo volver al CHECK anterior
(los 6 valores del snapshot, con `in_progress`).

```sql
BEGIN;
ALTER TABLE public.appointments
  DROP CONSTRAINT IF EXISTS appointments_status_check;
ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_status_check
  CHECK (status = ANY (ARRAY[
    'scheduled','confirmed','in_progress','completed','cancelled','no_show'
  ]));
COMMIT;
```

**Ojo con los datos**: el CHECK anterior acepta `in_progress`, pero ya no hay filas
con ese valor porque la migración las tradujo a `in_chair`. Revertir el constraint
**no** revierte esa traducción. Si además querés recuperar el estado anterior de
los turnos, restaurá desde el backup (o aplicá el UPDATE inverso con la lista de
ids que hayas guardado en el paso 0; no hay forma de adivinarla después).

Rollback del código: `git revert b35d5f6 f269a78` (o volver a `6efeeed`).

## Si algo falla

| Síntoma | Causa probable | Acción |
| --- | --- | --- |
| `014: se esperaba appointments.status de tipo text ... y es "appointment_status"` | otro entorno con enum (modelo viejo) | no aplicar esta migración ahí; usar la versión de enum o convertir el modelo a text+CHECK primero |
| `014: no existe public.appointments.status` | falta la baseline | aplicar `supabase/migrations/000_baseline.sql` |
| `014: N turno(s) con estados fuera de los 7 esperados` | datos con estados desconocidos | corregir esas filas y reaplicar (la tabla queda sin CHECK hasta que termine) |
| `violates check constraint "appointments_status_check"` al insertar/actualizar desde la app | la app envía `in_progress` (frontend viejo) | deployar la versión del código que usa los 7 estados |
| El botón Iniciar no hace nada y no muestra error | frontend viejo | verificar que el deploy incluya `b35d5f6` |
