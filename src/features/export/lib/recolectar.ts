import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/types/db'
import { rolesDelSujetoParaExport } from '@/features/centros/contexto/roles-de-otros'
import {
  COLUMNAS_CONTENIDO_FIRMA,
  leerContenidoFirmas,
} from '@/features/autorizaciones/lib/contenido-firmas'
import {
  COLUMNAS_CONTENIDO_FIRMA_DOCUMENTO,
  leerContenidoFirmasDocumentos,
} from '@/features/documentos-centro/lib/contenido-firmas-documentos'
import {
  COLUMNAS_CONTENIDO_FIRMA_FICHA,
  leerContenidoFirmasFicha,
} from '@/features/alta/lib/contenido-firmas-ficha'
import { COLUMNAS_GESTION_NINO, leerFichaGestionDe } from '@/features/ninos/lib/ficha-gestion'
import {
  COLUMNAS_TARJETA_NINO,
  leerTarjetaSanitariaDe,
} from '@/features/ninos/lib/tarjeta-sanitaria'
import { fichaMedicaBloqueadaDesde } from '@/features/ninos/lib/ficha-medica-bloqueada'

import {
  BUCKET_DNI_TUTORES,
  BUCKET_LIBRO_FAMILIA,
  BUCKET_SIP_NINOS,
  BUCKET_MANDATO_SEPA,
  BUCKET_NINOS_FOTOS,
  BUCKET_RECOGIDA_ADJUNTOS,
  BUCKET_USUARIOS_FOTOS,
} from '@/shared/lib/adjuntos/storage'

import { EXPORT_URL_TTL_SEGUNDOS, type AdjuntoExport } from '../types'

import {
  columnasDe,
  enSuLugarDe,
  entregar,
  rolesDe,
  type ClavesEnSuLugar,
  type FilaDe,
  type RutaRecolectar,
} from './columnas-recolectar'
import { cargarHistoria, rolALaFecha, type Historia } from './roles-a-la-fecha'

type Client = SupabaseClient<Database>

/** Resultado de recolectar un sujeto: el objeto a exportar + su centro (para el log). */
export interface Recolectado {
  data: Record<string, unknown>
  centroId: string | null
}

function caducaEn(): string {
  return new Date(Date.now() + EXPORT_URL_TTL_SEGUNDOS * 1000).toISOString()
}

/**
 * Desde qué centro se pide el export (los centros no se cruzan, 2026-11-30): la Dirección recibe lo
 * de ese centro y nada de otro. `null` es la persona ENTERA, de todos sus centros (art. 15): solo la
 * persona misma (`/export/me`) o el superusuario; la base lo exige (`export_datos_sujeto`, 22023).
 * Obligatorio en cada llamada: que nadie lo olvide y exporte sin centro por defecto.
 */
export type CentroDelExport = string | null

/** Opciones del export que dependen de la ruta, no de quien lo pide. */
export interface OpcionesRecolectar {
  /** Desde qué centro se pide (`CentroDelExport`). */
  centroId: CentroDelExport
  /**
   * `matriculas.motivo_baja` (notas internas de Dirección): solo en el export de Dirección
   * (`/export/[tipo]/[id]`), nunca en `/export/me`. Aun pedido, solo sale si quien exporta es
   * admin del centro: `get_motivos_baja_matriculas` da 42501 a cualquier otro.
   */
  incluirMotivoBaja?: boolean
}

type Fila = Record<string, unknown>

/**
 * Lo que el export añade sobre lo que la sesión ya lee: `export_datos_sujeto`
 * (`20261014120000`). El control de acceso vive en la función: el propio usuario, un tutor
 * legal del niño o el admin de su centro. Cualquier otro (la profe, el autorizado) recibe
 * 42501, que aquí es una AUSENCIA legítima (`null`); cualquier otro error es un fallo y
 * rompe el export, que no puede salir incompleto sin decirlo.
 */
async function datosSujeto(
  client: Client,
  tipo: 'usuario' | 'nino' | 'tutor',
  id: string,
  centroId: CentroDelExport
): Promise<Fila | null> {
  const { data, error } = await client.rpc('export_datos_sujeto', {
    p_sujeto_tipo: tipo,
    p_sujeto_id: id,
    ...(centroId ? { p_centro_id: centroId } : {}),
  })
  if (error) {
    if (error.code === '42501') return null
    throw new Error(`export_datos_sujeto falló: ${error.message}`)
  }
  return (data ?? {}) as Fila
}

const NOTA_SIN_DATOS_AMPLIADOS =
  'Los datos administrativos, de admisión y de cobros solo los exportan la persona interesada, sus tutores legales y la Dirección del centro.'

/**
 * Las filas de una relación embebida o de una clave de la base. PostgREST entrega una relación uno a muchos como
 * lista y una uno a uno como OBJETO (o null): desde `20270302120000`, la siesta (`UNIQUE (agenda_id)`). Hasta el
 * 2026-12-18 todo lo que no era lista salía como lista vacía, y el export (art. 15 y 20) perdía la siesta sin decirlo.
 * La lista, tal cual; el objeto, una fila; null, ninguna. Cualquier otra cosa no es una fila y el export no sale:
 * no puede salir incompleto sin decirlo. Lo mide `src/test/rls/export-uno-a-uno.rls.test.ts`.
 */
function filas(v: unknown): Fila[] {
  if (v === null || v === undefined) return []
  if (typeof v !== 'object') throw new Error(`export: se esperaban filas y llegó un ${typeof v}`)
  return Array.isArray(v) ? (v as Fila[]) : [v as Fila]
}

interface Lectura {
  data: unknown
  error: { message: string } | null
}

/**
 * El resultado de una lectura del export. Un fallo rompe el export, que no puede salir incompleto
 * sin decirlo: con las columnas pedidas una a una (`columnasDe`), una columna que ya no está en la
 * base da error, y antes ese error salía como una sección vacía. Lo que la RLS no deja ver no es un
 * fallo: llega como 0 filas, sin error.
 */
function leido<T>(que: string, r: { data: T[] | null; error: { message: string } | null }): T[] {
  // Sin cast: el tipo de las filas sale de la consulta (el `select` escrito). Antes era `r: Lectura`
  // y `as T[]` con el tipo a mano, y un select o un tipo equivocados compilaban (decisión del
  // 2026-12-17, la segunda puerta del guard de doble cast).
  if (r.error) throw new Error(`export: la lectura de ${que} falló: ${r.error.message}`)
  return r.data ?? []
}

/** Las filas de una sección del catálogo: solo sus columnas que salen, que son las que se piden. */
function filasDe<R extends RutaRecolectar>(ruta: R, r: Lectura): FilaDe<R>[] {
  if (r.error) throw new Error(`export: la lectura de ${ruta} falló: ${r.error.message}`)
  // El select lo arma `columnasDe` en ejecución: la consulta no trae tipo (postgrest-js lo da como
  // `GenericStringError`), y `FilaDe` sale del mismo catálogo que las columnas pedidas.
  return (r.data ?? []) as FilaDe<R>[]
}

/** Cómo dar lo legible que va en lugar de cada id de la sección (`enSuLugar`), por su clave. */
type Legible<R extends RutaRecolectar> = [ClavesEnSuLugar<R>] extends [never]
  ? []
  : [Record<ClavesEnSuLugar<R>, (id: unknown) => unknown>]

