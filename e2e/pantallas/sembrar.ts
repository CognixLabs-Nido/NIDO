import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { createClient } from '@supabase/supabase-js'

import { CONSENT_OBLIGATORIOS, CONSENT_VERSIONS } from '../../src/shared/lib/consent-versions'

import { ESTADO, type Cuenta, type Sembrado } from './base'

/**
 * Siembra de las medidas de pantalla, en la base EFÍMERA del CI: un centro con su curso activo, dos aulas (una con
 * la profesora, otra sin nadie), la profesora con su cuenta, sus acuses y su rol, las cuentas de las puertas de cada
 * área (la admin, la directora, el superusuario, una tutora legal, un autorizado y alguien sin rol), y una plantilla de menú publicada
 * del mes siguiente con un día con menú y otro sin él. El mes de hoy queda SIN plantilla (el caso de diciembre).
 * Todo con nombres ficticios. Lo que los tests necesitan se escribe en `ESTADO` (un temporal del runner).
 */

function obligatoria(n: string): string {
  const v = process.env[n]
  if (!v)
    throw new Error(`Falta ${n}: las medidas de pantalla corren contra la base efímera del CI`)
  return v
}

/** Hoy en Madrid, AAAA-MM-DD. */
function hoyMadrid(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
}

function laborables(anio: number, mes: number, cuantos: number): string[] {
  const dias: string[] = []
  for (let d = 1; dias.length < cuantos; d++) {
    const f = new Date(Date.UTC(anio, mes - 1, d))
    const dow = f.getUTCDay()
    if (dow !== 0 && dow !== 6) dias.push(f.toISOString().slice(0, 10))
  }
  return dias
}

function mesMas(anio: number, mes: number, n: number): [number, number] {
  const t = anio * 12 + (mes - 1) + n
  return [Math.floor(t / 12), (t % 12) + 1]
}

