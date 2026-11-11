# Planes de Tratamiento Odontológicos, Odontograma y Presupuesto
Módulo clínico-financiero unificado inspirado en la arquitectura de Dentalink para Dentiapp-online.
Desacoplado en 4 módulos verticales coordinados por el orquestador el Gentleman con agentes Herdr.

## Specs
S1: "Odontograma interactivo en notación FDI (11 a 48 permanentes y 51 a 85 temporales) con topología de caras anatómicas (Vestibular, Mesial, Distal, Oclusal/Incisal, Palatina en superior, Lingual en inferior, y cuellos Cervicales), soporte de selección por Diente, Sextante (S1 a S6) y Arcada (AS/AI), y render de estados por color (rojo: lesión/pendiente hsl(353, 98%, 41%), azul: realizado hsl(212, 70%, 50%))."
S2: "Catálogo maestro de prestaciones odontológicas con código, nombre, categoría/especialidad, arancel base, duración estimada y reglas de selección clínica (requiere_pieza, requiere_caras, aplica_sextante, aplica_arcada)."
S3: "Planes de tratamiento y presupuesto financiero vivo que permite múltiples planes por paciente, canasta de prestaciones vinculando cada procedimiento a piezas y caras del odontograma, con cálculo en tiempo real de Subtotal, Descuento, Total Presupuestado, Total Realizado y Saldo Pendiente."
S4: "Evolución clínica de prestaciones planificadas: modal para marcar una prestación como Realizada, registrando odontólogo, fecha, notas de procedimiento, y actualizando automáticamente el Odontograma para reflejar la pieza/cara en color azul."
S5: "Integración unificada y suite de pruebas unitarias en Vitest que garantice el cálculo financiero, las transiciones de estado y la interoperabilidad de los 4 módulos."

## Tasks
T1: Definir tipos TypeScript compartidos en src/types/treatment.ts | S1, S2, S3, S4 | inline | pending
T2: Agente 1 - Odontograma SVG interactivo, caras anatómicas y estados de color | S1 | herdr:agent-odonto | pending
T3: Agente 2 - Catálogo de Prestaciones Odontológicas, reglas y aranceles | S2 | herdr:agent-catalogo | pending
T4: Agente 3 - Planes de Tratamiento, Presupuestos y cálculo financiero | S3 | herdr:agent-presupuestos | done | 81adb23, 8165181, de87f47, a8d6079
T5: Agente 4 - Flujo de Evolución Clínica y notas de atención | S4 | herdr:agent-evolucion | pending
T6: Orquestador - Integración en vista de paciente y verificación Vitest | S5 | inline | pending
T7: Compatibilidad remota de esquema legacy para treatment_plans (migración aditiva, preservación de columnas y RLS) | S3, S4, S5 | gentle-ai-worker | done | fce5e37, ea6169a

## Log
L1: "hola tiene todas las herramientas para este proyecto incluye rea para anlisas una app similar"
L2: Análisis de Dentalink (https://uisek.softwaredentalink.com/pacientes/6837/tratamiento/10244): extracción de arquitectura de Odontograma (FDI, caras V/M/D/O/P/L, sextantes), catálogo de prestaciones, presupuestos con saldo/avance y evoluciones.
L3: Decisión de arquitectura del usuario: no dividir horizontalmente por backend/frontend, sino dividir verticalmente por 4 módulos funcionales asignados a agentes en Herdr.
L4: "ok dale" - Aprobación de ciclo de corrección 1/2 para integración delegada de Planes de Tratamiento (T4/S3) con verificación independiente: validación server-authoritative del catálogo, coherencia estricta de tenant en DB y Server Actions, eliminación de datos ficticios, persistencia con IDs reales y contrato de evolución clínica.
L5: "ok dale" - Aprobación final de ciclo de corrección 2/2: fail-closed en catálogo (UUIDs determinísticos d0000000-0000-4000-8000-000000000001..16 de migración 014, arancel base autoritativo sin override de cliente), semántica estricta de reglas anatómicas de selección, prohibición total de completitud directa fuera del RPC de evolución clínica (S4/016), RLS con verificación de paciente y plan en UPDATE para impedir reasignación cruzada de tenant, y feedback visible de error preservando datos del formulario en creación de primer plan.
L6: "si dale" - Aprobación humana explícita para tarea acotada de compatibilidad de esquema legacy remoto (ref hevqfjyimtjnxpxrxquy): migración aditiva que preserve columnas existentes (id, tenant_id, patient_id, dental_record_id, name, description, total_cost, status, items JSONB, dentist_id, created_at, updated_at), sin descartar datos, con máximo un ciclo correctivo, preflight read-only separado, pruebas de regresión SQL y compatibilidad con 014, 015 y 016.
