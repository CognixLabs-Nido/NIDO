import { expect, test, type Page } from '@playwright/test'

/**
 * Un crash no se ve como una lectura fallida, medido en el build de producción (decisiones del 2026-12-20 en
 * `docs/specs/fallos-leidos-c/decisiones/`: «un crash no se ve como una lectura fallida», «los textos de crash,
 * recortados, y «Recargar» en la página» y «NinoAgendaCard distingue por el `digest`, y se mide en la sonda»).
 *
 * En producción Next no le pasa al navegador ni el nombre ni el mensaje de un error del servidor, solo el
 * `digest`: lo que se mide aquí es que el `digest` de `LecturaFallida` llega y que con él el `error.tsx` común y
 * `LimiteSeccion` pintan el cartel que toca. Las sondas no viven en `src/app` (`scripts/ci/cartel-sondas/LEEME.md`);
 * `pantallas.yml` las copia antes del build. No piden sesión.
 */

const TEXTO = {
  lecturaPagina: 'No se ha podido leer esta página. No es que no haya nada: la lectura ha fallado.',
  lecturaSeccion: 'No se ha podido leer esta parte. El resto de la pantalla sí está al día.',
  programaPagina: 'Esta página ha fallado por un error del programa.',
  programaSeccion:
    'Esta parte ha fallado por un error del programa. El resto de la pantalla sí funciona.',
  reintentar: 'Reintentar',
  recargar: 'Recargar',
}

/** Deja escrito en el log del CI lo que salió: es la medida que se cita. */
function apuntar(que: string) {
  process.stdout.write(`[MEDIDA] ${que}\n`)
}

const CARTEL = '[data-testid^="no-se-pudo-leer-"], [data-testid^="fallo-programa-"]'

async function abrir(page: Page, ruta: string) {
  await page.goto(`/es/sonda.cartel/${ruta}`)
  await expect(
    page.locator(CARTEL).first(),
    'premisa: la sonda está y algún cartel salió'
  ).toBeVisible({
    timeout: 30_000,
  })
}

test.describe('la página entera (el error.tsx de [locale])', () => {
  test('una LecturaFallida del servidor: el cartel de lectura, con «Reintentar»', async ({
    page,
  }) => {
    await abrir(page, 'lectura')
    const testid = await page.locator(CARTEL).first().getAttribute('data-testid')
    apuntar(`página, LecturaFallida del servidor → ${testid}`)
    await expect(page.getByText(TEXTO.lecturaPagina, { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: TEXTO.reintentar, exact: true })).toBeVisible()
    await expect(page.getByText(TEXTO.programaPagina, { exact: true })).toHaveCount(0)
  })

  test('un TypeError del servidor: el cartel del programa, con «Recargar» y sin «Reintentar»', async ({
    page,
  }) => {
    await abrir(page, 'crash')
    const testid = await page.locator(CARTEL).first().getAttribute('data-testid')
    apuntar(`página, TypeError del servidor → ${testid}`)
    await expect(page.getByText(TEXTO.programaPagina, { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: TEXTO.recargar, exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: TEXTO.reintentar, exact: true })).toHaveCount(0)
    await expect(page.getByText(TEXTO.lecturaPagina, { exact: true })).toHaveCount(0)
  })
})

test.describe('una parte (LimiteSeccion)', () => {
  test('una LecturaFallida del servidor: el cartel de lectura, y lo de al lado se sigue viendo', async ({
    page,
  }) => {
    await abrir(page, 'seccion-lectura')
    const testid = await page.locator(CARTEL).first().getAttribute('data-testid')
    apuntar(`sección, LecturaFallida del servidor → ${testid}`)
    await expect(page.getByTestId('sonda-al-lado')).toBeVisible()
    await expect(page.getByText(TEXTO.lecturaSeccion, { exact: true })).toBeVisible()
    await expect(page.getByText(TEXTO.programaSeccion, { exact: true })).toHaveCount(0)
  })

  test('un TypeError del servidor: el cartel del programa, sin botón, y lo de al lado se sigue viendo', async ({
    page,
  }) => {
    await abrir(page, 'seccion-crash')
    const testid = await page.locator(CARTEL).first().getAttribute('data-testid')
    apuntar(`sección, TypeError del servidor → ${testid}`)
    await expect(page.getByTestId('sonda-al-lado')).toBeVisible()
    const aviso = page.getByTestId('fallo-programa-seccion')
    await expect(aviso).toHaveText(TEXTO.programaSeccion)
    await expect(aviso.getByRole('button')).toHaveCount(0)
    await expect(page.getByText(TEXTO.lecturaSeccion, { exact: true })).toHaveCount(0)
  })
})

test.describe('el rechazo de una acción (la regla de NinoAgendaCard)', () => {
  async function probar(page: Page, boton: string) {
    const resultado = page.getByTestId('sonda-resultado')
    await expect(page.getByRole('button', { name: boton }), 'premisa: la sonda está').toBeVisible({
      timeout: 30_000,
    })
    await page.getByRole('button', { name: boton }).click()
    await expect(resultado).not.toHaveText('', { timeout: 30_000 })
    return (await resultado.textContent()) ?? ''
  }

  test('una acción que revienta en el servidor llega con digest: fallo del programa', async ({
    page,
  }) => {
    await page.goto('/es/sonda.cartel/accion')
    const r = await probar(page, 'revienta')
    apuntar(`acción, TypeError del servidor → «${r}»`)
    expect(r).toBe('programa digest:si')
  })

  test('una acción que lanza LecturaFallida: lectura (su digest)', async ({ page }) => {
    await page.goto('/es/sonda.cartel/accion')
    const r = await probar(page, 'no-lee')
    apuntar(`acción, LecturaFallida del servidor → «${r}»`)
    expect(r).toBe('lectura digest:si')
  })

  test('la red cortada (la petición de la acción abortada): sin digest, lectura', async ({
    page,
  }) => {
    await page.goto('/es/sonda.cartel/accion')
    let abortadas = 0
    await page.route('**/es/sonda.cartel/accion', (route) => {
      if (route.request().method() === 'POST') {
        abortadas += 1
        return route.abort('failed')
      }
      return route.continue()
    })
    const r = await probar(page, 'revienta')
    apuntar(`acción, red cortada (${abortadas} POST abortados) → «${r}»`)
    expect(abortadas, 'premisa: la petición de la acción se cortó').toBeGreaterThan(0)
    expect(r).toBe('lectura digest:no')
  })
})
