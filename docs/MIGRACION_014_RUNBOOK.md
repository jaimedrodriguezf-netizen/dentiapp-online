# Runbook — Migración 014 (estados de agenda)

Migration: `supabase/migrations/014_appointment_status_flow.sql`
Riesgo: **alto**. Modifica un tipo ENUM en producción. Afecta el cambio de estado de turnos.
Tiempo estimado: 2 minutos + verificación.

## 0. Antes de empezar

- [ ] Confirmá que tenés un backup o snapshot reciente de la base (Supabase → Settings → Database → Backups).
- [ ] Avisá al equipo: durante la ventana, el botón "Iniciar" de la agenda seguirá fallando hasta que la migración corra.
- [ ] Verificá que no haya otra migración sin aplicar por delante.

```bash
supabase migration list
```

## Qué hace la migración

Agrega dos valores al enum `appointment_status`:

```
'waiting_room'   -- sala de espera
'in_chair'       -- en el sillón
```

**No elimina nada.** `confirmed` y `no_show` se conservan porque existen filas con esos valores y quitar valores de un enum en PostgreSQL deja la columna inutilizable.

Es idempotente: `ADD VALUE IF NOT EXISTS` permite re-ejecutarla sin error.

## Aplicar

### Vía CLI (recomendada)

```bash
supabase link --project-ref <TU_PROJECT_REF>
supabase db push
```

### Vía psql (si no usás la CLI)

```bash
psql "$SUPABASE_DB_URL" -f supabase/migrations/014_appointment_status_flow.sql
```

> `ALTER TYPE ... ADD VALUE` dentro de una transacción es válido en PostgreSQL 12+ siempre que el valor nuevo **no se use en esa misma transacción**. Esta migración solo agrega valores, no los usa.

## Verificación 1 — el enum tiene los 7 valores

```sql
SELECT unnest(enum_range(NULL::public.appointment_status))::text AS estado;
```

Esperado, en cualquier orden:

```
scheduled · confirmed · waiting_room · in_chair · completed · cancelled · no_show
```

**Falla si** devuelve 5 valores: la migración no corrió.
**Falla si** `waiting_room` o `in_chair` aparecen dos veces: se aplicó dos veces con un `ALTER` sin `IF NOT EXISTS`; revisá la versión del archivo.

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

**Falla si** aparece algún valor fuera de los 7 (por ejemplo `in_progress`, que escribía la UI antes del arreglo). Si existiera:

```sql
UPDATE public.appointments SET status = 'scheduled' WHERE status::text = 'in_progress';
```

## Rollback

PostgreSQL **no permite quitar valores** de un enum. Para revertir hay que recrear el tipo:

```sql
BEGIN;
ALTER TYPE public.appointment_status RENAME TO appointment_status_old;
CREATE TYPE public.appointment_status AS ENUM (
  'scheduled','confirmed','completed','cancelled','no_show'
);
ALTER TABLE public.appointments ALTER COLUMN status DROP DEFAULT;
ALTER TABLE public.appointments
  ALTER COLUMN status TYPE public.appointment_status
  USING status::text::public.appointment_status;
ALTER TABLE public.appointments ALTER COLUMN status SET DEFAULT 'scheduled';
DROP TYPE public.appointment_status_old;
COMMIT;
```

**Antes de ejecutar el rollback**, migrá las filas con `waiting_room`/`in_chair` a otro estado, o el `USING` va a fallar:

```sql
UPDATE public.appointments
   SET status = 'scheduled'
 WHERE status::text IN ('waiting_room','in_chair');
```

Rollback del código: `git revert b35d5f6 f269a78` (o volver a `6efeeed`).

## Si algo falla

| Síntoma | Causa probable | Acción |
| --- | --- | --- |
| `invalid input value for enum appointment_status` en el log | migración no aplicada | aplicar y reintentar |
| `ALTER TYPE ... cannot run inside a transaction block` | PostgreSQL < 12 | recrear el tipo con el bloque de rollback, con los 7 valores |
| El botón Iniciar no hace nada y no muestra error | frontend viejo | verificar que el deploy incluya `b35d5f6` |
| Turnos con `in_progress` en la base | datos escritos por la UI vieja | el UPDATE de la Verificación 3 |
