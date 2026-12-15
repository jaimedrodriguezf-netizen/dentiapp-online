# E2E — Playwright

Entorno por defecto: **`https://dentiapp.online`** (se cambia con `E2E_BASE_URL`).

## Por qué la sesión se captura a mano

La app **solo permite iniciar sesión con Google**. No hay formulario de email y
contraseña, aunque exista la server action. Automatizar un OAuth de Google desde
un agente es frágil y además implica sortear la detección de bots, así que la
sesión se captura una vez, por una persona, y se reutiliza.

## Primera vez: capturar la sesión

En una máquina **con pantalla** (este servidor no tiene `DISPLAY`):

```bash
npx playwright codegen https://dentiapp.online/login \
  --save-storage=.auth/user.json
```

1. Completá el login con Google en la ventana que se abre.
2. Cuando estés dentro del panel, cerrá la ventana.
3. Queda `.auth/user.json` con las cookies de sesión.

Ese archivo **es una credencial**: está en `.gitignore` y no se comparte.

## Correr

```bash
# Solo lo público (no necesita sesión, sirve para saber si el deploy está vivo)
npx playwright test --project=publico

# Todo, incluida la agenda (requiere .auth/user.json)
npx playwright test

# Con mutación de datos: pulsa Iniciar y Completar sobre un turno real
# y lo deja en estado "Atendido"
E2E_MUTATE=1 npx playwright test --project=autenticado
```

## Qué cubre hoy

| Spec | Proyecto | Necesita sesión | Modifica datos |
| --- | --- | --- | --- |
| `public.spec.ts` | público | no | no |
| `agenda-status.spec.ts` | autenticado | sí | solo con `E2E_MUTATE=1` |

`agenda-status.spec.ts` está diseñado **de solo lectura por defecto**: verifica
que la agenda renderiza y que no aparecen literales técnicos (`in_chair`,
`waiting_room`, `in_progress`) en pantalla. Esa es exactamente la regresión que
motivó F0.

## Lo que falta

- El flujo del Formulario 033 completo (crear, guardar, imprimir).
- La reserva pública de un turno.
- Un spec por cada bloque del 033.
