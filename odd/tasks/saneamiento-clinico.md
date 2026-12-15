# Saneamiento clínico: consentimientos, enfermería e inmutabilidad del odontograma

Alcance cerrado a tres riesgos verificados contra la base desplegada el 2026-12-13: la policy pública de `consents` (R1), las tablas ausentes del módulo de enfermería (R2) y el odontograma que destruye historia clínica (R6). No incluye el resto del Bloque 1.

## Specs

Requisitos citados de `dentiappv2/odd/tasks/mvp-bloque1.md`. No se agrega ninguno nuevo.

- **S1 (T3)** — "Cerrar la policy pública de `consents` (`WITH CHECK (true)`)". Estado verificado el 2026-12-13: la policy `Public can create consents` sigue con `INSERT ... WITH CHECK (true)` en la base desplegada.
- **S2 (S3 del Bloque 1)** — "Toda tabla de negocio exige `clinic_id UUID NOT NULL` y políticas RLS verificadas mediante `clinic_members`". Adaptado al modelo real del repo: `tenant_id` en lugar de `clinic_id`, y `tenant_members` en lugar de `clinic_members`.
- **S3 (S10)** — "Bloque F: constantes vitales — Temperatura (°C), Pulso (/min), Frecuencia respiratoria (/min), Presión arterial (mmHg)". Persistido en `vital_signs` JSONB tipado.
- **S4 (S11)** — "Bloque G: 13 regiones del sistema estomatognático — 1. Labios, 2. Mejillas, ... 13. Otros + descripción por número". Persistido en `stomatognathic_exam` JSONB tipado.
- **S5 (T6)** — "`dental_records`: `status (open|signed_locked)`, `signed_at`, `signed_by`, `valid_from`, `valid_until`, `is_initial_snapshot`".
- **S6 (T7)** — "Reemplazar delete+insert de dientes por append a sesión/evolución". Evidencia: `odontology/actions.ts` borra todas las filas de `odontogram_teeth` del registro y las reinserta en cada guardado.
- **S7 (T8)** — "Trigger que rechaza `UPDATE` sobre odontograma de registro `signed_locked`".
- **S8 (S19)** — "El odontograma inicial del Formulario 033 queda congelado al cerrarse la evaluación inicial"; "las evoluciones posteriores van al Bloque P"; "al vencer la vigencia se abre un nuevo Formulario 033".
- **S9 (R5, ya implementado)** — El Bloque O del PDF no puede imprimir datos inventados: ni nombre de profesional ficticio, ni código MSP de relleno, ni firma declarada sin firma registrada.

- **S10 (audit A1)** — Un `supervisor` no puede ascenderse a `admin`: toda mutación de `tenant_members` se filtra por `tenant_id`, el rol asignable se valida contra lista blanca y nadie modifica su propio rol.
- **S11 (audit A2)** — El módulo de enfermería exige sesión y pertenencia al tenant; el paciente y su registro clínico se resuelven filtrando por `tenant_id`; ningún campo del cliente puede sobrescribir el registro destino.
- **S12 (audit A5/A6/A9)** — Toda Server Action y Route Handler que escribe o lee datos de un tenant verifica sesión y membresía; las que no tienen llamadores se borran en vez de arreglarse.
- **S13 (verificación)** — Un script reejecutable comprueba en la base que `anon` no tenga privilegios, que ninguna policy alcance a `public`/`anon`, que RLS cubra las tablas de negocio y que las funciones de trigger no sean invocables directamente.


- **S14 (audit 2 / D1)** — La matriz `role_permissions` se aplica **en servidor**: toda Server Action de un módulo con permiso asociado verifica el permiso del rol del llamador antes de leer o escribir. La semántica (incluido el valor por defecto cuando no hay fila) es idéntica a la que ya usa el sidebar, para que la UI y el servidor no puedan divergir. `admin` no requiere consultar la matriz.
- **S15 (audit 2 / D2)** — El `POST` de recetas valida el permiso del llamador y respeta el congelamiento: no reescribe recetas de un `dental_records` con `status = 'signed_locked'`. Devuelve 409 en ese caso.
- **S16 (audit 2 / D3)** — La gestión de equipo deja de ser un no-op: `tenant_members` tiene policies de `UPDATE` y `DELETE` que permiten a `admin` (y a `supervisor` sobre miembros que no son `admin`) gestionar el equipo de su propio tenant.


## Tasks

