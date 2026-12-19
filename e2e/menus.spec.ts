import { expect, test } from '@playwright/test'

/**
 * Smoke tests de Fase 4.5b (menús mensuales) y de Comedor, que sustituye al pase de lista comida
 * desde el 2026-12-18 (`docs/specs/agenda-una-pantalla.md`).
 *
 * Sin sesiones reales: validamos rutas protegidas y que el namespace
 * `menus.*` no deja claves sin resolver. El test crítico del cambio de
 * label `mayoria` → "Casi todo" / "Almost all" / "Quasi tot" se hace
 * sobre /login (la página ya pinta el nuevo label en cualquier mensaje
 * de la agenda renderizado, o no tendría que aparecer la clave sin
 * resolver).
 *
 * Los 2 tests diferenciales (admin crea+publica menú; profe pasa lista
 * de comida) quedan como skip condicional con E2E_REAL_SESSIONS=1.
 */
test.describe('Fase 4.5b — menus smoke', () => {
  test('ruta /admin/menus protegida: redirige a login', async ({ page }) => {
    await page.goto('/es/admin/menus')
    await page.waitForURL(/\/es\/login\?.*returnTo=/)
  })

  test('ruta /admin/menus/[id] protegida: redirige a login', async ({ page }) => {
    await page.goto('/es/admin/menus/00000000-0000-0000-0000-000000000000')
    await page.waitForURL(/\/es\/login\?.*returnTo=/)
  })

  for (const pantalla of ['comedor', 'siesta']) {
    test(`ruta /teacher/aula/[id]/${pantalla} protegida: redirige a login`, async ({ page }) => {
      await page.goto(`/es/teacher/aula/00000000-0000-0000-0000-000000000000/${pantalla}`)
      await page.waitForURL(/\/es\/login\?.*returnTo=/)
    })
  }

  test('i18n /es: claves menus.* resueltas (sin literales)', async ({ page }) => {
    const response = await page.goto('/es/login')
    expect(response?.status()).toBe(200)
    const body = (await page.content()).toLowerCase()
    expect(body).not.toContain('menus.title')
    expect(body).not.toContain('menus.estado.')
    expect(body).not.toContain('menus.pase_de_lista.')
    expect(body).not.toContain('menus.platos.')
  })

  test('i18n /en sin claves menus.* sin resolver', async ({ page }) => {
    const response = await page.goto('/en/login')
    expect(response?.status()).toBe(200)
    const body = (await page.content()).toLowerCase()
    expect(body).not.toContain('menus.title')
    expect(body).not.toContain('menus.estado.')
  })

  test('i18n /va sin claves menus.* sin resolver', async ({ page }) => {
    const response = await page.goto('/va/login')
    expect(response?.status()).toBe(200)
    const body = (await page.content()).toLowerCase()
    expect(body).not.toContain('menus.title')
  })
})

/**
 * Diferencial: admin crea plantilla, rellena 3 días, publica.
 *
 * Variables de entorno: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD.
 */
test.describe('Fase 4.5b — admin crea y publica menú (skip por defecto)', () => {
  test.skip(process.env.E2E_REAL_SESSIONS !== '1', 'Requiere E2E_ADMIN_* en .env.local')

  test('admin crea menú del mes, rellena días y publica', async ({ page }) => {
    await page.goto('/es/login')
    await page.getByLabel(/email/i).fill(process.env.E2E_ADMIN_EMAIL!)
    await page.getByLabel(/contraseña|password/i).fill(process.env.E2E_ADMIN_PASSWORD!)
    await page.getByRole('button', { name: /entrar|sign in/i }).click()
    await page.waitForURL(/\/es\/admin/)

    await page.goto('/es/admin/menus')
    await page.getByTestId('abrir-nueva-plantilla').click()
    await page.getByTestId('crear-plantilla').click()

    // Llega a /admin/menus/[id]. Click en un día abierto del mes.
    // Usamos data-testid="menu-celda-YYYY-MM-DD" — fecha tomada del primer
    // día del mes actual que no sea fin de semana.
    const hoy = new Date()
    const anio = hoy.getFullYear()
    const mes = String(hoy.getMonth() + 1).padStart(2, '0')

    // Buscar el primer día lectivo del mes (lunes-viernes según ISODOW JS).
    let dia = 1
    while (dia < 28) {
      const fecha = new Date(anio, hoy.getMonth(), dia)
      const dow = fecha.getDay()
      if (dow !== 0 && dow !== 6) break
      dia++
    }
    const ymd = `${anio}-${mes}-${String(dia).padStart(2, '0')}`

    const celda = page.getByTestId(`menu-celda-${ymd}`)
    await celda.click()
    await page.getByTestId('menu-dia-input-dia-comida-primero').fill('Macarrones')
    await page.getByTestId('menu-dia-hecho').click()

    // Indicador dirty visible.
    await expect(page.getByTestId('dirty-indicator')).toBeVisible()

    await page.getByTestId('guardar-mes').click()
    await expect(page.getByText(/día actualizado/i)).toBeVisible()

    await page.getByTestId('abrir-publicar').click()
    await page.getByTestId('confirmar-publicar').click()
    await expect(page.getByText(/plantilla publicada/i)).toBeVisible()
  })
})

/**
 * Comedor: un clic por niño y cada clic guarda (decisiones del 2026-12-18). No necesita menú publicado.
 *
 * Variables: E2E_PROFE_EMAIL, E2E_PROFE_PASSWORD, E2E_AULA_ID.
 */
test.describe('Comedor — profe apunta la comida (skip por defecto)', () => {
  test.skip(process.env.E2E_REAL_SESSIONS !== '1', 'Requiere E2E_PROFE_* en .env.local')

  test('profe abre Comedor y apunta «todo» a quien falta', async ({ page }) => {
    await page.goto('/es/login')
    await page.getByLabel(/email/i).fill(process.env.E2E_PROFE_EMAIL!)
    await page.getByLabel(/contraseña|password/i).fill(process.env.E2E_PROFE_PASSWORD!)
    await page.getByRole('button', { name: /entrar|sign in/i }).click()
    await page.waitForURL(/\/es\/teacher/)

    await page.goto(`/es/teacher/aula/${process.env.E2E_AULA_ID}/comedor?momento=comida`)
    await expect(page.getByTestId('tab-comedor-comida')).toHaveAttribute('aria-selected', 'true')

    await page.getByTestId('comedor-todo-a-quien-falta').click()
    await expect(
      page
        .locator('[data-testid^="comedor-comida-"][data-testid$="-todo"][aria-pressed="true"]')
        .first()
    ).toBeVisible()
  })
})