/**
 * Las filas de una sección tal como se entregan (R1-R7 de `columnas-recolectar.ts`): sin lo que no
 * sale, con el rol a la fecha en lugar del uuid de quien hizo algo (R4), y con lo que la persona
 * reconoce en lugar de los id que se cambian (`enSuLugar`, 2c). `donde` da el centro y el niño de
 * cada fila, que deciden el rol. Una sección con `enSuLugar` no compila sin `legible`.
 */
function entregadas<R extends RutaRecolectar>(
  ruta: R,
  filasLeidas: FilaDe<R>[],
  historia: Historia,
  sujetoId: string | null,
  donde: (f: Fila) => { centroId: string | null; ninoId: string | null },
  ...legible: Legible<R>
): Fila[] {
  const roles = rolesDe(ruta)
  const dar = legible[0] as Record<string, (id: unknown) => unknown> | undefined
  return filasLeidas.map((leida) => {
    const f = { ...(leida as unknown as Fila) }
    for (const { columna, clave } of enSuLugarDe(ruta)) {
      const d = dar?.[clave]
      if (!d) throw new Error(`export: ${ruta} no da «${clave}» en lugar de ${columna}`)
      f[clave] = d(f[columna])
    }
    if (roles.length > 0) {
      const { centroId, ninoId } = donde(f)
      for (const r of roles) {
        f[r.clave] = rolALaFecha(historia, {
          usuarioId: f[r.columna],
          fecha: f[r.fecha],
          centroId,
          ninoId,
          sujetoId,
        })
      }
    }
    return entregar(ruta, f)
  })
}

/** Los uuid de las personas cuyo rol hay que dar en las filas de una sección. */
function personasDe<R extends RutaRecolectar>(ruta: R, filasLeidas: FilaDe<R>[]): string[] {
  const columnas = rolesDe(ruta).map((r) => r.columna)
  return filasLeidas.flatMap((leida) =>
    columnas
      .map((c) => (leida as unknown as Fila)[c])
      .filter((u): u is string => typeof u === 'string')
  )
}

/** La fila del sujeto (`maybeSingle`): null si no existe o la RLS no la deja ver. */
function filaDe<R extends RutaRecolectar>(ruta: R, r: Lectura): FilaDe<R> | null {
  if (r.error) throw new Error(`export: la lectura de ${ruta} falló: ${r.error.message}`)
  return (r.data ?? null) as FilaDe<R> | null
}

/**
 * Las columnas de una sección que la sesión lee de la tabla. Desde `20270115130000` las de gestión
 * de `ninos` y el contenido de las firmas no se leen de la tabla: salen por su función, y aquí se
 * piden aparte (`conGestion`, `conContenido`). `extra` añade lo que hace falta para unirlas (el id,
 * que `entregar` quita).
 */
function deLaTabla(ruta: RutaRecolectar, porFuncion: readonly string[], extra: string[] = []) {
  const cols = columnasDe(ruta)
    .split(', ')
    .filter((c) => !porFuncion.includes(c))
  return [...new Set([...extra, ...cols])].join(', ')
}

/**
 * De dónde sale el contenido de cada clase de firma: las de autorización por `contenido_firmas`
 * (`20270115130000`) y las de los documentos del centro por `contenido_firmas_documentos`
 * (`20270125130000`).
 */
const FIRMAS_AUTORIZACION = {
  columnas: COLUMNAS_CONTENIDO_FIRMA,
  leer: leerContenidoFirmas,
} as const
const FIRMAS_DOCUMENTOS = {
  columnas: COLUMNAS_CONTENIDO_FIRMA_DOCUMENTO,
  leer: leerContenidoFirmasDocumentos,
} as const
/** Fase 10b (`20270128120000`): las firmas de la ficha del alta, por `contenido_firmas_ficha`. */
const FIRMAS_FICHA = {
  columnas: COLUMNAS_CONTENIDO_FIRMA_FICHA,
  leer: leerContenidoFirmasFicha,
} as const

/**
 * A cada firma, su contenido (`contenido_firmas`: quien firmó, el tutor legal, la profe del niño y
 * la Dirección; `contenido_firmas_documentos`: quien firmó, el tutor legal y la Dirección). Solo las
 * columnas que la sección entrega; lo que la función no le da a quien exporta, no sale. Si la
 * función falla, el export falla: nunca una firma sin su contenido como si no lo tuviera.
 */
async function conContenido<R extends RutaRecolectar>(
  client: Client,
  ruta: R,
  filasLeidas: FilaDe<R>[],
  origen:
    | typeof FIRMAS_AUTORIZACION
    | typeof FIRMAS_DOCUMENTOS
    | typeof FIRMAS_FICHA = FIRMAS_AUTORIZACION
): Promise<FilaDe<R>[]> {
  const pedidas = (origen.columnas as readonly string[]).filter((c) =>
    columnasDe(ruta).split(', ').includes(c)
  )
  if (pedidas.length === 0 || filasLeidas.length === 0) return filasLeidas
  const filasConId = filasLeidas as unknown as Array<Record<string, unknown>>
  const contenido = await origen.leer(
    client,
    filasConId.map((f) => f.id).filter((x): x is string => typeof x === 'string')
  )
  if (!contenido) throw new Error(`export: el contenido de las firmas de ${ruta} no se lee`)
  return filasConId.map((f) => {
    const c = contenido.get(f.id as string) as Record<string, unknown> | undefined
    return c ? { ...f, ...Object.fromEntries(pedidas.map((k) => [k, c[k]])) } : f
  }) as unknown as FilaDe<R>[]
}

/** Los id que llegan de una lectura, sin vacíos ni repetidos. */
function ids(v: unknown[]): string[] {
  return [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0))]
}

/**
 * El nombre del niño tal como lo entrega el export (2c). Purgado, la base guarda `[borrado]` en el
 * nombre y en los apellidos, y se entrega una vez. Si el id no encuentra la fila, «no consta», como
 * el rol a la fecha.
 */
function nombreDeNino(n: { nombre: string; apellidos: string | null } | undefined): string {
  if (!n) return 'no consta'
  if (n.nombre === '[borrado]') return '[borrado]'
  return [n.nombre, n.apellidos].filter((x) => x && x.trim()).join(' ')
}

/**
 * Lo legible que va en lugar de un id en el export del usuario (2c): el nombre del niño, el título
 * y el tipo del documento firmado, y el título y la fecha de la cita. Un id vacío da `null` (la
 * fila no es de ningún niño); uno que no encuentra su fila, «no consta».
 */
