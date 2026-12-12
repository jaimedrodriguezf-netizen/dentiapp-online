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
const SLUG = process.env.E2E_TENANT_SLUG ?? 'dentiapp'

test.describe('agenda · estados (F0)', () => {
  test.skip(!fs.existsSync(STORAGE), 'sin sesión: generá .auth/user.json (ver e2e/README.md)')

  test('la agenda lista turnos y no filtra literales técnicos', async ({ page }) => {
    // No se deriva el slug desde '/': estando autenticado, '/' sigue sirviendo la
    // landing y no redirige al dashboard.
    const res = await page.goto(`/${SLUG}/admission/appointments`, { waitUntil: 'networkidle' })
    expect(res?.status(), 'la agenda debe responder 200').toBe(200)

    const texto = await page.locator('body').innerText()
    expect(texto, 'debería ser la pantalla de agenda').toMatch(/Agenda y Turnos/i)

    // Esta es la regresión que motivó F0: el literal crudo se mostraba al usuario.
    expect(texto, 'no debe aparecer el literal in_chair').not.toContain('in_chair')
    expect(texto, 'no debe aparecer el literal waiting_room').not.toContain('waiting_room')
    expect(texto, 'no debe aparecer el estado muerto in_progress').not.toContain('in_progress')

    // Puede estar vacía: se informa cuántos turnos hay para que el resultado no
    // se lea como "probé los estados" cuando en realidad no había ninguno.
    const filas = await page
      .locator('text=/Pendiente|Confirmado|Atendido|Cancelado|En atención|En sala de espera/')
      .count()
    test.info().annotations.push({ type: 'turnos visibles esta semana', description: String(filas) })
  })

  test('el botón Iniciar envía in_chair y el turno pasa a "En atención"', async ({ page }) => {
    test.skip(!MUTATE, 'modo lectura: correr con E2E_MUTATE=1 para pulsar botones (cambia datos)')

    await page.goto(`/${SLUG}/admission/appointments`, { waitUntil: 'networkidle' })

    const iniciar = page.getByRole('button', { name: /^Iniciar$/i }).first()
    test.skip((await iniciar.count()) === 0, 'no hay turnos en estado inicial en la semana visible')

    await iniciar.click()
    const alerta = page.locator('form [role="alert"], [role="alert"]').filter({ hasText: /.{3,}/ }).first()
    await expect(alerta, 'no debe aparecer un error al iniciar el turno').toHaveCount(0, { timeout: 8000 })
    await expect(page.getByText(/En atención/i).first()).toBeVisible({ timeout: 10_000 })

    const completar = page.getByRole('button', { name: /^Completar$/i }).first()
    if (await completar.count()) {
      await completar.click()
      await expect(page.getByText(/Atendido/i).first()).toBeVisible({ timeout: 10_000 })
    }
  })
})
