import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { expect, type Page } from '@playwright/test'

/**
 * Lo común de las medidas de pantalla con la app real (decisión del 2026-12-19, «Las pantallas se miden con la app
 * real, con Playwright, en todos los PR»): la app construida y arrancada contra la base EFÍMERA del CI, con una
 * sesión de verdad. Lo que siembra `sembrar.ts` llega aquí por un fichero temporal del runner (fuera del repo y de
 * `test-results/`, que Playwright vacía).
 */

export const ESTADO = path.join(process.env.RUNNER_TEMP ?? tmpdir(), 'nido-pantallas-estado.json')

export interface Cuenta {
  email: string
  password: string
  nombre: string
}

export interface Sembrado {
  centroId: string
  aulaConPersonal: { id: string; nombre: string }
  aulaSinNadie: { id: string; nombre: string }
  profe: Cuenta
  /** Las cuentas de las puertas de cada área, sin aula ni niño: solo su rol en el centro (o ninguno). */
  cuentas: Record<
    'titular' | 'directora' | 'superusuario' | 'tutor' | 'autorizado' | 'sinRol',
    Cuenta & { id: string }
  >
  /** SONDA profe-madre (no se mergea): profe y tutor_legal en el MISMO centro, sin niño. */
  profeMadre: Cuenta & { id: string }
  /** Mes con plantilla publicada: un día con menú y otro sin él, los dos laborables. */
  diaConMenu: string
  diaSinMenu: string
  primeroDelMenu: string
  /** Un laborable de un mes sin plantilla publicada. */
  diaMesSinPlantilla: string
}

export function sembrado(): Sembrado {
  return JSON.parse(readFileSync(ESTADO, 'utf8')) as Sembrado
}

/**
 * SQL como `postgres` contra la base efímera, para romper de verdad una lectura (quitar un permiso, poner una
 * política) y dejarla como estaba. Solo una base local: como `postgres` se quitan permisos.
 */
export function comoPostgres(sql: string): string {
  const url = process.env.DB_URL
  if (!url)
    throw new Error('DB_URL: las medidas de pantalla solo corren contra la base efímera del CI')
  const host = new URL(url).hostname
  if (host !== '127.0.0.1' && host !== 'localhost')
    throw new Error(`comoPostgres: DB_URL no es local (${host})`)
  return execFileSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-qAt', '-f', '-'], {
    input: sql,
    encoding: 'utf8',
  }).trim()
}

/** Rompe algo mientras dura `fn` y lo devuelve como estaba, pase lo que pase. */
export async function con(romper: string, reponer: string, fn: () => Promise<void>): Promise<void> {
  comoPostgres(romper)
  try {
    await fn()
  } finally {
    comoPostgres(reponer)
  }
}

/** Entra con email y contraseña por la pantalla de login, como entra una persona. */
export async function entrar(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/es/login')
  // Los textos de `auth.login` en messages/es.json.
  await page.getByLabel('Correo electrónico', { exact: true }).fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page, 'el login de la profesora aterriza en /teacher').toHaveURL(
    /\/es\/teacher(\b|\/|$)/,
    {
      timeout: 30_000,
    }
  )
}

/**
 * Entra como cualquiera de las cuentas sembradas, por la pantalla de login, sin dar por hecho adónde aterriza (cada rol
 * va a su inicio, y el superusuario puede ir a elegir centro): espera a salir de `/login`, y si sigue ahí, el login
 * falló.
 */
export async function entrarComo(page: Page, cuenta: Cuenta): Promise<void> {
  await page.goto('/es/login')
  await page.getByLabel('Correo electrónico', { exact: true }).fill(cuenta.email)
  await page.getByLabel('Contraseña', { exact: true }).fill(cuenta.password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page, `el login de ${cuenta.nombre} sale de /login`).not.toHaveURL(/\/es\/login/, {
    timeout: 30_000,
  })
}