async function cargarLegibles(
  service: Client,
  q: { ninoIds: unknown[]; autorizacionIds: unknown[]; citaIds: unknown[] }
) {
  const [n, a, c] = [ids(q.ninoIds), ids(q.autorizacionIds), ids(q.citaIds)]
  const [ninos, autorizaciones, citas] = await Promise.all([
    n.length
      ? service
          .from('ninos')
          .select('id, nombre, apellidos')
          .in('id', n)
          .then((r) => leido('ninos', r))
      : [],
    a.length
      ? service
          .from('autorizaciones')
          .select('id, titulo, tipo')
          .in('id', a)
          .then((r) => leido('autorizaciones', r))
      : [],
    c.length
      ? service
          .from('citas')
          .select('id, titulo, fecha')
          .in('id', c)
          .then((r) => leido('citas', r))
      : [],
  ])
  const porId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]))
  const [mn, ma, mc] = [porId(ninos), porId(autorizaciones), porId(citas)]
  const vacio = (id: unknown) => typeof id !== 'string' || id.length === 0
  return {
    nino: (id: unknown) => (vacio(id) ? null : nombreDeNino(mn.get(id as string))),
    documento: (id: unknown) => {
      if (vacio(id)) return null
      const d = ma.get(id as string)
      return d ? { titulo: d.titulo, tipo: d.tipo } : 'no consta'
    },
    cita: (id: unknown) => {
      if (vacio(id)) return null
      const d = mc.get(id as string)
      return d ? { titulo: d.titulo, fecha: d.fecha } : 'no consta'
    },
  }
}

/**
 * El nombre de los adultos vinculados a un niño (2d): son de su familia, y la familia del propio
 * niño va con nombre. Una cuenta olvidada guarda `[borrado]`; sin fila, «no consta».
 */
async function cargarNombresDeAdultos(service: Client, usuarioIds: unknown[]) {
  const u = ids(usuarioIds)
  const filasU = u.length
    ? leido('usuarios', await service.from('usuarios').select('id, nombre_completo').in('id', u))
    : []
  const porId = new Map(filasU.map((x) => [x.id, x.nombre_completo]))
  return (id: unknown) => {
    if (typeof id !== 'string' || id.length === 0) return null
    if (!porId.has(id)) return 'no consta'
    return porId.get(id)?.trim() || '[borrado]'
  }
}

/** Firma una ruta de un bucket privado con el TTL largo del export (#4). */
async function firmar(
  service: Client,
  bucket: string,
  path: string,
  descripcion: string
): Promise<AdjuntoExport> {
  const { data, error } = await service.storage
    .from(bucket)
    .createSignedUrl(path, EXPORT_URL_TTL_SEGUNDOS)
  // Censo C (2026-11-26): sin firmar, el adjunto salía con `url_firmada: null`, sin decir por qué.
  // Dos casos, y no son el mismo:
  //  · el fichero no está en Storage (la fila lo nombra y el objeto no existe): es una AUSENCIA que llega
  //    como error. El export sale y lo dice en ese adjunto. Lanzar aquí dejaba a la persona sin su copia
  //    entera (art. 15) por una foto que falta (medido en la CI: export.rls e06, «Object not found»).
  //  · cualquier otro error: no se pudo firmar algo que sí está. Lanza: un export incompleto sin decirlo es
  //    peor que reintentar.
  if (error) {
    if (esFicheroNoEncontrado(error)) {
      return {
        descripcion,
        bucket,
        path,
        url_firmada: null,
        caduca_en: null,
        sin_enlace: 'fichero_no_encontrado',
      }
    }
    throw new Error(`export: no se pudo firmar ${bucket}: ${error.message}`)
  }
  return { descripcion, bucket, path, url_firmada: data?.signedUrl ?? null, caduca_en: caducaEn() }
}

/** El «no existe» de Storage: `StorageApiError` con 404 (en `statusCode` o en `status`). */
function esFicheroNoEncontrado(error: {
  message?: string
  statusCode?: string
  status?: number
}): boolean {
  return error.statusCode === '404' || error.status === 404
}

/**
 * Recolecta TODOS los datos personales de un USUARIO que el solicitante puede ver
 * (RLS del `client`). Cubre acceso (art. 15); la sección "aportado por ti" marca
 * el subconjunto de portabilidad (art. 20).
 */
/**
 * Fase 6 (2026-11-13): el export art. 15 de un tutor SIN cuenta (el segundo, antes de aceptar la
 * invitación). No es un usuario y no podía exportarse por ningún camino (medido): si lo pide, solo
 * puede dárselo la Dirección. Por el id de su fila en `familia_tutores`; `export_datos_sujeto` solo se
 * lo da a la Dirección del centro de la familia (42501 a cualquier otro → `null`). Su fila entera y
 * el PDF de su DNI; nada del otro tutor ni del niño, que tienen su propio export.
 */
export async function recolectarTutor(
  client: Client,
  service: Client,
  filaId: string,
  centroId: CentroDelExport
): Promise<Recolectado | null> {
  const d = await datosSujeto(client, 'tutor', filaId, centroId)
  const perfiles = filas(d?.perfiles_familia)
  const perfil = perfiles[0]
  if (!perfil) return null
  const { data: familia, error: errFamilia } = await client
    .from('familias')
    .select('centro_id')
    .eq('id', String(perfil.familia_id))
    .maybeSingle()
  // Censo C: sin el centro, `centroId` null y el export no quedaba registrado (`registrarExport` omite
  // los sujetos sin centro).
  if (errFamilia) throw new Error(`export: la lectura de familias falló: ${errFamilia.message}`)
  // La segunda defensa (la primera es la base): una familia de otro centro no sale.
  if (centroId !== null && familia?.centro_id !== centroId) return null
  const adjuntos: AdjuntoExport[] = []
  if (typeof perfil.dni_documento_path === 'string')
    adjuntos.push(await firmar(service, BUCKET_DNI_TUTORES, perfil.dni_documento_path, 'DNI'))
  return { data: { perfiles_familia: perfiles, adjuntos }, centroId: familia?.centro_id ?? null }
}

