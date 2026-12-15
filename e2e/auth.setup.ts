import { test as setup } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Inicia sesión con correo y contraseña y guarda la sesión reutilizable.
 *
 * Antes esto no era posible: el login solo ofrecía Google, así que la única
 * forma era capturar la sesión a mano con `playwright codegen`. Ahora que el
 * formulario existe, la autenticación es headless y automatizable.
 *
 *   E2E_EMAIL=... E2E_PASSWORD=... npx playwright test --project=setup
 */
const STORAGE = process.env.E2E_STORAGE_STATE ?? '.auth/user.json'
const EMAIL = process.env.E2E_EMAIL
const PASSWORD = process.env.E2E_PASSWORD

setup('autenticar con correo y contraseña', async ({ page }) => {
  setup.skip(
    !EMAIL || !PASSWORD,
    'definí E2E_EMAIL y E2E_PASSWORD para generar la sesión',
  )

  await page.goto('/login', { waitUntil: 'domcontentloaded' })

  await page.locator('input[name="email"]').fill(EMAIL!)
  await page.locator('input[name="password"]').fill(PASSWORD!)
  await page.locator('button[type="submit"]').click()

  // Esperar la redirección es la señal de éxito. El alert se consulta SOLO si
  // no hubo redirección, y acotado al formulario: el dashboard tiene su propio
  // `role="alert"` vacío y una comprobación global produce falsos negativos.
  try {
    await page.waitForURL(/\/([^/]+)\/(dashboard|onboarding)/, { timeout: 45_000 })
  } catch {
    const alerta = page.locator('form [role="alert"]').first()
    const mensaje = (await alerta.count()) ? (await alerta.innerText()).trim() : ''
    throw new Error(`el login no redirigió${mensaje ? `: ${mensaje}` : ' (sin mensaje de error)'}`)
  }

  fs.mkdirSync(path.dirname(STORAGE), { recursive: true })
  await page.context().storageState({ path: STORAGE })
})
