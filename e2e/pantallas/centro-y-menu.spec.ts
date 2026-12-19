import { expect, test, type Page } from '@playwright/test'

import { con, entrar, sembrado } from './base'

/**
 * Centro y Menú de la profesora, medidos con su sesión en la app real (decisiones del 2026-12-19: «Centro y Menú
 * medidos con sesión de profesora; "no puedo leerlo" nunca sale como "no hay"» y «Las pantallas se miden con la app
 * real…»). Los fallos son de verdad, en la base efímera: se le quita a `authenticated` el permiso de ejecutar la
 * función, o se le niega la plantilla con una política, y se devuelve como estaba al acabar cada test.
 *
 * Uno detrás de otro (un solo worker, `playwright.pantallas.config.ts`): cada test que rompe algo lo rompe para toda la
 * base, y lo repone al acabar. Sin el modo `serial`, a propósito: un rojo no salta los siguientes, y cada medida sale.
 */

const TEXTO = {
  sinPlantilla: 'El admin del centro aún no ha publicado el menú de este mes.',
  diaSinMenu: 'Este día no tiene menú.',
  noSePudoLeerSeccion: 'No se ha podido leer esta parte. El resto de la pantalla sí está al día.',
  noSePudoLeerPagina:
    'No se ha podido leer esta página. No es que no haya nada: la lectura ha fallado.',
  aulaSinNadie: 'Esta aula no tiene a nadie asignado.',
  paseSinPlantilla: 'Este mes no hay menú publicado.',
  paseDiaSinMenu: 'Este día no tiene menú.',
  paseNoLeido: 'No se ha podido leer el menú.',
}

const SIN_EJECUTAR = (fn: string) => [
  `REVOKE EXECUTE ON FUNCTION public.${fn} FROM authenticated;`,
  `GRANT EXECUTE ON FUNCTION public.${fn} TO authenticated;`,
]
const PLANTILLA_NEGADA = [
  ['plantillas_menu_mensual', 'menu_dia']
    .map(
      (t) =>
        `CREATE POLICY zz_pantallas_niega_lectura ON public.${t} AS RESTRICTIVE FOR SELECT TO authenticated USING (false);`
    )
    .join('\n'),
  ['plantillas_menu_mensual', 'menu_dia']
    .map((t) => `DROP POLICY IF EXISTS zz_pantallas_niega_lectura ON public.${t};`)
    .join('\n'),
]

/** Deja escrito en el log del CI lo que salió: es la medida que se cita. */
function apuntar(que: string) {
  process.stdout.write(`[MEDIDA] ${que}\n`)
}

async function comoProfe(page: Page) {
  const s = sembrado()
  await entrar(page, s.profe.email, s.profe.password)
  return s
}

test.describe('Centro', () => {
  test('las aulas del curso activo con quién está en cada una', async ({ page }) => {
    const s = await comoProfe(page)
    await page.goto('/es/teacher/centro')
    await expect(page.getByRole('heading', { level: 1, name: 'Centro' })).toBeVisible()
    const uno = page.getByTestId('centro-aula').filter({ hasText: s.aulaConPersonal.nombre })
    const dos = page.getByTestId('centro-aula').filter({ hasText: s.aulaSinNadie.nombre })
    await expect(uno).toContainText(s.profe.nombre)
    await expect(dos.getByTestId('centro-aula-sin-nadie')).toHaveText(TEXTO.aulaSinNadie)
    apuntar(`Centro: ${await page.getByTestId('centro-aula').count()} tarjetas de aula`)
  })

  test('si no se puede leer la estructura, lo dice: ni aulas vacías ni «sin aulas»', async ({
    page,
  }) => {
    await comoProfe(page)
    const [romper, reponer] = SIN_EJECUTAR('estructura_del_centro(uuid)')
    await con(romper, reponer, async () => {
      await page.goto('/es/teacher/centro')
      // El bloque lleva además el botón «Reintentar» (medido en el run 50426137590).
      await expect(page.getByTestId('no-se-pudo-leer-pagina')).toContainText(
        TEXTO.noSePudoLeerPagina
      )
      await expect(page.getByTestId('centro-aula')).toHaveCount(0)
      apuntar('Centro con la lectura caída: no-se-pudo-leer-pagina')
    })
  })
})

