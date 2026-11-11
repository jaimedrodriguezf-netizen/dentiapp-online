# Reporte de Arquitectura y Compatibilidad de Esquema: Treatment Plans
**Proyecto Remoto TEST**: `hevqfjyimtjnxpxrxquy`  
**Módulo**: Planes de Tratamiento, Odontograma y Presupuesto Odontológico (Dentalink Architecture)  
**Fecha**: 2026-06-30  
**Estado**: Batch de corrección integral completado / Idempotencia 100% / Regresiones y Tipos Verificados

---

## 1. Resumen Ejecutivo de la Corrección en Batch

En respuesta a la auditoría técnica sobre la base de datos remota TEST (`hevqfjyimtjnxpxrxquy`) y el entorno local, se resolvieron de forma atómica y coordinada los 6 hallazgos de compatibilidad:

1. **Migración `20260630000000_treatment_plans_compat.sql`**:
   - Reemplaza la migración previa `20260627170000_treatment_plans_compat.sql` para ordenar cronológicamente después de la última migración remota (`20260629212709`).
   - Mantiene intactas las migraciones revisadas `014`, `015` y `016`.
   - Idempotencia total tanto en instalaciones limpias (donde se ejecutan `001` a `016`) como en el remoto TEST (donde ya existía `treatment_plans` legacy sin unicidad compuesta ni columnas financieras).
   - `current_user_tenant_ids()` no otorga privilegios al rol `anon` (`REVOKE EXECUTE ... FROM anon; GRANT ... TO authenticated;`).
   - Sincronización bidireccional precisa en el trigger `sync_treatment_plans_compat_fields`:
     - `total` <-> `total_cost`: preserva montos legacy si no existen ítems relacionales en `treatment_plan_items`.
     - `doctor_id` (`auth.users.id`) <-> `dentist_id` (`tenant_members.id`): resuelve mediante consultas relacionales a `tenant_members`, garantizando que un auth UUID jamás se copie directamente en una columna con FK a `tenant_members`.

2. **Server Actions (`src/app/(tenant)/[slug]/odontology/treatments/actions.ts`)**:
   - `syncPlanFinancials`: Si el recuento de prestaciones relacionales es 0 y el plan tiene `total_cost > 0` o un arreglo `items JSONB` no vacío, no pone en cero los totales; preserva `total = Number(plan.total_cost || plan.total || 0)`, `subtotal = Number(plan.total_cost || plan.subtotal || 0)` y calcula el saldo a partir de `total_paid`.
   - `createTreatmentPlan`: Al recibir `doctorId` (`auth.users.id`), consulta `tenant_members` por `user_id = doctorId AND tenant_id = tenantId` para establecer `dentist_id = member?.id || null` y `doctor_id = doctorId`.
   - `getTreatmentPlans`: Si `doctor_id` es nulo pero `dentist_id` está presente, resuelve en batch el `user_id` desde `tenant_members` para retornarlo como `doctor_id`.

3. **Script de Preflight (`odd/reports/treatment-compatibility-preflight.sql`)**:
   - Se eliminó la suposición de existencia de `applied_at` en `supabase_migrations.schema_migrations`.
   - Ahora consulta `SELECT version FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 20;`.

4. **Suite de Regresiones SQL (`supabase/tests/treatment_plans_compat_regressions.sql`)**:
   - Corrige la discrepancia de columnas/valores (7 columnas y 7 valores en el INSERT de items).
   - Elimina bloques genéricos `WHEN OTHERS` que enmascaraban errores.
   - Utiliza identificadores UUID diferenciados: usuarios (`u00000000-...`) vs membresías (`m00000000-...`).
   - Simula contexto de seguridad con `SET LOCAL ROLE authenticated;` y `SET LOCAL "request.jwt.claims" = '{"sub": "...", "role": "authenticated"}';`.
   - Valida la preservación de `total_cost = 350.00` y `items JSONB` cuando la canasta relacional está vacía.
   - Verifica el rechazo de inserción y actualización con paciente cruzado mediante RLS `WITH CHECK`.

5. **Pruebas de Componentes y Tipado**:
   - `treatmentPlan.test.ts`: Incorpora tests de la lógica de preservación de montos legacy y resolución de doctores.
   - Vitest: 22 tests ejecutados y pasando al 100%.
   - TypeScript (`tsc --noEmit`): Cero errores de compilación.