export async function recolectarUsuario(
  client: Client,
  service: Client,
  usuarioId: string,
  opts: {
    /** Desde qué centro se pide (`CentroDelExport`); `null`, la persona entera. */
    centroId: CentroDelExport
    /**
     * El enlace al PDF de un mandato (2026-11-22, «sin enlace, como la 10c»): la ruta de la app, que
     * pide sesión y deja la lectura, nunca un enlace firmado. Absoluto, porque el export se descarga.
     */
    enlaceMandato?: (mandatoId: string) => string
  }
): Promise<Recolectado | null> {
  const usuario = filaDe(
    'usuario.ficha',
    await client
      .from('usuarios')
      .select(columnasDe('usuario.ficha'))
      .eq('id', usuarioId)
      .maybeSingle()
  )
  if (!usuario) return null // no accesible para el solicitante

  // Lo que la sesión no alcanza (perfil de familia, cobros, lista de espera, dispositivos…), y el
  // ALCANCE de todo lo demás: los centros y los niños de la persona, del centro pedido o de todos
  // (2026-11-30). Sin él no se lee nada: quien no puede exportar a la persona recibe 42501 → `null`.
  const extra = await datosSujeto(client, 'usuario', usuarioId, opts.centroId)
  if (!extra) return null
  const alcance = alcanceDe(extra)
  anotarBloqueados(extra)
  const { centros, ninos } = alcance

  const [roles, consentimientosDeNinos, consentimientosDeCuenta, vinculos] = await Promise.all([
    rolesDelSujetoParaExport(client, usuarioId, centros),
    client
      .from('consentimientos')
      .select(columnasDe('usuario.consentimientos'))
      .eq('usuario_id', usuarioId)
      .in('nino_id', ninos)
      .then((r) => filasDe('usuario.consentimientos', r)),
    // entre-centros: los consentimientos de cuenta (sin niño) no son de ningún centro: la prueba de que la
    // persona aceptó los términos, que Dirección de cada centro suyo sigue viendo (20270217120000; decisión
    // 2026-12-01-el-consentimiento-de-cuenta-lo-sigue-viendo-direccion.md).
    client
      .from('consentimientos')
      .select(columnasDe('usuario.consentimientos'))
      .eq('usuario_id', usuarioId)
      .is('nino_id', null)
      .then((r) => filasDe('usuario.consentimientos', r)),
    client
      .from('vinculos_familiares')
      .select(columnasDe('usuario.vinculos_familiares'))
      .eq('usuario_id', usuarioId)
      .in('nino_id', ninos)
      .then((r) => filasDe('usuario.vinculos_familiares', r)),
  ])
  const consentimientos = [...consentimientosDeCuenta, ...consentimientosDeNinos]

  // Mensajes: hilos donde el sujeto participa (profe↔familia de sus hijos +
  // admin↔familia suyos). Hilo COMPLETO (#2: el personal no es tercero a proteger).
  const ninoIds = vinculos.filter((v) => v.tipo_vinculo !== 'autorizado').map((v) => v.nino_id)
  const orParts = [`tutor_id.eq.${usuarioId}`]
  if (ninoIds.length > 0) orParts.push(`nino_id.in.(${ninoIds.join(',')})`)
  const convsDeSesion = leido(
    'conversaciones',
    await client
      .from('conversaciones')
      .select('id, centro_id, nino_id, tipo_conversacion')
      .in('centro_id', centros)
      .or(orParts.join(','))
  )
  // La persona entera (sin centro: ella o el superusuario; a la Dirección sin centro la base ya le dio
  // 22023) lee sus hilos con Dirección con el servicio, tras autorizar `export_datos_sujeto` y dentro del
  // alcance, como las ausencias y los mandatos (decisión 2026-12-01-el-export-de-la-persona-entera-lee-
  // sus-hilos-con-direccion-en-el-servidor.md). Desde 20270225120000 el hilo es del centro: con sesión lo
  // ven la Dirección viva (también el superusuario) y la familia MIENTRAS sea tutora en el centro. La
  // familia que ya no tiene un niño vivo allí no lo ve en pantalla, y su export se lo sigue entregando por
  // aquí (art. 15; decisión 2026-12-03-la-familia-sin-nino-vivo-pierde-el-hilo-y-su-export-lo-trae.md). El
  // export de Dirección, con centro, lee con la sesión: sigue a la pantalla, también el hilo que abrió
  // otra persona de Dirección (decisión 2026-12-02-el-export-de-direccion-sigue-a-la-pantalla.md).
  const hilosConDireccion =
    opts.centroId === null
      ? leido(
          'conversaciones',
          await service
            .from('conversaciones')
            .select('id, centro_id, nino_id, tipo_conversacion')
            .eq('tipo_conversacion', 'admin_familia')
            .eq('tutor_id', usuarioId)
            .in('centro_id', centros)
        )
      : []
  const leidosEnServidor = new Set(hilosConDireccion.map((c) => c.id))
  const convs = [...convsDeSesion.filter((c) => !leidosEnServidor.has(c.id)), ...hilosConDireccion]
  const convIdsDeSesion = convs.filter((c) => !leidosEnServidor.has(c.id)).map((c) => c.id)
  const mensajes = [
    ...(convIdsDeSesion.length
      ? filasDe(
          'usuario.mensajes',
          await client
            .from('mensajes')
            .select(columnasDe('usuario.mensajes'))
            .in('conversacion_id', convIdsDeSesion)
        )
      : []),
    ...(leidosEnServidor.size
      ? filasDe(
          'usuario.mensajes',
          await service
            .from('mensajes')
            .select(columnasDe('usuario.mensajes'))
            .in('conversacion_id', [...leidosEnServidor])
        )
      : []),
  ]

  const [ausencias, citasInvitado, recordatorios, firmas, firmasDocumentos, firmasFicha] =
    await Promise.all([
      // Las ausencias que la persona reportó se leen con el servicio, como los mandatos: ya autorizó
      // `export_datos_sujeto` y el alcance (`ninos`) es suyo. Con la sesión, `ausencia_select` solo
      // deja verlas con `puede_ver_agenda` sobre un vínculo vivo, y su propio export perdía las que
      // reportó de un niño con el que ya no lo tiene (decisión 2026-12-01-el-export-propio-entrega-
      // las-ausencias-que-reporto.md). El filtro es «la reportó ella», no «es de un niño suyo»; la
      // policy no cambia: ninguna pantalla ve nada nuevo.
      service
        .from('ausencias')
        .select(columnasDe('usuario.ausencias_reportadas'))
        .eq('reportada_por', usuarioId)
        .in('nino_id', ninos)
        .then((r) => filasDe('usuario.ausencias_reportadas', r)),
      client
        .from('cita_invitados')
        .select(columnasDe('usuario.invitaciones_a_citas'))
        .eq('usuario_id', usuarioId)
        .in('centro_id', centros)
        .then((r) => filasDe('usuario.invitaciones_a_citas', r)),
      client
        .from('recordatorios')
        .select(columnasDe('usuario.recordatorios_recibidos'))
        .eq('usuario_destinatario_id', usuarioId)
        .in('centro_id', centros)
        .then((r) => filasDe('usuario.recordatorios_recibidos', r)),
      client
        .from('firmas_autorizacion')
        .select(deLaTabla('usuario.firmas_realizadas', COLUMNAS_CONTENIDO_FIRMA, ['id']))
        .eq('firmante_id', usuarioId)
        .in('nino_id', ninos)
        .then((r) =>
          conContenido(client, 'usuario.firmas_realizadas', filasDe('usuario.firmas_realizadas', r))
        ),
      client
        .from('firmas_documentos_centro')
        .select(
          deLaTabla('usuario.firmas_documentos_realizadas', COLUMNAS_CONTENIDO_FIRMA_DOCUMENTO, [
            'id',
          ])
        )
        .eq('firmante_id', usuarioId)
        .in('centro_id', centros)
        .then((r) =>
          conContenido(
            client,
            'usuario.firmas_documentos_realizadas',
            filasDe('usuario.firmas_documentos_realizadas', r),
            FIRMAS_DOCUMENTOS
          )
        ),
      client
        .from('firmas_ficha')
        .select(
          deLaTabla('usuario.firmas_ficha_realizadas', COLUMNAS_CONTENIDO_FIRMA_FICHA, ['id'])
        )
        .eq('firmante_id', usuarioId)
        .in('nino_id', ninos)
        .then((r) =>
          conContenido(
            client,
            'usuario.firmas_ficha_realizadas',
            filasDe('usuario.firmas_ficha_realizadas', r),
            FIRMAS_FICHA
          )
        ),
    ])

  const centroId = roles.map((r) => r.centro_id)[0] ?? null

  // Lo que la persona reconoce en lugar de los id (2c): el nombre del niño, el documento que firmó
  // y la cita a la que respondió. Con el cliente de servicio: los id salen de filas que la sesión
  // ya ha leído, y un vínculo retirado no puede dejar a la persona sin saber de qué niño era.
  const legibles = await cargarLegibles(service, {
    ninoIds: [
      ...consentimientos.map((c) => c.nino_id),
      ...vinculos.map((v) => v.nino_id),
      ...ausencias.map((a) => a.nino_id),
      ...firmas.map((f) => f.nino_id),
      ...firmasDocumentos.map((f) => f.nino_id),
      ...firmasFicha.map((f) => f.nino_id),
      ...convs.map((c) => c.nino_id),
    ],
    autorizacionIds: firmas.map((f) => f.autorizacion_id),
    citaIds: citasInvitado.map((c) => c.cita_id),
  })
  const nino = { nino: legibles.nino }

  // El rol a la fecha de quien escribió cada mensaje y de quien creó cada recordatorio (R4).
  const hilo = new Map(convs.map((c) => [c.id, c]))
  const historia = await cargarHistoria(service, {
    usuarioIds: [
      ...personasDe('usuario.mensajes', mensajes),
      ...personasDe('usuario.recordatorios_recibidos', recordatorios),
    ],
    centroIds: [...convs.map((c) => c.centro_id), ...recordatorios.map((r) => r.centro_id)],
    ninoIds: convs.flatMap((c) => (c.nino_id ? [c.nino_id] : [])),
  })
  // Los mensajes, agrupados por conversación (2c): con quién es, por su rol, y de qué niño.
  const conversaciones = convs
    .map((c) => ({
      con: c.tipo_conversacion === 'admin_familia' ? 'Dirección' : 'el profesorado del aula',
      nino: legibles.nino(c.nino_id),
      mensajes: entregadas(
        'usuario.mensajes',
        mensajes
          .filter((m) => m.conversacion_id === c.id)
          .sort((a, b) => a.created_at.localeCompare(b.created_at)),
        historia,
        usuarioId,
        delHilo
      ),
    }))
    .filter((c) => c.mensajes.length > 0)
  function delHilo(f: Fila) {
    const c = hilo.get(f.conversacion_id as string)
    return { centroId: c?.centro_id ?? null, ninoId: c?.nino_id ?? null }
  }
  // Un recordatorio con persona destinataria no lleva niño (CHECK `recordatorios_destino_coherencia`).
  const delRecordatorio = (f: Fila) => ({
    centroId: (f.centro_id as string | null) ?? null,
    ninoId: null,
  })
  const sinRol = () => ({ centroId: null, ninoId: null })

  // DNI y mandato firmado: enlace firmado, como las fotos (#4). Y su foto de perfil (2c, decisión
  // del responsable del 2026-11-01: la ruta sola no le sirve a la familia).
  const adjuntos: AdjuntoExport[] = []
  if (typeof usuario.foto_url === 'string' && usuario.foto_url) {
    adjuntos.push(await firmar(service, BUCKET_USUARIOS_FOTOS, usuario.foto_url, 'Foto de perfil'))
  }
  // Las fotos del DNI de las personas que autorizó a recoger, en sus propias firmas (2d): el
  // documento, no solo su ruta. Solo del bucket de recogida: la ruta viene de un JSON.
  for (const f of firmas) {
    const datos = f.datos as { adjuntos?: Array<{ bucket?: unknown; path?: unknown }> } | null
    for (const a of datos?.adjuntos ?? []) {
      if (a.bucket === BUCKET_RECOGIDA_ADJUNTOS && typeof a.path === 'string' && a.path) {
        adjuntos.push(
          await firmar(
            service,
            BUCKET_RECOGIDA_ADJUNTOS,
            a.path,
            'DNI de persona autorizada a recoger'
          )
        )
      }
    }
  }
  for (const p of filas(extra?.perfiles_familia)) {
    if (typeof p.dni_documento_path === 'string' && p.dni_documento_path) {
      adjuntos.push(await firmar(service, BUCKET_DNI_TUTORES, p.dni_documento_path, 'DNI'))
    }
  }
  // El PDF del mandato no se firma: se enlaza a su ruta, que pide sesión, deja la lectura
  // (`lecturas_mandato_sepa`, origen `export`) y entrega los bytes. Lleva el IBAN completo.
  const rutasMandato = filas(extra?.mandatos_sepa)
    .map((m) => m.documento_path)
    .filter((p): p is string => typeof p === 'string' && p.length > 0)
  if (rutasMandato.length > 0) {
    // El id de los mandatos que ya trae su export, por su ruta exacta, de su alcance.
    const { data: ids, error: errIds } = await service
      .from('mandatos_sepa')
      .select('id, documento_path')
      .in('centro_id', centros)
      .in('documento_path', rutasMandato)
    if (errIds) throw new Error(`recolectarUsuario: mandatos (${errIds.code ?? 'sin_codigo'})`)
    const enlace = opts.enlaceMandato ?? ((id: string) => `/es/mandato-sepa/${id}?origen=export`)
    for (const m of ids ?? []) {
      if (!m.documento_path) continue
      adjuntos.push({
        descripcion: 'Mandato SEPA firmado (el PDF lleva el IBAN completo)',
        bucket: BUCKET_MANDATO_SEPA,
        path: m.documento_path,
        url_firmada: enlace(m.id),
        caduca_en: null,
      })
    }
  }

  return {
    centroId,
    data: {
      ficha: entregar('usuario.ficha', usuario as unknown as Fila),
      roles: entregadas('usuario.roles', roles, historia, usuarioId, sinRol),
      consentimientos: entregadas(
        'usuario.consentimientos',
        consentimientos,
        historia,
        usuarioId,
        sinRol,
        nino
      ),
      vinculos_familiares: entregadas(
        'usuario.vinculos_familiares',
        vinculos,
        historia,
        usuarioId,
        sinRol,
        nino
      ),
      conversaciones,
      ausencias_reportadas: entregadas(
        'usuario.ausencias_reportadas',
        ausencias,
        historia,
        usuarioId,
        sinRol,
        nino
      ),
      invitaciones_a_citas: entregadas(
        'usuario.invitaciones_a_citas',
        citasInvitado,
        historia,
        usuarioId,
        sinRol,
        { cita: legibles.cita }
      ),
      recordatorios_recibidos: entregadas(
        'usuario.recordatorios_recibidos',
        recordatorios,
        historia,
        usuarioId,
        delRecordatorio
      ),
      firmas_realizadas: entregadas(
        'usuario.firmas_realizadas',
        firmas,
        historia,
        usuarioId,
        sinRol,
        { nino: legibles.nino, documento: legibles.documento }
      ),
      firmas_documentos_realizadas: entregadas(
        'usuario.firmas_documentos_realizadas',
        firmasDocumentos,
        historia,
        usuarioId,
        sinRol,
        { nino: legibles.nino }
      ),
      firmas_ficha_realizadas: entregadas(
        'usuario.firmas_ficha_realizadas',
        firmasFicha,
        historia,
        usuarioId,
        sinRol,
        { nino: legibles.nino }
      ),
      ...extra,
      adjuntos,
      _aportado_por_ti: [
        'ficha (idioma)',
        'consentimientos',
        'mensajes que escribiste (en conversaciones)',
        'ausencias_reportadas',
        'respuestas a invitaciones_a_citas',
        'firmas_realizadas',
        'firmas_documentos_realizadas',
        'preferencias',
        'perfiles_familia',
        'mandatos_sepa',
      ],
    },
  }
}

