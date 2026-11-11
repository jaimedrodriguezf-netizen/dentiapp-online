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
T4: Agente 3 - Planes de Tratamiento, Presupuestos y cálculo financiero | S3 | herdr:agent-presupuestos | pending
T5: Agente 4 - Flujo de Evolución Clínica y notas de atención | S4 | herdr:agent-evolucion | done (commits: 2f78dba, d3e1e9b, 8127398)
T6: Orquestador - Integración en vista de paciente y verificación Vitest | S5 | inline | pending

## Log
L1: "hola tiene todas las herramientas para este proyecto incluye rea para anlisas una app similar"
L2: Análisis de Dentalink (https://uisek.softwaredentalink.com/pacientes/6837/tratamiento/10244): extracción de arquitectura de Odontograma (FDI, caras V/M/D/O/P/L, sextantes), catálogo de prestaciones, presupuestos con saldo/avance y evoluciones.
L3: Decisión de arquitectura del usuario: no dividir horizontalmente por backend/frontend, sino dividir verticalmente por 4 módulos funcionales asignados a agentes en Herdr.
L4: T5 completada - Implementado flujo de evolución clínica (migración 016, Server Action evolveTreatmentItems, componentes EvolveItemModal y EvolutionsHistoryList, suite de 15 tests en evolution.test.ts y revisión RDD aprobada).
L5: Aprobación humana de ciclo de corrección 1/2: "ok dale" a máximo dos ciclos por módulo con posterior integración y verificación independiente.
L6: Ciclo final 2/2 completado - Eliminado bloqueo agregado FOR UPDATE en migración 016 reemplazado por bloqueo por fila real; validación anti-suplantación estricta (auth.uid = doctor_id); trigger y RLS de coherencia relacional tenant/paciente/plan; revocación de permisos públicos; suite de pruebas SQL en supabase/tests/clinical_evolutions.test.sql y 23 tests Vitest pasando. Ciclos autorizados agotados (2/2).


