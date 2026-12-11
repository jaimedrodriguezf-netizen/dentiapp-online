import { defineConfig, devices } from '@playwright/test'

/**
 * Playwright contra el entorno de pruebas.
 *
 *   npx playwright test                      # solo lo público (sin sesión)
 *   npx playwright test --project=autenticado # requiere .auth/user.json
 *
 * La app solo permite login con Google, así que la sesión se captura una vez
 * (ver e2e/README.md) y se reutiliza como storageState.
 */
const BASE_URL = process.env.E2E_BASE_URL ?? 'https://dentiapp.online'
const STORAGE_STATE = process.env.E2E_STORAGE_STATE ?? '.auth/user.json'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    locale: 'es-EC',
    timezoneId: 'America/Guayaquil',
  },
  projects: [
    {
      // No necesita credenciales: sirve como smoke test del deploy.
      name: 'publico',
      testMatch: /public\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // Requiere una sesión capturada con Google.
      name: 'autenticado',
      testMatch: /.*\.spec\.ts/,
      testIgnore: /public\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], storageState: STORAGE_STATE },
    },
  ],
})