/**
 * Recolecta TODOS los datos personales de un NIÑO que el solicitante puede ver
 * (RLS del `client`). Info médica descifrada vía RPC gateado por permiso (#3);
 * fotos exclusivas con enlace firmado, compartidas solo metadata (#2).
 */
export async function recolectarNino(
  client: Client,
  service: Client,
  ninoId: string,
  opciones: OpcionesRecolectar
): Promise<Recolectado | null> {
  // El autorizado no exporta al niño (decisión del responsable del 2026-11-11): la exportación del
  // art. 15 es de la Dirección, de la profe del niño (por sesión, sin lo de gestión) y del tutor
  // legal. Lo decide la base (`puede_exportar_nino`), no esta función.
  const puede = await client.rpc('puede_exportar_nino', { p_nino_id: ninoId })
  if (puede.error) throw new Error(`export: puede_exportar_nino falló: ${puede.error.message}`)
  if (puede.data !== true) return null

  const identidad = filaDe(
    'nino.ficha',
    await client
      .from('ninos')
      .select(deLaTabla('nino.ficha', [...COLUMNAS_GESTION_NINO, ...COLUMNAS_TARJETA_NINO]))
      .eq('id', ninoId)
      .maybeSingle()
  )
  if (!identidad) return null // no accesible para el solicitante
  // La segunda defensa (la primera es la base): el niño de otro centro no sale por la puerta de este.
  if (opciones.centroId !== null && identidad.centro_id !== opciones.centroId) return null
  // Lo de gestión (`ficha_gestion_ninos`): a la Dirección y al tutor legal; a la profe, no viene.
  const gestion = await leerFichaGestionDe(client, ninoId)
  if (gestion === null) throw new Error('export: ficha_gestion_ninos no se lee')
  // Fase 7: la tarjeta sanitaria (`sip_de_ninos`): el número a la Dirección, al tutor legal y a la
  // profe; la ruta de la imagen, solo a los dos primeros (a la profe le llega NULL).
  const tarjeta = await leerTarjetaSanitariaDe(client, ninoId)
  if (tarjeta === null) throw new Error('export: sip_de_ninos no se lee')
  const nino = {
    ...identidad,
    ...(gestion ? Object.fromEntries(COLUMNAS_GESTION_NINO.map((c) => [c, gestion[c]])) : {}),
    ...(tarjeta ? { sip: tarjeta.sip, sip_documento_path: tarjeta.sip_documento_path } : {}),
  } as typeof identidad & { sip?: string | null; sip_documento_path?: string | null }

  // Info médica: descifrado gateado por puede_ver_info_medica (#3).
  const med = await client.rpc('get_info_medica_emergencia', {
    p_nino_id: ninoId,
    p_origen: 'export',
  })
  const infoMedica = infoMedicaDelExport(med, nino.deleted_reason === 'purga_rgpd')

  const [
    pedagogicos,
    vinculos,
    agendas,
    asistencias,
    ausencias,
    informes,
    autorizaciones,
    firmas,
    firmasDocumentos,
    administraciones,
    firmasFicha,
    refirmasFicha,
  ] = await Promise.all([
    client
      .from('datos_pedagogicos_nino')
      .select(columnasDe('nino.datos_pedagogicos'))
      .eq('nino_id', ninoId)
      .then((r) => filasDe('nino.datos_pedagogicos', r)),
    client
      .from('vinculos_familiares')
      .select(columnasDe('nino.vinculos_familiares'))
      .eq('nino_id', ninoId)
      .then((r) => filasDe('nino.vinculos_familiares', r)),
    client
      .from('agendas_diarias')
      .select(
        `${columnasDe('nino.agendas_diarias')}, ` +
          `comidas(${columnasDe('nino.agendas_diarias.comidas')}), ` +
          `biberones(${columnasDe('nino.agendas_diarias.biberones')}), ` +
          `suenos(${columnasDe('nino.agendas_diarias.suenos')}), ` +
          `deposiciones(${columnasDe('nino.agendas_diarias.deposiciones')})`
      )
      .eq('nino_id', ninoId)
      .then((r) => filasDe('nino.agendas_diarias', r)),
    client
      .from('asistencias')
      .select(columnasDe('nino.asistencias'))
      .eq('nino_id', ninoId)
      .then((r) => filasDe('nino.asistencias', r)),
    client
      .from('ausencias')
      .select(columnasDe('nino.ausencias'))
      .eq('nino_id', ninoId)
      .then((r) => filasDe('nino.ausencias', r)),
    client
      .from('informes_evolucion')
      .select(columnasDe('nino.informes_evolucion'))
      .eq('nino_id', ninoId)
      .then((r) => filasDe('nino.informes_evolucion', r)),
    client
      .from('autorizaciones')
      .select(columnasDe('nino.autorizaciones'))
      .eq('nino_id', ninoId)
      .then((r) => filasDe('nino.autorizaciones', r)),
    client
      .from('firmas_autorizacion')
      .select(deLaTabla('nino.firmas', COLUMNAS_CONTENIDO_FIRMA, ['id']))
      .eq('nino_id', ninoId)
      .then((r) => conContenido(client, 'nino.firmas', filasDe('nino.firmas', r))),
    client
      .from('firmas_documentos_centro')
      .select(deLaTabla('nino.firmas_documentos', COLUMNAS_CONTENIDO_FIRMA_DOCUMENTO, ['id']))
      .eq('nino_id', ninoId)
      .then((r) =>
        conContenido(
          client,
          'nino.firmas_documentos',
          filasDe('nino.firmas_documentos', r),
          FIRMAS_DOCUMENTOS
        )
      ),
    client
      .from('administraciones_medicacion')
      .select(columnasDe('nino.administraciones_medicacion'))
      .eq('nino_id', ninoId)
      .then((r) => filasDe('nino.administraciones_medicacion', r)),
    // Fase 10b: la ficha firmada. Los metadatos y el sello; la foto de lo firmado no sale
    // (decisión del 2026-11-18), y `render-html` dice que la copia firmada existe y de qué fecha es (el «cómo», la 10c).
    client
      .from('firmas_ficha')
      .select(deLaTabla('nino.firmas_ficha', COLUMNAS_CONTENIDO_FIRMA_FICHA, ['id']))
      .eq('nino_id', ninoId)
      .then((r) =>
        conContenido(client, 'nino.firmas_ficha', filasDe('nino.firmas_ficha', r), FIRMAS_FICHA)
      ),
    client
      .from('refirmas_ficha')
      .select(columnasDe('nino.refirmas_ficha'))
      .eq('nino_id', ninoId)
      .then((r) => filasDe('nino.refirmas_ficha', r)),
  ])

  // Foto de perfil (enlace firmado, #4) y libro de familia (2d, decisión del responsable del
  // 2026-11-01: «que el export entregue unos documentos y otros no es un agujero»).
  const adjuntos: AdjuntoExport[] = []
  if (nino.foto_url) {
    adjuntos.push(await firmar(service, BUCKET_NINOS_FOTOS, nino.foto_url, 'Foto de perfil'))
  }
  if (nino.libro_familia_path) {
    adjuntos.push(
      await firmar(service, BUCKET_LIBRO_FAMILIA, nino.libro_familia_path, 'Libro de familia')
    )
  }
  if (nino.sip_documento_path) {
    adjuntos.push(
      await firmar(service, BUCKET_SIP_NINOS, nino.sip_documento_path, 'Tarjeta sanitaria')
    )
  }

  // Fotos del blog: exclusivas → binario (enlace firmado); compartidas → metadata (#2).
  const fotosCompartidas: Array<Record<string, unknown>> = []
  const etis = leido(
    'media_etiquetas',
    await client.from('media_etiquetas').select('media_id').eq('nino_id', ninoId)
  )
  const mediaIds = [...new Set(etis.map((e) => e.media_id))]
  if (mediaIds.length > 0) {
    const [todas, media] = await Promise.all([
      client
        .from('media_etiquetas')
        .select('media_id, nino_id')
        .in('media_id', mediaIds)
        .then((r) => leido('media_etiquetas', r)),
      client
        .from('media')
        .select('id, bucket, path, publicacion_id, created_at')
        .in('id', mediaIds)
        .then((r) => leido('media', r)),
    ])
    const pubIds = [...new Set(media.map((m) => m.publicacion_id))]
    const pubs = pubIds.length
      ? leido(
          'publicaciones',
          await client.from('publicaciones').select('id, texto, created_at').in('id', pubIds)
        )
      : []
    const pubDe = (id: string) => pubs.find((p) => p.id === id)

    for (const m of media) {
      const tags = todas.filter((t) => t.media_id === m.id)
      const exclusiva = tags.every((t) => t.nino_id === ninoId)
      const pub = pubDe(m.publicacion_id)
      if (exclusiva) {
        adjuntos.push(await firmar(service, m.bucket, m.path, `Foto del blog (${m.created_at})`))
      } else {
        fotosCompartidas.push({
          publicacion_texto: pub?.texto ?? null,
          fecha: pub?.created_at ?? m.created_at,
          aparece_junto_a_otros: tags.length - 1,
          _nota: 'Binario no incluido: la foto muestra a otros menores (PII de terceros).',
        })
      }
    }
  }

  // Lo que la sesión no alcanza (lista de espera, matrículas, consentimientos, cobros…).
  const extra = await datosSujeto(client, 'nino', ninoId, opciones.centroId)
  if (extra) anotarBloqueados(extra)

  if (extra && opciones.incluirMotivoBaja) {
    const motivos = await client.rpc('get_motivos_baja_matriculas', { p_nino_ids: [ninoId] })
    if (motivos.error && motivos.error.code !== '42501') {
      throw new Error(`get_motivos_baja_matriculas falló: ${motivos.error.message}`)
    }
    const porMatricula = new Map(
      (motivos.data ?? []).map((m) => [m.matricula_id, m.motivo_baja] as const)
    )
    extra.matriculas = filas(extra.matriculas).map((m) =>
      porMatricula.has(m.id as string) ? { ...m, motivo_baja: porMatricula.get(m.id as string) } : m
    )
  }

  // El rol a la fecha de quien dio y confirmó la medicación, avisó de la ausencia o escribió el
  // informe (R4), en el centro y el aula de este niño.
  const historia = await cargarHistoria(service, {
    usuarioIds: [
      ...personasDe('nino.administraciones_medicacion', administraciones),
      ...personasDe('nino.ausencias', ausencias),
      ...personasDe('nino.informes_evolucion', informes),
    ],
    centroIds: [nino.centro_id],
    ninoIds: [ninoId],
  })
  const delNino = () => ({ centroId: nino.centro_id, ninoId })

  // Quién está vinculado al niño, con su nombre (2d): es de su familia.
  const adulto = await cargarNombresDeAdultos(
    service,
    vinculos.map((v) => v.usuario_id)
  )

  return {
    centroId: nino.centro_id as string,
    data: {
      ficha: entregar('nino.ficha', nino as unknown as Fila),
      info_medica_emergencia: infoMedica,
      datos_pedagogicos: entregadas('nino.datos_pedagogicos', pedagogicos, historia, null, delNino),
      vinculos_familiares: entregadas(
        'nino.vinculos_familiares',
        vinculos,
        historia,
        null,
        delNino,
        { adulto }
      ),
      agendas_diarias: entregadas('nino.agendas_diarias', agendas, historia, null, delNino).map(
        (a) => ({
          ...a,
          comidas: filas(a.comidas).map((x) => entregar('nino.agendas_diarias.comidas', x)),
          biberones: filas(a.biberones).map((x) => entregar('nino.agendas_diarias.biberones', x)),
          suenos: filas(a.suenos).map((x) => entregar('nino.agendas_diarias.suenos', x)),
          deposiciones: filas(a.deposiciones).map((x) =>
            entregar('nino.agendas_diarias.deposiciones', x)
          ),
        })
      ),
      asistencias: entregadas('nino.asistencias', asistencias, historia, null, delNino),
      ausencias: entregadas('nino.ausencias', ausencias, historia, null, delNino),
      informes_evolucion: entregadas('nino.informes_evolucion', informes, historia, null, delNino),
      autorizaciones: entregadas('nino.autorizaciones', autorizaciones, historia, null, delNino),
      firmas: entregadas('nino.firmas', firmas, historia, null, delNino),
      firmas_documentos: entregadas(
        'nino.firmas_documentos',
        firmasDocumentos,
        historia,
        null,
        delNino
      ),
      administraciones_medicacion: entregadas(
        'nino.administraciones_medicacion',
        administraciones,
        historia,
        null,
        delNino
      ),
      firmas_ficha: entregadas('nino.firmas_ficha', firmasFicha, historia, null, delNino),
      refirmas_ficha: entregadas('nino.refirmas_ficha', refirmasFicha, historia, null, delNino),
      adjuntos,
      fotos_compartidas: fotosCompartidas,
      ...(extra ?? { datos_ampliados: { _nota: NOTA_SIN_DATOS_AMPLIADOS } }),
    },
  }
}

