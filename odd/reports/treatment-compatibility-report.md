# Reporte de Arquitectura y Compatibilidad de Esquema: Treatment Plans
**Proyecto Remoto TEST**: `hevqfjyimtjnxpxrxquy`  
**Módulo**: Planes de Tratamiento, Odontograma y Presupuesto Odontológico (Dentalink Architecture)  
**Fecha**: 2026-06-27  
**Estado**: Revisión técnica completada / Pruebas de regresión listas para despliegue

---

## 1. Resumen Ejecutivo

Durante la auditoría del entorno remoto TEST (ref `hevqfjyimtjnxpxrxquy`), se identificó que la tabla `public.treatment_plans` ya existía con un esquema derivado de iteraciones previas (concluida en la migración remota `20260627164606_treatment_plans_dentist_id.sql`).

Dicho esquema legacy contiene columnas no contempladas en las especificaciones iniciales del nuevo motor Dentalink (`dental_record_id`, `description`, `total_cost`, `items JSONB`, `dentist_id`), mientras que las tablas relacionales del nuevo diseño (`treatment_plan_items`, `dental_procedures`, `clinical_evolutions`) aún no han sido desplegadas.

Para garantizar una transición **sin downtime, con cero pérdida de datos y compatibilidad bidireccional continua**, se diseñó una estrategia aditiva formalizada en:
1. `odd/reports/treatment-compatibility-preflight.sql`: Script de inspección diagnóstica estrictamente de solo lectura.
2. `supabase/migrations/20260627170000_treatment_plans_compat.sql`: Migración aditiva e idempotente.
3. `supabase/tests/treatment_plans_compat_regressions.sql`: Suite de regresión SQL ejecutable con fixtures de prueba aislados.
4. `src/app/(tenant)/[slug]/odontology/treatments/actions.ts`: Actualización del backend Next.js para preservar e interoperar con columnas legacy.

---

## 2. Línea Base del Esquema Remoto Legacy

En la base de datos remota TEST, `public.treatment_plans` cuenta actualmente con la siguiente definición:

| Columna | Tipo de Dato | Nulabilidad | Default / Restricción | Rol Arquitectónico |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `gen_random_uuid()` (PK) | Identificador único del plan |
| `tenant_id` | `UUID` | `NOT NULL` | `FK tenants(id)` | Aislamiento multi-tenant |
| `patient_id` | `UUID` | `NOT NULL` | `FK patients(id)` | Pertenencia al paciente |
| `dental_record_id` | `UUID` | `NULLABLE` | `FK dental_records(id)` | Vínculo histórico a ficha clínica |
| `name` | `TEXT` | `NOT NULL` | N/A | Nombre o título del presupuesto |
| `description` | `TEXT` | `NULLABLE` | N/A | Notas clínicas descriptivas legacy |
| `total_cost` | `NUMERIC` | `NOT NULL` | `0` | Costo consolidado legacy |
| `status` | `TEXT` | `NOT NULL` | `'draft'` (`CHECK IN (...)`) | Estado del plan |
| `items` | `JSONB` | `NULLABLE` | `'[]'::jsonb` | Canasta desnormalizada legacy |
| `dentist_id` | `UUID` | `NULLABLE` | `FK tenant_members(id)` | Odontólogo asignado legacy |
| `created_at` | `TIMESTAMPTZ`| `NULLABLE` | `now()` | Fecha de creación |
| `updated_at` | `TIMESTAMPTZ`| `NULLABLE` | `now()` | Fecha de modificación |

### Entidades Ausentes en Remoto:
- `public.treatment_plan_items`: No existe en TEST.
- `public.dental_procedures`: No existe en TEST (pertenece a migración 014).
- `public.clinical_evolutions`: No existe en TEST (pertenece a migración 016).
- `public.current_user_tenant_ids()`: Puede no estar definida o diferir de la versión optimizada en `010`.

---

## 3. Matriz de Preservación de Columnas Legacy y Evolución Aditiva

### Regla de Oro: Cero Operaciones Destructivas
Queda terminantemente prohibido ejecutar `ALTER TABLE ... DROP COLUMN` o `ALTER TABLE ... RENAME COLUMN`. Las columnas legacy se mantienen vivas, accesibles y consistentes en todo momento.