| ID | Tarea | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Helpers `formatProfessionalName` / `formatProfessionalCode` + cableado del Bloque O con el profesional autenticado | S9 | inline, hecho |
| T2 | Migración `015_consents_public_insert.sql`: reemplazar la policy abierta por una que exija sesión y pertenencia al tenant | S1 | inline |
| T3 | Adaptar `(public)/[slug]/actions.ts` para no intentar un INSERT de consentimiento sin sesión: la reserva pública deja el consentimiento pendiente de firma en clínica | S1 | inline |
| T4 | Migración `016_nursing_tables.sql`: crear `vital_signs` y `stomatognathic_exam` con `tenant_id`, FK a `dental_records`, índices y RLS por `tenant_members` | S2, S3, S4 | inline |
| T5 | Migración `017_dental_record_lifecycle.sql`: columnas de cierre y vigencia en `dental_records` | S5, S8 | inline |
| T6 | Reemplazar el delete+insert del odontograma por escritura por diferencia (conserva filas que no cambiaron) | S6 | inline |
| T7 | Trigger que rechaza `UPDATE`/`DELETE` sobre `odontogram_teeth` de un registro `signed_locked` | S7 | inline |
| T8 | Tests focales de cada regla + suite completa + `tsc` | todas | inline |
| T9 | Aplicar 015/016/017 a la base desplegada y verificar por SQL | S1-S8 | inline, tras autorización |

| T10 | `settings/actions.ts`: filtrar por `tenant_id`, lista blanca de roles y prohibir el auto-ascenso en `updateMemberRole` / `removeMember` | S10 | inline |
| T11 | `nursing/actions.ts`: exigir sesión y pertenencia al tenant, filtrar paciente por tenant y dejar de hacer spread del payload | S11 | inline |
| T12 | `settings/actions.ts`: `requireAuth` en `updateOperatingHours` y `getRolePermissions`; borrar `createConsent` (cero llamadores) | S12 | inline |
| T13 | `getTeamMembers` restringido a supervisor/admin | S12 | inline |
| T14 | Route Handler de recetas: `getUser()` + membresía | S12 | inline |
| T15 | Herramienta de verificación de seguridad reejecutable (`supabase/scripts/verify-security.sql`) | S13 | inline |


| T16 | Helper `requirePermission` en servidor + aplicación en las actions de odontología, periodontograma, enfermería y admisión | S14 | inline |
| T17 | Route Handler de recetas: permiso + `signed_locked` (409) | S15 | inline |
| T18 | Migración 023: policies `UPDATE`/`DELETE` de `tenant_members` | S16 | parent |


## Log

- **L1** — Pedido del usuario (textual): "resuwlvelos".
- **L2** — Decisión del usuario sobre la policy de `consents`: "Solo miembros del tenant (rompe reserva)". Acepta explícitamente que el flujo público de reserva deje de insertar consentimientos. Consecuencia asumida: T3 debe evitar que la reserva intente un INSERT que ya no está permitido, para que el paciente no crea que firmó algo que no se guardó.
- **L3** — Decisión del usuario sobre enfermería: "Crear las dos tablas faltantes". Se crean `vital_signs` (historial de tomas) y `stomatognathic_exam` como tablas propias, manteniendo el módulo tal como está escrito.
- **L4** — Decisión del usuario sobre el odontograma: "Hacer F1 completo (T6+T7+T8)".
- **L5** — Evidencia que sostiene el alcance: la suite completa pasa 250/250 en 36 archivos (34,6 s, exit 0). El bloqueo previo de T13 era el límite de 30 s, no los tests.
- **L6** — Autorización de escritura: las tres migraciones son aditivas o de policy (ninguna borra datos). Se aplican a la base del entorno desplegado, que es el entorno de pruebas del proyecto (`hevqfjyimtjnxpxrxquy`).

## Entrega

Rama `feat/saneamiento-clinico`. Cinco commits, cada uno una unidad revisable:

| Commit | Unidad | Specs |
| --- | --- | --- |
| `3ede11a` | Bloque O del PDF con el profesional real | S9 |
| `062f198` | Migración 015 + reserva pública por RPC | S1 |
| `efc2809` | Migración 016 (tablas de enfermería) + este documento | S2, S3, S4 |
| `7c680f4` | Migración 017 (ciclo de vida + trigger) | S5, S7, S8 |
| `28a5cb2` | Sincronización del odontograma por diferencia + tests | S6 |

**Slice**: 1.200 líneas autoradas en total, por encima de las ~400 recomendadas
por unidad. Las unidades quedaron partidas por comportamiento, no por tamaño, y
los tests viajan con su código (regla de work-unit commits). Al publicar hay que
elegir la forma de entrega: PR único asumiendo el tamaño, o cadena de PRs con
los cuatro primeros como base y la sincronización del odontograma aparte.

- **L7** — Aplicado y verificado en la base desplegada: 015 (policies, anon con 0
  privilegios, RPC probado con insert+rollback y rechazo 23503), 016 (RSL activa,
  2 policies por tabla, tenant derivado, rechazo 23503), 017 (6 columnas, CHECK,
  FK, índice, trigger con 42501 en INSERT/UPDATE/DELETE y 23514 en estado inválido).
- **L8** — Suite completa tras la unidad: 268/268 en 38 archivos, 36,5 s, exit 0.
  `tsc --noEmit` exit 0. El scratch de RED del escritor (`/tmp/odd-red-aJnhOx`)
  fue eliminado.