/**
 * La ficha médica bloqueada al terminar el curso de la baja (20261204120000) no sale en el export:
 * lo bloqueado solo se entrega a un juez, a la Administración o para una reclamación (art. 32
 * LOPDGDD). Pero no se omite en silencio: el art. 15 da derecho a saber qué datos se tratan, así
 * que se dice que existe, que está bloqueada, desde cuándo, por qué y cómo pedirla. Exportada para
 * su test.
 *
 * Con el niño purgado (20261210120000) la ficha se vació con la purga y queda bloqueada desde ese
 * día: no hay nada que pedir, y decir que «se conserva» sería falso.
 */
/**
 * Lo que entrega el export de la ficha médica según la respuesta de `get_info_medica_emergencia`:
 *  · bloqueada (55000): que existe y está bloqueada, desde cuándo;
 *  · «No autorizado» (42501, su código desde `20270226120000`): la nota de que existe y no es accesible;
 *  · cualquier otro fallo: «no se pudo leer», y el export no sale (lanza): el art. 15 no se entrega a medias
 *    diciendo que no puedes verla;
 *  · sin error: la ficha, o la nota de que no hay.
 */
export function infoMedicaDelExport(
  med: {
    data: unknown[] | null
    error: { code?: string; message?: string; details?: string } | null
  },
  purgado: boolean
): unknown {
  const bloqueadaDesde = fichaMedicaBloqueadaDesde(med.error)
  if (bloqueadaDesde) return fichaMedicaBloqueadaEnExport(bloqueadaDesde, purgado)
  if (med.error?.code === '42501')
    return { _nota: 'Existe información médica; no accesible con tu rol/permiso actual.' }
  if (med.error) throw new Error('export: la ficha médica no se lee')
  return (med.data ?? [])[0] ?? { _nota: 'Sin información médica registrada.' }
}

