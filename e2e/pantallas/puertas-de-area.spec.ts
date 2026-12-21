import { expect, test, type Browser } from '@playwright/test'

import { comoPostgres, entrarComo, sembrado, type Cuenta, type Sembrado } from './base'

/**
 * Las puertas de cada área, con sesión real en la app construida (decisión del 2026-12-21, «las 57 en un PR, con un
 * test de Pantallas por área»: «las 31 puertas deciden si una página se sirve, y eso es pantalla, no solo base. Quiero al
 * menos un test del job de Pantallas por cada área, con sesión real, que compruebe quién entra y quién no»).
 *
 * Una página por área, la de su función en `src/features/centros/contexto/puertas-de-area.ts`. En cada test, primero
 * alguien que ENTRA (la página se sirve: su URL y su título), y después quien NO entra (acaba en «No tienes acceso»):
 * así un «no entra» no puede salir verde porque la página no se sirva a nadie. Cada persona, en su propio navegador.
 */

const FORBIDDEN = /\/es\/forbidden$/
const NO_TIENES_ACCESO = 'No tienes acceso'

type Quien = 'profe' | keyof Sembrado['cuentas']

function cuenta(s: Sembrado, quien: Quien): Cuenta {
  return quien === 'profe' ? s.profe : s.cuentas[quien]
}

/** Deja escrito en el log del CI lo que salió: es la medida que se cita. */
function apuntar(que: string) {
  process.stdout.write(`[MEDIDA] ${que}\n`)
}

/** Un navegador nuevo con la sesión de `quien`. El superusuario, además, con el centro sembrado como activo. */
async function como(browser: Browser, quien: Quien) {
  const s = sembrado()
  const contexto = await browser.newContext()
  const page = await contexto.newPage()
  await entrarComo(page, cuenta(s, quien))
  if (quien === 'superusuario')
    // Es admin de todos los centros: la cookie es la que pone «elegir centro» (no autoriza nada, `cookie.ts`).
    await contexto.addCookies([
      { name: 'nido_centro_activo', value: s.centroId, url: 'http://localhost:3000' },
    ])
  return { page, cerrar: () => contexto.close() }
}

async function entra(browser: Browser, quien: Quien, ruta: string, titulo: string) {
  const { page, cerrar } = await como(browser, quien)
  try {
    await page.goto(ruta)
    await expect(page, `${quien} se queda en ${ruta}`).toHaveURL(new RegExp(`${ruta}$`))
    await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible()
    apuntar(`${ruta}: ${quien} entra`)
  } finally {
    await cerrar()
  }
}

async function noEntra(browser: Browser, quien: Quien, ruta: string, destino = FORBIDDEN) {
  const { page, cerrar } = await como(browser, quien)
  try {
    await page.goto(ruta)
    await expect(page, `${quien} no se queda en ${ruta}`).toHaveURL(destino)
    if (destino === FORBIDDEN) await expect(page.getByText(NO_TIENES_ACCESO)).toBeVisible()
    apuntar(`${ruta}: ${quien} no entra (${page.url().replace(/^.*\/es\//, '/es/')})`)
  } finally {
    await cerrar()
  }
}

test.describe('Las puertas de cada área, con sesión real', () => {
  test('premisa: quién es quién en el centro sembrado', () => {
    const s = sembrado()
    const roles = (id: string) =>
      comoPostgres(
        `SELECT coalesce(string_agg(rol::text, ',' ORDER BY rol::text), '-') FROM public.roles_usuario
          WHERE usuario_id = '${id}' AND centro_id = '${s.centroId}' AND deleted_at IS NULL;
         SELECT count(*) FROM public.platform_admins WHERE usuario_id = '${id}';`
      )
    expect(Object.fromEntries(Object.entries(s.cuentas).map(([q, c]) => [q, roles(c.id)]))).toEqual(
      {
        titular: 'admin\n0',
        directora: 'directora\n0',
        superusuario: '-\n1',
        tutor: 'tutor_legal\n0',
        autorizado: 'autorizado\n0',
        sinRol: '-\n0',
      }
    )
  })

  test('Dirección (rolDeDireccion): la admin, la directora y el superusuario; la profe y la familia, no', async ({
    browser,
  }) => {
    const [ruta, titulo] = ['/es/admin/menus', 'Menús del centro']
    for (const q of ['titular', 'directora', 'superusuario'] as const)
      await entra(browser, q, ruta, titulo)
    for (const q of ['profe', 'tutor'] as const) await noEntra(browser, q, ruta)
  })

  test('Titular (rolDeTitular): la admin del centro; ni la directora ni el superusuario', async ({
    browser,
  }) => {
    const [ruta, titulo] = ['/es/admin/datos-bloqueados', 'Datos bloqueados']
    await entra(browser, 'titular', ruta, titulo)
    for (const q of ['directora', 'superusuario'] as const) await noEntra(browser, q, ruta)
  })

  test('Personal (rolDelPersonal): la profe y Dirección; la familia, no', async ({ browser }) => {
    const [ruta, titulo] = ['/es/teacher/servicios', 'Parte de servicios']
    for (const q of ['profe', 'directora'] as const) await entra(browser, q, ruta, titulo)
    await noEntra(browser, 'tutor', ruta)
  })

  test('Solo la profesora (rolDeLaProfesora): Dirección, no', async ({ browser }) => {
    const [ruta, titulo] = ['/es/teacher/familias', 'Familias']
    await entra(browser, 'profe', ruta, titulo)
    await noEntra(browser, 'directora', ruta)
  })

  test('Familia (rolDeFamilia): el tutor legal y el autorizado; Dirección y la profe, no', async ({
    browser,
  }) => {
    const [ruta, titulo] = ['/es/family/autorizaciones', 'Autorizaciones']
    for (const q of ['tutor', 'autorizado'] as const) await entra(browser, q, ruta, titulo)
    for (const q of ['directora', 'profe'] as const) await noEntra(browser, q, ruta)
  })

  // Dirección se queda fuera de todo /family, también del calendario (decisión del 2026-12-21): su calendario es
  // /admin/calendario. Lo cierra el proxy antes que la página.
  test('El calendario de la familia (rolDeFamilia): la familia; ni Dirección ni la profe', async ({
    browser,
  }) => {
    const [ruta, titulo] = ['/es/family/calendario', 'Calendario del centro']
    for (const q of ['tutor', 'autorizado'] as const) await entra(browser, q, ruta, titulo)
    for (const q of ['directora', 'profe'] as const) await noEntra(browser, q, ruta)
  })

  test('Comunicaciones (rolDeComunicaciones): los cuatro roles; sin rol en el centro, no', async ({
    browser,
  }) => {
    const [ruta, titulo] = ['/es/reminders', 'Recordatorios']
    for (const q of ['directora', 'profe', 'tutor', 'autorizado'] as const)
      await entra(browser, q, ruta, titulo)
    await noEntra(browser, 'sinRol', ruta)
  })

  test('Nuevo anuncio (rolDelPersonal): la profe sí; la familia vuelve a Mensajes', async ({
    browser,
  }) => {
    const ruta = '/es/messages/nuevo-anuncio'
    await entra(browser, 'profe', ruta, 'Nuevo anuncio')
    await noEntra(browser, 'tutor', ruta, /\/es\/messages$/)
  })
})