test.describe('Menú', () => {
  test('hoy, en un mes sin plantilla publicada: «no se ha publicado»', async ({ page }) => {
    await comoProfe(page)
    await page.goto('/es/teacher/menu')
    await expect(page.getByTestId('widget-menu-vacio')).toHaveText(TEXTO.sinPlantilla)
    await expect(page.getByTestId('no-se-pudo-leer-seccion')).toHaveCount(0)
    apuntar(`Menú hoy (${await page.getByTestId('menu-fecha').innerText()}): widget-menu-vacio`)
  })

  test('un día con menú lo enseña; el de al lado, «este día no tiene menú»', async ({ page }) => {
    const s = await comoProfe(page)
    await page.goto(`/es/teacher/menu?fecha=${s.diaConMenu}`)
    await expect(page.getByTestId('widget-menu-del-dia')).toContainText(s.primeroDelMenu)
    await page.goto(`/es/teacher/menu?fecha=${s.diaSinMenu}`)
    await expect(page.getByTestId('widget-menu-dia-sin-menu')).toHaveText(TEXTO.diaSinMenu)
    await expect(page.getByTestId('widget-menu-vacio')).toHaveCount(0)
  })

  test('si no se puede leer, lo dice, y NO como «no se ha publicado»', async ({ page }) => {
    await comoProfe(page)
    const [romper, reponer] = SIN_EJECUTAR('menu_del_dia_con_motivo(uuid, date)')
    await con(romper, reponer, async () => {
      await page.goto('/es/teacher/menu')
      // Dónde cae el fallo (la tarjeta o la página entera) es lo que el test en el árbol no podía decir: se
      // mide aquí. Las dos dicen que no se pudo leer; ninguna dice «no hay».
      const seccion = page.getByTestId('no-se-pudo-leer-seccion')
      const pagina = page.getByTestId('no-se-pudo-leer-pagina')
      await expect(seccion.or(pagina)).toBeVisible()
      await expect(page.getByTestId('widget-menu-vacio')).toHaveCount(0)
      await expect(page.getByTestId('widget-menu-dia-sin-menu')).toHaveCount(0)
      const donde =
        (await seccion.count()) > 0 ? 'no-se-pudo-leer-seccion' : 'no-se-pudo-leer-pagina'
      apuntar(`Menú con la lectura caída: ${donde}`)
      await expect(donde === 'no-se-pudo-leer-seccion' ? seccion : pagina).toContainText(
        donde === 'no-se-pudo-leer-seccion' ? TEXTO.noSePudoLeerSeccion : TEXTO.noSePudoLeerPagina
      )
    })
  })

  test('con la plantilla NEGADA por la RLS, el día sin menú sigue diciendo «este día no tiene menú»', async ({
    page,
  }) => {
    const s = await comoProfe(page)
    const [romper, reponer] = PLANTILLA_NEGADA
    await con(romper, reponer, async () => {
      await page.goto(`/es/teacher/menu?fecha=${s.diaSinMenu}`)
      await expect(page.getByTestId('widget-menu-dia-sin-menu')).toHaveText(TEXTO.diaSinMenu)
      await expect(page.getByTestId('widget-menu-vacio')).toHaveCount(0)
      apuntar('Menú con la plantilla negada por la RLS: widget-menu-dia-sin-menu')
    })
  })
})

test.describe('El menú en el pase rápido', () => {
  const pase = (aula: string, fecha: string) =>
    `/es/teacher/aula/${aula}/pase-rapido?fecha=${fecha}&momento=comida`

  test('mes sin plantilla, día sin menú y día con menú: cada uno el suyo', async ({ page }) => {
    const s = await comoProfe(page)
    await page.goto(pase(s.aulaConPersonal.id, s.diaMesSinPlantilla))
    await expect(page.getByTestId('pase-menu-ausente')).toHaveText(TEXTO.paseSinPlantilla)
    await page.goto(pase(s.aulaConPersonal.id, s.diaSinMenu))
    await expect(page.getByTestId('pase-menu-ausente')).toHaveText(TEXTO.paseDiaSinMenu)
    await page.goto(pase(s.aulaConPersonal.id, s.diaConMenu))
    await expect(page.getByTestId('pase-menu')).toContainText(s.primeroDelMenu)
  })

  test('si no se puede leer, «no se ha podido leer el menú», y el pase sale', async ({ page }) => {
    const s = await comoProfe(page)
    const [romper, reponer] = SIN_EJECUTAR('menu_del_dia_con_motivo(uuid, date)')
    await con(romper, reponer, async () => {
      await page.goto(pase(s.aulaConPersonal.id, s.diaSinMenu))
      await expect(page.getByTestId('pase-menu-ausente')).toHaveText(TEXTO.paseNoLeido)
      await expect(page.getByTestId('pase-rapido-no-leido')).toHaveCount(0)
    })
  })

  test('con la plantilla NEGADA por la RLS, el día sin menú sigue siendo «este día no tiene menú»', async ({
    page,
  }) => {
    const s = await comoProfe(page)
    const [romper, reponer] = PLANTILLA_NEGADA
    await con(romper, reponer, async () => {
      await page.goto(pase(s.aulaConPersonal.id, s.diaSinMenu))
      await expect(page.getByTestId('pase-menu-ausente')).toHaveText(TEXTO.paseDiaSinMenu)
    })
  })
})