export function fichaMedicaBloqueadaEnExport(
  desde: string,
  purgado = false
): Record<string, string> {
  const [a, m, d] = desde.split('-')
  if (purgado) {
    return {
      _nota:
        `La información médica del niño se borró el ${d}/${m}/${a}, con la purga de sus datos. ` +
        'No queda nada que entregar.',
      bloqueada_desde: desde,
    }
  }
  return {
    _nota:
      `Existe información médica del niño y está BLOQUEADA desde el ${d}/${m}/${a}, porque terminó ` +
      'el curso en que causó baja. Se conserva sin uso hasta que se borre su expediente, por si ' +
      'hiciera falta ante una reclamación, y durante el bloqueo no se entrega en esta exportación: ' +
      'solo puede facilitarse a jueces y tribunales, al Ministerio Fiscal o a las administraciones ' +
      'competentes, en particular a la autoridad de protección de datos (art. 32 LOPDGDD). Si la ' +
      'necesitas para una reclamación, pídela por escrito a la dirección del centro.',
    bloqueada_desde: desde,
  }
}

/**
 * Lo que se conserva por obligación legal y está bloqueado tras la purga (20261205120000), con la
 * etiqueta de cada código de `privado.datos_bloqueados`. Un test comprueba que cubre los de la
 * migración; uno que faltara saldría con su código, nunca callado. Lo fiscal (recibos, mandatos,
 * parte de servicios, conceptos, becas) no se bloquea: sale en el export como siempre.
 */