export default async function sembrar(): Promise<void> {
  const url = obligatoria('NEXT_PUBLIC_SUPABASE_URL')
  const host = new URL(url).hostname
  if (host !== '127.0.0.1' && host !== 'localhost')
    throw new Error(`sembrar: la API no es local (${host}); solo la base efímera`)
  const svc = createClient(url, obligatoria('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  /** El dato de una escritura, o lanza: ni un error ni un vacío pasan. */
  const ok = <T>(
    r: { data: T; error: { message: string } | null },
    que: string
  ): NonNullable<T> => {
    if (r.error) throw new Error(`sembrar, ${que}: ${r.error.message}`)
    if (r.data === null || r.data === undefined) throw new Error(`sembrar, ${que}: sin respuesta`)
    return r.data
  }
  /** Una escritura sin dato que devolver: solo mira el error. */
  const hecho = (r: { error: { message: string } | null }, que: string): void => {
    if (r.error) throw new Error(`sembrar, ${que}: ${r.error.message}`)
  }

  const hoy = hoyMadrid()
  const [anio, mes] = hoy.split('-').map(Number) as [number, number]
  const inicioCurso = `${mes >= 9 ? anio : anio - 1}-09-01`
  const finCurso = `${(mes >= 9 ? anio : anio - 1) + 1}-08-31`

  const centroId = randomUUID()
  hecho(
    await svc.from('centros').insert({
      id: centroId,
      nombre: `Centro Demo Pantallas ${centroId.slice(0, 8)}`,
      direccion: 'Calle Falsa 123',
      telefono: '+34 000 000 000',
      email_contacto: `${centroId.slice(0, 8)}@nido.test`,
      idioma_default: 'es',
    }),
    'centro'
  )
  const curso = ok(
    await svc
      .from('cursos_academicos')
      .insert({
        centro_id: centroId,
        nombre: `Curso Demo ${inicioCurso.slice(0, 4)}`,
        fecha_inicio: inicioCurso,
        fecha_fin: finCurso,
        estado: 'activo',
      })
      .select('id')
      .single(),
    'curso'
  )
  const aula = async (nombre: string) => {
    const a = ok(
      await svc.from('aulas').insert({ centro_id: centroId, nombre }).select('id').single(),
      `aula ${nombre}`
    )
    hecho(
      await svc.from('aulas_curso').insert({
        centro_id: centroId,
        aula_id: a.id,
        curso_academico_id: curso.id,
        tramo_edad: [anio - 2],
        capacidad: 12,
      }),
      `aulas_curso ${nombre}`
    )
    return { id: a.id, nombre }
  }
  const aulaConPersonal = await aula('Aula Demo Pantallas Uno')
  const aulaSinNadie = await aula('Aula Demo Pantallas Dos')

  /**
   * Una cuenta con login real y sus acuses (sin ellos no entra: la puerta del acuse), con su rol en el centro o sin
   * ninguno. El superusuario no lleva rol (ADR-0061, `platform_admins_sin_roles`): va a `platform_admins`.
   */
  const cuentaCon = async (
    nombre: string,
    rol: 'admin' | 'directora' | 'profe' | 'tutor_legal' | 'autorizado' | null,
    superusuario = false
  ): Promise<Cuenta & { id: string }> => {
    const c = {
      email: `pantallas-${randomUUID()}@nido.test`,
      password: `Pantallas-${randomUUID()}`,
      nombre,
    }
    const creada = await svc.auth.admin.createUser({
      email: c.email,
      password: c.password,
      email_confirm: true,
      user_metadata: { idioma_preferido: 'es', nombre_completo: c.nombre },
    })
    if (creada.error || !creada.data.user)
      throw new Error(`sembrar, cuenta ${nombre}: ${creada.error?.message ?? 'sin usuario'}`)
    const id = creada.data.user.id
    for (const tipo of CONSENT_OBLIGATORIOS)
      hecho(
        await svc.rpc('registrar_consentimiento', {
          p_usuario_id: id,
          p_tipo: tipo,
          p_version: CONSENT_VERSIONS[tipo],
        }),
        `acuse ${tipo} de ${nombre}`
      )
    if (rol)
      hecho(
        await svc.from('roles_usuario').insert({ usuario_id: id, centro_id: centroId, rol }),
        `rol de ${nombre}`
      )
    if (superusuario)
      hecho(await svc.from('platform_admins').insert({ usuario_id: id }), `superusuario ${nombre}`)
    return { ...c, id }
  }

  const { id: profeId, ...profe } = await cuentaCon('Profe Demo Pantallas', 'profe')
  // Las de las puertas de cada área (decisión del 2026-12-21): una por cada forma de entrar.
  const cuentas: Sembrado['cuentas'] = {
    titular: await cuentaCon('Admin Demo Pantallas', 'admin'),
    directora: await cuentaCon('Directora Demo Pantallas', 'directora'),
    superusuario: await cuentaCon('Super Demo Pantallas', null, true),
    tutor: await cuentaCon('Tutora Demo Pantallas', 'tutor_legal'),
    autorizado: await cuentaCon('Autorizado Demo Pantallas', 'autorizado'),
    sinRol: await cuentaCon('Sin Rol Demo Pantallas', null),
  }
  // SONDA profe-madre (no se mergea): la misma persona, profesora y tutora legal en este centro.
  const profeMadre = await cuentaCon('Profe Madre Demo Pantallas', 'profe')
  hecho(
    await svc
      .from('roles_usuario')
      .insert({ usuario_id: profeMadre.id, centro_id: centroId, rol: 'tutor_legal' }),
    'segundo rol de la profe-madre'
  )
  hecho(
    await svc.from('profes_aulas').insert({
      profe_id: profeId,
      aula_id: aulaConPersonal.id,
      curso_academico_id: curso.id,
      fecha_inicio: inicioCurso,
      tipo_personal_aula: 'profesora',
    }),
    'asignación'
  )

  const [anioMenu, mesMenu] = mesMas(anio, mes, 1)
  const [diaConMenu, diaSinMenu] = laborables(anioMenu, mesMenu, 2) as [string, string]
  const [anioVacio, mesVacio] = mesMas(anio, mes, 2)
  const [diaMesSinPlantilla] = laborables(anioVacio, mesVacio, 1) as [string]
  const plantilla = ok(
    await svc
      .from('plantillas_menu_mensual')
      .insert({
        centro_id: centroId,
        mes: mesMenu,
        anio: anioMenu,
        estado: 'publicada',
        creada_por: profeId,
      })
      .select('id')
      .single(),
    'plantilla'
  )
  const primeroDelMenu = 'Lentejas demo'
  hecho(
    await svc
      .from('menu_dia')
      .insert({ plantilla_id: plantilla.id, fecha: diaConMenu, comida_primero: primeroDelMenu }),
    'menú del día'
  )

  const estado: Sembrado = {
    centroId,
    aulaConPersonal,
    aulaSinNadie,
    profe,
    diaConMenu,
    diaSinMenu,
    primeroDelMenu,
    diaMesSinPlantilla,
    cuentas,
    profeMadre,
  }
  mkdirSync(path.dirname(ESTADO), { recursive: true })
  writeFileSync(ESTADO, JSON.stringify(estado))
}
