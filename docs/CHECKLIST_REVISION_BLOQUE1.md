# Checklist de revisión — DentiApp (antes de decir "está listo")

Leyenda: ✅ arreglado y verificado · ⚠️ defecto conocido, pendiente en el plan · 🔴 sin verificar todavía

Marcá cada casilla con evidencia real (captura, query o log). Una casilla marcada sin evidencia no cuenta.

---

## 1. Migración y esquema

Runbook completo: `docs/MIGRACION_014_RUNBOOK.md`.

- [ ] `supabase migration list` muestra **014 aplicada** y ninguna migración pendiente por delante.
- [ ] `SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.appointments'::regclass AND conname = 'appointments_status_check';` muestra el CHECK de `appointments.status` (columna `text`) con **7 estados**: `scheduled, confirmed, waiting_room, in_chair, completed, cancelled, no_show` (sin `in_progress`).
- [ ] `SELECT status, count(*) FROM appointments GROUP BY status;` no muestra ningún valor fuera de los 7.
- [ ] ⚠️ **Drift de esquema**: `treatment_plans`, `clinical_evolutions`, `dental_procedures`, `icd10_codes` y el RPC `evolve_treatment_items_atomic` se usan en código pero **no tienen migración**. Probalo creando un entorno desde cero: si esas pantallas rompen, está confirmado.
- [ ] Falta la migración `009` en la secuencia (`001–008, 010–013`). Confirmá si fue intencional o se perdió un archivo.

## 2. Seguridad y multi-tenant

- [ ] **Vía 1.** Intentá insertar un consentimiento sin sesión:
      `curl -X POST "$SUPABASE_URL/rest/v1/consents" -H "apikey: $ANON_KEY" -H "Content-Type: application/json" -d '{"tenant_id":"...","patient_id":"...","type":"..."}'`
      Esperado: **rechazo**. Si entra, la policy pública `WITH CHECK (true)` sigue abierta (⚠️ pendiente).
- [ ] **Vía 2.** Con sesión del tenant A, pedí un `patient_id` del tenant B por la API REST. Esperado: **0 filas**. Si devuelve datos, hay fuga entre clínicas.
- [ ] **Vía 3.** Enviá un header `x-tenant-role: admin` a mano con sesión de rol `member`. Esperado: **no** escala privilegios. ⚠️ El layout usa `getSession()` y confía en ese header; si escala, es el defecto conocido.
- [ ] **Vía 4.** Desde el navegador con la anon key, intentá leer `icd10_codes` y `patients` completo. Esperado: solo lo permitido por RLS.
- [ ] Revisá que ninguna tabla nueva de negocio haya quedado sin `tenant_id` ni sin policy.

## 3. Integridad de la historia clínica

- [ ] **Vía 5.** Abrí un 033, anotá el odontograma, guardá una evolución y volvé a mirar el odontograma. Esperado: **idéntico**. ⚠️ Hoy `updateDentalRecord` borra y reinserta los dientes; si el historial cambia, el defecto está vivo.
- [ ] **Vía 6.** Editá dos veces el mismo formulario sin tocar el odontograma. Las filas de odontograma no deben duplicarse ni perder fecha de creación.
- [ ] **Vía 7.** Cerrá un 033 y verificá que **no** se pueda editar el snapshot inicial. ⚠️ Hoy no hay `signed_locked`: si se puede editar, confirmado.
- [ ] **Vía 8.** Comprobá la vigencia: un 033 con más de 1 año debe forzar uno nuevo. ⚠️ Hoy no existe `valid_until`.
- [ ] Generá un PDF, borrá un diente, volvé a generar. El PDF anterior no debe cambiar retroactivamente.

## 4. Formulario 033 (bloques A–P)

Para cada bloque: cargar, guardar, recargar, imprimir y comparar contra el PDF oficial `SNS-MSP_HCU-form.033-2021`.

- [ ] A · Datos de establecimiento y paciente (🟡 falta código de establecimiento / unicódigo MSP)
- [ ] B · Motivo de consulta + embarazada
- [ ] C · Enfermedad actual
- [ ] D · 10 antecedentes personales + descripción
- [ ] E · 10 antecedentes familiares + descripción
- [ ] F · Constantes vitales (temperatura, pulso, FR, PA)
- [ ] G · 13 regiones estomatognáticas
- [ ] H · Odontograma permanente y temporal, caras, movilidad 1-4, recesión 1-4
- [ ] I · Higiene oral simplificada en **6 grupos MSP**. ⚠️ Hoy solo hay O'Leary; verificá que existan los grupos 16/11/26/36/31/46 con Placa, Cálculo y Gingivitis.
- [ ] J · CPO-ceo. ⚠️ Hoy cuenta dientes, no superficies, y no excluye terceros molares. Cargá un caso a mano y compará el índice esperado.
- [ ] K · Los **16 símbolos MSP** con su par rojo/azul. ⚠️ Hoy hay 20 estados ad-hoc.
- [ ] L · Pedido de exámenes complementarios
- [ ] M · Informe de exámenes. 🔴 Hoy el imprimible lo rotula "Planes de Tratamiento". Verificá que exista una sección real de resultados.
- [ ] N · Diagnóstico con CIE-10 y PRE/DEF. ⚠️ Falta el tope de 6 líneas y el catálogo debería leerse del servidor, no del cliente.
- [ ] O · Profesional responsable. 🔴 Hoy el PDF imprime un nombre inventado y una firma estática. **Verificá que el nombre y la cédula del profesional sean los reales.**
- [ ] P · Tratamiento por sesiones (número, fecha, complicaciones, procedimientos, prescripciones, firma)