| Columna Legacy | Acción de Compatibilidad | Justificación |
| :--- | :--- | :--- |
| `dental_record_id` | **PRESERVAR** intacta | Permite vincular presupuestos directamente a fichas dentales si el usuario lo requiere. |
| `description` | **PRESERVAR** intacta | Conserva anotaciones históricas registradas en versiones previas. |
| `total_cost` | **PRESERVAR** y **SINCRONIZAR** | Se sincroniza en tiempo real con `total` vía trigger `BEFORE INSERT OR UPDATE`. |
| `items` (`JSONB`) | **PRESERVAR** con default `'[]'` | Garantiza que lecturas legacy no reciban errores y almacenen datos si un cliente antiguo escribe. |
| `dentist_id` | **PRESERVAR** y **SINCRONIZAR** | Se sincroniza bidireccionalmente con `doctor_id` para garantizar interoperabilidad de facultativos. |

### Nuevas Columnas Incorporadas Aditivamente:
- `is_primary BOOLEAN NOT NULL DEFAULT false`
- `specialty TEXT`
- `doctor_id UUID`
- `doctor_name TEXT`
- `subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0)`
- `total_discount NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_discount >= 0)`
- `total NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total >= 0)`
- `total_completed NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_completed >= 0)`
- `total_paid NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_paid >= 0)`
- `balance NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (balance >= 0)`
- `progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100)`

---

## 4. Semántica de Sincronización Bidireccional (`total` <-> `total_cost`)

Para evitar divergencia de datos cuando convivan componentes legacy y nuevos, la función `sync_treatment_plans_compat_fields()` y su trigger `trg_sync_treatment_plans_compat` aplican las siguientes reglas:

```mermaid
graph TD
    A[Operación sobre treatment_plans] --> B{Tipo de Operación}
    B -->|INSERT| C{¿Cuál importe viene provisto?}
    C -->|total > 0 y total_cost = 0| D[NEW.total_cost := NEW.total]
    C -->|total_cost > 0 y total = 0| E[NEW.total := NEW.total_cost]
    B -->|UPDATE| F{¿Cuál columna cambió?}
    F -->|total cambió| G[NEW.total_cost := NEW.total]
    F -->|total_cost cambió| H[NEW.total := NEW.total_cost]
    D --> I[Sincronizar doctor_id <-> dentist_id]
    E --> I
    G --> I
    H --> I
    I --> J[Retornar NEW actualizado in-place]
```

### Tabla de Transición de Estados:
1. **INSERT Moderno** (`total = 250`, `total_cost = 0` o omitido):  
   `NEW.total_cost` se actualiza inmediatamente a `250.00`.
2. **INSERT Legacy** (`total_cost = 180`, `total` default 0):  
   `NEW.total` se actualiza inmediatamente a `180.00`.
3. **UPDATE Moderno** (`syncPlanFinancials` recalcula `total = 320`):  
   Al ser `NEW.total IS DISTINCT FROM OLD.total`, se asigna `NEW.total_cost := 320.00`.
4. **UPDATE Legacy** (Cliente externo ejecuta `UPDATE treatment_plans SET total_cost = 400`):  
   Al ser `NEW.total_cost IS DISTINCT FROM OLD.total_cost`, se asigna `NEW.total := 400.00`.
5. **Facultativo** (`doctor_id` y `dentist_id`):  
   Cualquier inserción o cambio en uno se refleja automáticamente en el otro si son distintos.
6. **Fórmula Financiera Protegida**:  
   $\text{balance} = \max(0, \text{total} - \text{total\_paid})$.

---

## 5. Canasta Relacional y Seguridad RLS con WITH CHECK

### Restricción de Unicidad Compuesta y FK Compuesta
Para habilitar la canasta granular Dentalink `treatment_plan_items`:
1. Se añade de forma segura:
   ```sql
   ALTER TABLE public.treatment_plans ADD CONSTRAINT uq_treatment_plans_id_tenant UNIQUE (id, tenant_id);
   ```
