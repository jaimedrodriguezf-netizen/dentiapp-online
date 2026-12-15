import { test, expect } from '@playwright/test'

/**
 * Smoke test del entorno. No necesita sesión.
 * Su valor: detectar en 10 segundos si el deploy quedó roto.
 */
test.describe('público', () => {
  test('la landing responde y se identifica', async ({ page }) => {
    const res = await page.goto('/', { waitUntil: 'domcontentloaded' })
    expect(res?.status(), 'la home debe responder 200').toBe(200)
    await expect(page).toHaveTitle(/DentiApp/i)
  })

  test('la landing tiene contenido renderizado, no un esqueleto vacío', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    const texto = await page.locator('body').innerText()
    expect(texto.trim().length, 'el body no debería estar vacío').toBeGreaterThan(200)
  })

  test('el login ofrece Google y el formulario por correo', async ({ page }) => {
    const res = await page.goto('/login', { waitUntil: 'domcontentloaded' })
    expect(res?.status()).toBe(200)
    await expect(page.getByText(/Iniciar Sesión/i).first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Google/i }).first()).toBeVisible()

    // El formulario por correo se agregó después del login solo con Google.
    // Si desaparece, este smoke test lo marca.
    await expect(page.locator('input[name="email"]')).toBeVisible()
    await expect(page.locator('input[name="password"]')).toBeVisible()
  })

  test('una ruta inexistente no rompe el servidor', async ({ page }) => {
    const res = await page.goto('/ruta-que-no-existe-e2e', { waitUntil: 'domcontentloaded' })
    expect(res?.status(), 'debe ser 404, no 500').toBeLessThan(500)
  })
})