## 5. Documento legal

- [ ] El PDF descargado tiene **2 páginas** y respeta el corte oficial.
- [ ] Nombre, apellidos, cédula y código del profesional son los del usuario logueado.
- [ ] La firma y el sello corresponden al profesional, no a un texto fijo.
- [ ] Ningún campo obligatorio sale vacío o con texto de relleno.
- [ ] Fecha de apertura y hora coinciden con la realidad.
- [ ] Un documento de hace 3 meses impreso hoy sale **idéntico**, no con la fecha de hoy.

## 6. Agenda y turnos

- [ ] Iniciar → Completar funciona y se ve el cambio sin recargar a mano.
- [ ] Cancelar desde cada estado no terminal funciona.
- [ ] No se puede completar un turno que no está en sillón.
- [ ] El dashboard cuenta bien: un paciente en sillón suma en "del día" y aparece como "En Atención".
- [ ] La vista semanal muestra el estado correcto, sin literales técnicos (`in_chair`, `waiting_room`) a la vista.
- [ ] Reprogramar desde `confirmed` no deja el turno en un estado incoherente. ⚠️ `settings/actions.ts` escribe `status:'scheduled'` saltándose el mapa de transiciones; hay dos vías de escritura con contratos distintos.
- [ ] Reserva pública (`/{slug}`) crea el turno y no permite doble booking del mismo horario.

## 7. Multi-tenant y permisos

- [ ] Un usuario `member` no ve el menú de administración que no le corresponde.
- [ ] Cambiar el `slug` en la URL a otra clínica devuelve 404 o vacío, nunca datos ajenos.
- [ ] Invitar y quitar miembros funciona; el removido pierde acceso al recargar.
- [ ] Los permisos por rol se aplican en el servidor, no solo ocultando botones.

## 8. Regresiones en lo que ya funcionaba

- [ ] Odontograma periodontal: recesión y movilidad siguen guardando y dibujando bien.
- [ ] Prescripciones: crear, listar y que el PDF las incluya.
- [ ] Soporte (`support_feedbacks`) y sus capturas siguen subiendo.
- [ ] Login con Google y callback funcionan.
- [ ] Onboarding crea el tenant y el miembro.
- [ ] La landing pública del tenant carga con SEO correcto.

## 9. Verificación técnica

```bash
npx tsc --noEmit        # esperado: exit 0
npx vitest run          # esperado: 45 archivos, 351 tests
npm run build           # esperado: build limpio
npm run lint            # esperado: sin errores nuevos
```

- [ ] Los 351 tests pasan.
- [ ] `tsc` sin errores.
- [ ] El build de producción completa.
- [ ] 🔴 No hay e2e real: `@playwright/test` está instalado pero no hay `playwright.config.ts` ni `e2e/`. Nada prueba el flujo completo en un navegador.

## 10. Rendimiento y datos

- [ ] La agenda con 200 turnos en la semana carga en menos de 2 segundos.
- [ ] La ficha de un paciente con 50 sesiones de tratamiento no bloquea el navegador.
- [ ] Índices presentes en las columnas de filtro (`tenant_id`, `appointment_date`, `patient_id`). Hay una migración `013_performance_indexes`.
- [ ] Ninguna pantalla hace `select('*')` sobre tablas grandes.

## 11. Limpieza antes de entregar

- [ ] Sin datos de prueba en producción: pacientes con prefijo `QA_`, `TEST`, o nombres como "Prueba".
- [ ] Sin `console.log` de debug en rutas de producción.
- [ ] Sin credenciales ni claves en el repo (`git log -S "eyJ" --oneline` para tokens JWT filtrados).
- [ ] El trabajo de planes de tratamiento sin commitear no quedó a medio integrar en la rama que se despliega.

---

## Cómo usar esto sin engañarte

1. **Una casilla sin evidencia no cuenta.** Cada ítem se cierra con una captura, una query o un log. "Debería funcionar" no es un resultado.
2. **Los ⚠️ no son rumores.** Salen de leer el código con `ruta:línea`, no de una corazonada. Si un ⚠️ resulta falso, anotalo: significa que el diagnóstico está mal y conviene revisar el resto.
3. **Empezá por los 🔴 y los de seguridad.** Un bloque M mal rotulado es un problema de auditoría; una policy abierta en `consents` es un incidente de datos.
4. **Probá el fallo, no el éxito.** Un formulario que guarda bien cuando todo está completo no dice nada. Probá con campos vacíos, con valores absurdos, con dos pestañas abiertas y con la sesión vencida.
