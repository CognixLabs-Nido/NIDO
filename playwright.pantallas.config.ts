import { defineConfig, devices } from '@playwright/test'

/**
 * Las medidas de pantalla con la app real (decisión del 2026-12-19, «Las pantallas se miden con la app real, con
 * Playwright, en todos los PR»): `e2e/pantallas/`, contra la base efímera del CI (`.github/workflows/pantallas.yml`)
 * y la app construida con ella. Una sola máquina y en serie: los tests rompen y reponen cosas de la base.
 */
export default defineConfig({
  testDir: './e2e/pantallas',
  globalSetup: './e2e/pantallas/sembrar.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: 'pantallas-informe.json' }],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run start',
    url: 'http://localhost:3000/es/login',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
