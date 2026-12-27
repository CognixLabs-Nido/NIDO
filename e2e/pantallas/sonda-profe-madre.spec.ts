import { expect, test, type Page } from '@playwright/test'

import { comoPostgres, entrarComo, sembrado } from './base'

/**
 * SONDA (rama sonda/profe-madre, no se mergea; decisión del 2026-12-27, «Mídelo con sesión real en la web —qué
 * ve hoy y qué no— y pásame el dato»). La profesora que es tutora legal en su MISMO centro: qué le enseña la web
 * hoy. Mide y apunta; solo afirma la premisa y que el login entra.
 */

function apuntar(que: string) {
  process.stdout.write(`[MEDIDA] ${que}\n`)
}

const ruta = (p: Page) => new URL(p.url()).pathname

async function h1(p: Page): Promise<string> {
  const h = p.getByRole('heading', { level: 1 })
  return (await h.count()) ? ((await h.first().textContent()) ?? '').trim() : '(sin h1)'
}

async function visitar(p: Page, destino: string) {
  await p.goto(destino)
  await p.waitForLoadState('networkidle')
  const prohibido = await p.getByText('No tienes acceso').count()
  apuntar(`${destino} → ${ruta(p)} · h1 «${await h1(p)}» · «No tienes acceso»: ${prohibido > 0}`)
}

test('sonda: la profesora que es madre en su mismo centro', async ({ page }) => {
  const s = sembrado()
  const roles = comoPostgres(
    `SELECT string_agg(rol::text, ',' ORDER BY rol::text) FROM public.roles_usuario
      WHERE usuario_id = '${s.profeMadre.id}' AND centro_id = '${s.centroId}' AND deleted_at IS NULL;`
  )
  expect(roles, 'premisa: profe y tutor_legal en el mismo centro').toBe('profe,tutor_legal')
  apuntar(`P0 roles: ${roles}`)

  await entrarComo(page, s.profeMadre)
  await page.waitForLoadState('networkidle')
  apuntar(`P1 tras el login: ${ruta(page)}`)

  const botones = page.getByRole('button')
  const nombres = (await botones.allTextContents()).map((x) => x.trim())
  apuntar(`P2 botones del selector: ${JSON.stringify(nombres)}`)

  const tutor = page.getByRole('button', { name: 'Tutor legal', exact: true })
  if (await tutor.count()) {
    await tutor.click()
    // La navegación es del cliente (router.push) y la puerta del layout redirige en el servidor: se espera a que
    // la página pinte algo (un h1 o «No tienes acceso»), hasta 30 s, y se apunta lo que haya entonces.
    const algo = page.getByRole('heading', { level: 1 }).or(page.getByText('No tienes acceso'))
    const pinto = await algo
      .first()
      .waitFor({ timeout: 30_000 })
      .then(() => true)
      .catch(() => false)
    await page.waitForLoadState('networkidle')
    const prohibido = await page.getByText('No tienes acceso').count()
    apuntar(
      `P3 tras pulsar «Tutor legal»: ${ruta(page)} · pintó algo en 30 s: ${pinto} · h1 «${await h1(page)}» · «No tienes acceso»: ${prohibido > 0}`
    )
  } else apuntar('P3 no hay botón «Tutor legal»')

  await visitar(page, '/es/family')
  await visitar(page, '/es/family/autorizaciones')
  await visitar(page, '/es/teacher')

  for (const destino of ['/es/messages', '/es/reminders']) {
    await visitar(page, destino)
    const nav = page.getByRole('complementary').first()
    const etiqueta = (await nav.locator('a[href$="/es/profile"]').first().textContent())?.trim()
    const hrefs = await page
      .locator('a[href]')
      .evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''))
    apuntar(
      `${destino} · pie del menú: «${etiqueta}» · enlaces a /es/family: ${hrefs.filter((h) => h.startsWith('/es/family')).length}`
    )
  }
})