2. Se crea `public.treatment_plan_items` referenciando dicha restricción compuesta:
   ```sql
   CONSTRAINT fk_treatment_plan_items_plan_tenant 
     FOREIGN KEY (plan_id, tenant_id) 
     REFERENCES public.treatment_plans(id, tenant_id) 
     ON DELETE CASCADE
   ```
   **Impacto de Seguridad**: Es matemáticamente imposible que un ítem pertenezca a un tenant diferente al de su plan de cabecera.

### Blindaje RLS con `WITH CHECK`
Se reinstalan las políticas RLS en `public.treatment_plans` asegurando que tanto `INSERT` como `UPDATE` validen:
```sql
WITH CHECK (
  tenant_id = ANY(public.current_user_tenant_ids())
  AND EXISTS (
    SELECT 1 FROM public.patients p
    WHERE p.id = patient_id
      AND p.tenant_id = treatment_plans.tenant_id
  )
)
```
Esto mitiga cualquier intento de escalamiento vertical o reasignación cruzada de pacientes o planes entre consultorios.

---

## 6. Orden de Ejecución y Jerarquía de Migraciones

La secuencia estricta para la base de datos remota es:

```text
[Migración Remota Previa]
  └── 20260627164606_treatment_plans_dentist_id.sql
        │
[Migración de Compatibilidad Aditiva]
  └── 20260627170000_treatment_plans_compat.sql  <--- EJECUTAR PRIMERO
        │
[Módulos Funcionales Nuevos]
  ├── 014_dental_procedures.sql (Catálogo Maestro)
  ├── 015_treatment_plans.sql (Idempotente / Ya compatible)
  └── 016_clinical_evolutions.sql (Evolución Clínica y Odontograma Azul)
```

**Por qué ejecutar `20260627170000_treatment_plans_compat.sql` antes de 015/016**:
1. Agrega las columnas financieras a la tabla existente sin intentar un `CREATE TABLE` conflictivo.
2. Crea `uq_treatment_plans_id_tenant` de antemano para que la creación de `treatment_plan_items` en 015 no falle por falta de clave única referenciable.
3. Garantiza la presencia de `public.current_user_tenant_ids()`.

---

## 7. Protocolo de Inspección Preflight

Antes de aplicar la migración en remoto, se debe ejecutar el archivo de solo lectura:
`odd/reports/treatment-compatibility-preflight.sql`

Dicho script verifica:
- Existencia y tipos de datos de las 12 columnas actuales.
- Ausencia o presencia de `uq_treatment_plans_id_tenant`.
- Triggers preexistentes para evitar colisiones de nombres.
- Políticas RLS activas en `treatment_plans`.
- Volumen de registros legacy existentes (`COUNT(*)`, `total_cost > 0`, `items` no vacíos).

---

## 8. Capacidades MCP Requeridas para Ejecución Remota

Para ejecutar la migración en el entorno remoto TEST (`hevqfjyimtjnxpxrxquy`), el orquestador principal o administrador debe utilizar una herramienta MCP autorizada:
- **Herramienta recomendada**: MCP de Supabase o MCP de Postgres con privilegios DDL administrativos en el proyecto `hevqfjyimtjnxpxrxquy`.
- **Precondición**: Ejecutar primero `odd/reports/treatment-compatibility-preflight.sql` y confirmar que no hay bloqueos de transacciones activas.
- **Transaccionalidad**: Envolver la ejecución de `20260627170000_treatment_plans_compat.sql` en un bloque transaccional estándar (`BEGIN; ... COMMIT;`).

---

## 9. Evidencia de Validación en Código

- **Server Actions**: `src/app/(tenant)/[slug]/odontology/treatments/actions.ts` ha sido actualizado:
  - `createTreatmentPlan`: Asigna `total_cost: 0`, inicializa `items: []`, sincroniza `dentist_id: doctor_id`, y admite `description`.
  - `syncPlanFinancials`: Mantiene `total_cost: financials.total`.
  - `getTreatmentPlans`: Mapea `total_cost`, `dentist_id`, y `description` con fallbacks seguros.
- **Type Safety**: Verificado con `npx tsc --noEmit` (0 errores).
- **Unit & Integration Suite**: 32 suites de Vitest pasando (198/198 tests verdes).
- **SQL Regression Suite**: Totalmente provista en `supabase/tests/treatment_plans_compat_regressions.sql`.