export const DATOS_BLOQUEADOS: Record<string, string> = {
  firmas: 'firmas de autorizaciones',
  autorizaciones: 'autorizaciones',
  consentimientos: 'consentimientos',
  acuses_alta: 'acuses del alta',
  firmas_documentos: 'firmas de los documentos del centro (presupuesto, normas…)',
  firmas_ficha: 'firmas de la ficha del alta',
  medicacion_administrada: 'medicación administrada',
  lecturas_ficha_medica: 'registro de consultas de la ficha médica',
  etiqueta_familia: 'nombre de la familia',
  titular_mandato: 'datos del titular de la domiciliación bancaria y el documento firmado',
}

/**
 * Por qué la titular vio lo bloqueado (`accesos_datos_bloqueados.motivo_tipo`). El sujeto sabe el
 * tipo y la fecha, no el texto del motivo ni quién (decidido por el responsable, 2026-10-29).
 */
export const MOTIVOS_ACCESO: Record<string, string> = {
  agencia_tributaria: 'un requerimiento de la Agencia Tributaria',
  juzgado: 'un requerimiento judicial',
  reclamacion: 'una reclamación',
  proteccion_datos: 'un requerimiento de la autoridad de protección de datos',
  otro: 'otro motivo',
}

function fechaEs(desde: string): string {
  const [a, m, d] = desde.split('-')
  return `${d}/${m}/${a}`
}

/**
 * Lo bloqueado no sale en el export: solo se entrega a un juez, a la Administración o para una
 * reclamación (art. 32 LOPDGDD). Pero no se calla: el art. 15 da derecho a saber qué datos se
 * tratan, así que se dice qué hay, cuánto, desde cuándo, por qué y cómo pedirlo, y cuántas veces
 * lo ha consultado el centro, por qué tipo de motivo y cuándo. NULL si no hay nada que decir.
 * Exportada para su test.
 */
export function datosBloqueadosEnExport(
  v: unknown,
  consultas?: unknown
): Record<string, string> | null {
  const items = filas(v).filter((x) => typeof x.codigo === 'string' && typeof x.n === 'number')
  const vistas = filas(consultas).filter(
    (x) => typeof x.motivo_tipo === 'string' && typeof x.fecha === 'string'
  )
  if (items.length === 0 && vistas.length === 0) return null
  const lista = items
    .map((x) => {
      const etiqueta = DATOS_BLOQUEADOS[x.codigo as string] ?? (x.codigo as string)
      const desde = typeof x.desde === 'string' ? `, desde el ${fechaEs(x.desde)}` : ''
      return `${etiqueta} (${x.n}${desde})`
    })
    .join('; ')
  const fechas = items
    .map((x) => x.desde)
    .filter((d): d is string => typeof d === 'string')
    .sort()
  const consultado = vistas.length
    ? ` El centro los ha consultado ${vistas.length} ${vistas.length === 1 ? 'vez' : 'veces'}: ` +
      vistas
        .map(
          (x) =>
            `por ${MOTIVOS_ACCESO[x.motivo_tipo as string] ?? (x.motivo_tipo as string)}, ` +
            `el ${fechaEs(x.fecha as string)}`
        )
        .join('; ') +
      '.'
    : ''
  return {
    _nota:
      (lista ? `Hay datos que el centro conserva BLOQUEADOS: ${lista}. ` : '') +
      'Se borró el resto de datos, y la ley obliga a guardar estos durante un plazo (por ejemplo, ' +
      'las firmas de las autorizaciones). Mientras dura el bloqueo no se usan ni se entregan en ' +
      'esta exportación: solo pueden facilitarse a jueces y tribunales, al Ministerio Fiscal o a ' +
      'las administraciones competentes, en particular a la autoridad de protección de datos ' +
      '(art. 32 LOPDGDD). Si los necesitas para una reclamación, pídelos por escrito a la ' +
      'dirección del centro.' +
      consultado,
    ...(fechas[0] ? { bloqueados_desde: fechas[0] } : {}),
  }
}

/**
 * Cambia la lista de `export_datos_sujeto` (y sus consultas) por su nota, o la quita si no hay
 * nada que decir.
 */
/**
 * El alcance que da `export_datos_sujeto` (`20270216120000`): los centros y los niños de la persona
 * de los que sale su export (del centro pedido, o de todos sin centro). Se saca de `extra`: no es un
 * dato de la persona y no se entrega. Si no viene, el export para: sin alcance no se sabe qué leer, y
 * leer sin él sería cruzar centros.
 */
function alcanceDe(extra: Fila): { centros: string[]; ninos: string[] } {
  const a = extra._alcance as { centros?: unknown; ninos?: unknown } | undefined
  delete extra._alcance
  const lista = (v: unknown): string[] | null =>
    Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null
  const centros = lista(a?.centros)
  const ninos = lista(a?.ninos)
  if (!centros || !ninos) throw new Error('export_datos_sujeto no dio el alcance de la persona')
  return { centros, ninos }
}

function anotarBloqueados(extra: Fila): void {
  const nota = datosBloqueadosEnExport(extra.datos_bloqueados, extra.consultas_datos_bloqueados)
  delete extra.consultas_datos_bloqueados
  if (nota) extra.datos_bloqueados = nota
  else delete extra.datos_bloqueados
}