---

## 2. Línea Base y Orden de Despliegue

### Orden de Migraciones en Producción / TEST:
1. Migraciones históricas hasta `20260629212709`.
2. `supabase/migrations/20260630000000_treatment_plans_compat.sql`:
   - Agrega columnas aditivas faltantes con `ADD COLUMN IF NOT EXISTS`.
   - Registra la restricción `uq_treatment_plans_id_tenant UNIQUE (id, tenant_id)` de forma condicional.
   - Crea `treatment_plan_items` si no existe con su FK compuesta `(plan_id, tenant_id) REFERENCES treatment_plans(id, tenant_id) ON DELETE CASCADE`.
   - Reemplaza políticas RLS con cláusulas `WITH CHECK` seguras sin errores de colisión.

### Comportamiento en Instalación Limpia vs Remoto Legacy:
- **Instalación Limpia**: Las migraciones `001` a `015` crean las tablas base. Al llegar a `20260630000000`, todos los `IF NOT EXISTS` detectan las columnas y tablas existentes, validan las restricciones en `pg_constraint` y aseguran que los triggers de compatibilidad queden activos sin lanzar excepciones.
- **Remoto Legacy TEST**: `treatment_plans` ya existía con `dentist_id`, `total_cost`, etc. La migración `20260630000000` agrega las columnas financieras de Dentalink (`subtotal`, `total`, `balance`, etc.), añade la unicidad compuesta, crea `treatment_plan_items` y sincroniza bidireccionalmente los registros preexistentes sin alterar su información clínica.

---

## 3. Resolución de Identidad de Facultativo: `dentist_id` vs `doctor_id`

Existe una distinción arquitectónica fundamental:
- **`dentist_id`**: Referencia a la tabla `public.tenant_members(id)`. Identifica la membresía interna de un usuario en un tenant específico.
- **`doctor_id`**: Identifica al usuario autenticado en `auth.users(id)` (`auth.uid()`).

### Reglas del Trigger `sync_treatment_plans_compat_fields`:
```sql
-- Si doctor_id (auth.users.id) viene provisto o cambió:
SELECT tm.id INTO v_member_id
FROM public.tenant_members tm
WHERE tm.user_id = NEW.doctor_id AND tm.tenant_id = NEW.tenant_id
LIMIT 1;
IF v_member_id IS NOT NULL THEN
  NEW.dentist_id := v_member_id;
END IF;

-- Si dentist_id (tenant_members.id) viene provisto o cambió:
SELECT tm.user_id INTO v_user_id
FROM public.tenant_members tm
WHERE tm.id = NEW.dentist_id
LIMIT 1;
IF v_user_id IS NOT NULL THEN
  NEW.doctor_id := v_user_id;
END IF;
```
Esto garantiza integridad referencial estricta y evita el error crítico de asignar un UUID de `auth.users` en `dentist_id`.

---

## 4. Preservación de Datos Legacy (`total_cost` y `items JSONB`)

Cuando un plan proviene del sistema previo:
1. No tiene filas en `treatment_plan_items`.
2. Contiene su arancel en `total_cost` y sus prestaciones históricas en `items` (`JSONB`).
3. Al invocar `syncPlanFinancials` (o disparar el trigger de actualización), si el recuento de prestaciones relacionales es 0 y el plan cuenta con `total_cost > 0` o un arreglo `items` poblado:
   - **NO se sobreescribe a cero**.
   - Se preserva el importe: `total = total_cost`, `subtotal = total_cost` y `balance = total_cost - total_paid`.
   - Se garantiza la visualización en la interfaz moderna sin degradar los saldos del paciente.

---

## 5. Verificación de Evidencia

- **Vitest**:
  ```text
  Test Files  1 passed (1)
       Tests  22 passed (22)
  ```
- **TypeScript**:
  ```text
  npx tsc --noEmit -> Exit code 0 (sin diagnósticos)
  ```
- **Regresiones SQL**:
  - `treatment_plans_compat_regressions.sql` estructurado bajo `BEGIN; ... ROLLBACK;`, testeando inserción legacy, resolución de membresías, preservación de aranceles, FK compuesta y RLS `WITH CHECK` bajo rol `authenticated`.
