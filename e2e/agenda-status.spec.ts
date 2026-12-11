import { test, expect } from '@playwright/test'
import fs from 'node:fs'

/**
 * Verifica el flujo de estados de agenda (F0) SIN modificar datos.
 *
 * Por defecto solo lee: comprueba que la agenda renderiza, que los turnos
 * muestran etiquetas en español y que ningún literal técnico (`in_chair`,
 * `waiting_room`, `in_progress`) llega a la pantalla.
 *
 * Para además pulsar los botones (lo que SÍ cambia el estado de un turno real),
 * correr con E2E_MUTATE=1. Ese modo deja el turno en `completed`.
 */
const STORAGE = process.env.E2E_STORAGE_STATE ?? '.auth/user.json'
const MUTATE = process.env.E2E_MUTATE === '1'

test.describe('agenda · estados (F0)', () => {
  test.skip(!fs.existsSync(STORAGE), 'sin sesión: generá .auth/user.json (ver e2e/README.md)')

  test('la agenda lista turnos y no filtra literales técnicos', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    // Tras autenticar, la app redirige a /<slug>/dashboard
    const slug = page.url().match(/\/([^/]+)\/dashboard/)?.[1]
    expect(slug, 'no se pudo derivar el slug del tenant desde la URL').toBeTruthy()

    const res = await page.goto(`/${slug}/admission/appointments`, { waitUntil: 'networkidle' })
    expect(res?.status()).toBe(200)

    const texto = await page.locator('body').innerText()

    // Esta es la regresión que motivó F0: el literal crudo se mostraba al usuario.
    expect(texto, 'no debe aparecer el literal in_chair').not.toContain('in_chair')
    expect(texto, 'no debe aparecer el literal waiting_room').not.toContain('waiting_room')
    expect(texto, 'no debe aparecer el estado muerto in_progress').not.toContain('in_progress')

    // Al menos un turno debería estar en la lista, o el test avisa que no probó nada.
    const filas = await page.locator('text=/Pendiente|Confirmado|Atendido|Cancelado|En atención|En sala de espera/').count()
    test.info().annotations.push({ type: 'turnos visibles', description: String(filas) })
  })

  test('el botón Iniciar envía in_chair y el turno pasa a "En atención"', async ({ page }) => {
    test.skip(!MUTATE, 'modo lectura: correr con E2E_MUTATE=1 para pulsar botones (cambia datos)')

    await page.goto('/', { waitUntil: 'domcontentloaded' })
    const slug = page.url().match(/\/([^/]+)\/dashboard/)?.[1]
    expect(slug).toBeTruthy()
    await page.goto(`/${slug}/admission/appointments`, { waitUntil: 'networkidle' })

    const iniciar = page.getByRole('button', { name: /^Iniciar$/i }).first()
    test.skip((await iniciar.count()) === 0, 'no hay turnos en estado inicial para probar')

    await iniciar.click()
    // El error, si aparece, es la señal de que el CHECK y la UI no coinciden.
    const alerta = page.getByRole('alert')
    await expect(alerta, 'no debe aparecer un error al iniciar el turno').toHaveCount(0, { timeout: 8000 })
    await expect(page.getByText(/En atención/i).first()).toBeVisible({ timeout: 10_000 })

    const completar = page.getByRole('button', { name: /^Completar$/i }).first()
    if (await completar.count()) {
      await completar.click()
      await expect(page.getByText(/Atendido/i).first()).toBeVisible({ timeout: 10_000 })
    }
  })
})
