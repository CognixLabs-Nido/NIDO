// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { sinComentarios } from '../../../scripts/check-centro-activo.mjs'

/**
 * Ninguna cuenta recibe un rol sin su acuse de términos y privacidad (decisión de Jose del 2026-12-03: «un guard que
 * impida crear una cuenta de personal sin su acuse»). Medido ese día: la admin de un centro se creó a mano (panel de
 * Supabase + la migración 20261023120100) sin acuse, y `acceptPendingInvitationCore` daba roles a cuentas que ya
 * existían suponiendo que «ya los dio al registrarse».
 *
 * Qué cubre: el CÓDIGO de la app. Cada fichero de `src` que da un rol (`dar_rol_de_invitacion`,
 * `asignarRolDeInvitacion`, `crear_o_anadir_a_familia`) registra o mira el acuse, o está en la lista con su motivo.
 * Un sitio nuevo se pone rojo aquí. Y el proxy pide el acuse a toda cuenta antes que nada (`proxy-acuse.test.ts`).
 * Qué NO cubre: el panel de Supabase y las migraciones, que es por donde entró la admin. Eso lo cierra la base: el
 * trigger `roles_usuario_con_acuse` (`20270226120000`, PR 2) no da un rol vivo a una cuenta sin el acuse, la escriba
 * quien la escriba (`acuse-al-dar-un-rol.rls.test.ts`). Este guard mira por FICHERO, no por camino dentro del fichero.
 */

const RAIZ = path.resolve(__dirname, '../../..')
const RE_DA_ROL =
  /['"`](dar_rol_de_invitacion|crear_o_anadir_a_familia)['"`]|\basignarRolDeInvitacion\s*\(/
// Lo registra (`registrar_consentimiento`), lo mira (`acusesQueFaltan`, `aceptacionGuardada` de la cuenta a medias)
// o lo hace quien crea la cuenta antes del rol (`crearTutorDirecto`, que desde el 2026-12-03 para sin él).
const RE_ACUSE =
  /['"`]registrar_consentimiento['"`]|\bacusesQueFaltan\s*\(|\baceptacionGuardada\b|\bcrearTutorDirecto\s*\(/

const SIN_ACUSE: Record<string, string> = {
  'src/features/centros/contexto/escribir-roles.ts':
    'define asignarRolDeInvitacion y motivoQueImpideElRol (este, sin escribir); el acuse lo miran sus llamadores, que este censo recorre',
  'src/features/lista-espera/actions/invitar-al-alta.ts':
    'pasa p_usuario_id NULL: la RPC no da rol aquí; el rol llega al aceptar (la cuenta nueva registra el acuse; la que ya existía lo necesita, acceptPendingInvitationCore)',
  'src/features/lista-espera/lib/vincular-hijo-tutor-existente.ts':
    'da el rol de tutor a una cuenta que YA existe en otro centro: si no tuviera acuse, la base no da el rol (`roles_usuario_con_acuse`, HINT `sin_acuse`) y se dice (`errorDeLaCuenta`)',
}

function ficheros(dir: string): string[] {
  const res: string[] = []
  for (const nombre of readdirSync(dir)) {
    const abs = path.join(dir, nombre)
    if (statSync(abs).isDirectory()) {
      if (nombre === '__tests__' || nombre === 'test') continue
      res.push(...ficheros(abs))
    } else if (/\.(ts|tsx)$/.test(nombre) && !/\.test\.(ts|tsx)$/.test(nombre)) {
      res.push(path.relative(RAIZ, abs).split(path.sep).join('/'))
    }
  }
  return res
}

const codigo = (rel: string) => sinComentarios(readFileSync(path.join(RAIZ, rel), 'utf8'))

describe('ningún rol sin el acuse de la cuenta', () => {
  const dan = ficheros(path.join(RAIZ, 'src')).filter((rel) => RE_DA_ROL.test(codigo(rel)))

  it('premisa: el censo encuentra los seis ficheros que dan un rol hoy (el patrón caza)', () => {
    expect(dan.sort()).toEqual([
      'src/features/auth/actions/accept-invitation.ts',
      'src/features/auth/actions/cuenta-a-medias.ts',
      'src/features/centros/contexto/escribir-roles.ts',
      'src/features/lista-espera/actions/completar-direccion.ts',
      'src/features/lista-espera/actions/invitar-al-alta.ts',
      'src/features/lista-espera/lib/vincular-hijo-tutor-existente.ts',
    ])
  })

  it.each(ficheros(path.join(RAIZ, 'src')).filter((rel) => RE_DA_ROL.test(codigo(rel))))(
    '%s registra o mira el acuse, o está en la lista con su motivo',
    (rel) => {
      if (rel in SIN_ACUSE) {
        expect(SIN_ACUSE[rel]!.length).toBeGreaterThan(20)
        return
      }
      expect(RE_ACUSE.test(codigo(rel)), `${rel} da un rol sin mirar el acuse`).toBe(true)
    }
  )

  it('la lista no tiene sobrantes: cada entrada sigue dando un rol', () => {
    for (const rel of Object.keys(SIN_ACUSE)) expect(dan, rel).toContain(rel)
  })

  it('accept-invitation tiene dos caminos en un fichero: el de la cuenta que ya existía mira el acuse ANTES del rol', () => {
    const todo = codigo('src/features/auth/actions/accept-invitation.ts')
    const desde = todo.indexOf('export async function acceptPendingInvitationCore')
    expect(desde).toBeGreaterThan(0)
    const hasta = todo.indexOf('\nexport ', desde + 1)
    const nucleo = todo.slice(desde, hasta < 0 ? undefined : hasta)
    const acuse = nucleo.indexOf('acusesQueFaltan(')
    expect(acuse, 'acceptPendingInvitationCore no mira el acuse').toBeGreaterThan(0)
    expect(acuse).toBeLessThan(nucleo.indexOf('asignarRolDeInvitacion('))
  })

  it('el proxy pide el acuse antes que nada: antes del panel de plataforma y de los roles', () => {
    const proxy = codigo('src/proxy.ts')
    const acuse = proxy.indexOf('acusesQueFaltan(')
    expect(acuse).toBeGreaterThan(0)
    expect(acuse).toBeLessThan(proxy.indexOf('esSuperusuario('))
    expect(acuse).toBeLessThan(proxy.indexOf('rolesEnCualquierCentro('))
  })
})
