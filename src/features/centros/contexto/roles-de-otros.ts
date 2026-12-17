import type { SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/types/db'
import { columnasDe, type FilaDe } from '@/features/export/lib/columnas-recolectar'

import { rolDeLaApp, type Rol } from './resolver'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

/**
 * Las lecturas de `roles_usuario` que NO son «el centro del usuario actual»: miran a OTRO usuario
 * o a un centro explícito (multicentro · Fase 1, PR6). Antes vivían sueltas en 14 ficheros con una
 * lista de excepciones en el guard; ahora cada motivo es una función con nombre, y el guard
 * prohíbe cualquier `.from('roles_usuario')` fuera de `features/centros/contexto/`.
 *
 * Ninguna elige un centro. Cada una lee con el cliente que le pasa quien llama (de sesión, con la
 * RLS delante, o service role donde la lectura ya se hacía así), y conserva lo que hacía antes
 * con un fallo de lectura: lo dice su comentario.
 */

type Client = SupabaseClient<Database>

/**
 * ¿La cuenta tiene algún rol vivo, en cualquier centro? Es la señal de cuenta OPERATIVA para
 * clasificar una cuenta ajena (una invitación a medias no cuenta). Global a propósito: la persona
 * existe aunque su rol esté en otro centro. `null` = la lectura falló; quien llama decide si eso
 * es «no» o un error que contar.
 */
export async function tieneRolesVivos(client: Client, usuarioId: string): Promise<boolean | null> {
  // entre-centros: ¿opera en algún centro? Global a propósito (lo dice el comentario de arriba).
  const { data, error } = await client
    .from('roles_usuario')
    .select('usuario_id')
    .eq('usuario_id', usuarioId)
    .is('deleted_at', null)
    .limit(1)
  if (error) return null
  return (data?.length ?? 0) > 0
}

/**
 * ¿La cuenta tiene algún rol que NO venga de esta invitación, en cualquier centro, vivo o retirado? El único
 * que puede venir de ella es el de su centro, con su rol, vivo y posterior a ella (el alta que falló después
 * de darlo, o un terminar a medio camino). Una baja real deja su fila retirada, así que cuenta. Es una pata
 * del cinturón de borrar una cuenta a medias (`cuentaYaUsada`). `null` = la lectura falló.
 */
export async function tieneRolAjenoAInvitacion(
  client: Client,
  usuarioId: string,
  invitacion: { centroId: string; rol: string; creadaEn: string }
): Promise<boolean | null> {
  // entre-centros: sus roles en cualquier centro, vivos o retirados, para ver si alguno no es de esta invitación.
  const { data, error } = await client
    .from('roles_usuario')
    .select('centro_id, rol, deleted_at, created_at')
    .eq('usuario_id', usuarioId)
  if (error || !data) return null
  const desde = new Date(invitacion.creadaEn).getTime()
  return data.some(
    (r) =>
      !(
        r.centro_id === invitacion.centroId &&
        r.rol === invitacion.rol &&
        r.deleted_at === null &&
        new Date(r.created_at).getTime() >= desde
      )
  )
}

/** Cuántos roles vivos hay en un centro explícito (el resumen del inicio de Dirección). */
export async function contarRolesDelCentro(client: Client, centroId: string): Promise<number> {
  const { count, error } = await client
    .from('roles_usuario')
    .select('usuario_id', { count: 'exact', head: true })
    .eq('centro_id', centroId)
    .is('deleted_at', null)
  if (error) throw new LecturaFallida('contarRolesDelCentro', error)
  return count ?? 0
}

/**
 * Los roles del sujeto de un export (art. 15), vivos y borrados, de los centros de su alcance (el
 * pedido, o todos los suyos en el export entero). Con el cliente de quien exporta: la RLS decide qué
 * filas ve. Pide las columnas que decide la red del export
 * (`columnas-recolectar.ts`, `usuario.roles`), y un fallo de lectura rompe el export: con las
 * columnas una a una, una que ya no está en la base da error, y una lista vacía lo callaría.
 */
export async function rolesDelSujetoParaExport(
  client: Client,
  usuarioId: string,
  centros: string[]
): Promise<FilaDe<'usuario.roles'>[]> {
  const { data, error } = await client
    .from('roles_usuario')
    .select(columnasDe('usuario.roles'))
    .eq('usuario_id', usuarioId)
    .in('centro_id', centros)
  if (error) throw new Error(`export: la lectura de usuario.roles falló: ${error.message}`)
  // doble-cast: el select es dinámico (`columnasDe`, el catálogo del export), así que el tipo no puede
  // salir de la consulta (postgrest-js lo da como `GenericStringError`); `FilaDe` sale del mismo catálogo.
  return (data ?? []) as unknown as FilaDe<'usuario.roles'>[]
}

/**
 * La historia de los roles de unas personas en unos centros, vivos y retirados, para dar en el
 * export art. 15 el rol que tenía cada una el día que hizo algo (`roles-a-la-fecha.ts`). Con el
 * cliente de servicio: la sesión de una familia no lee los roles del personal, y el export solo
 * entrega el rol, nunca la fila. Un fallo de lectura rompe el export: un rol mal dado sería falso.
 */
export async function historialDeRolesParaExport(
  service: Client,
  centroIds: string[],
  usuarioIds: string[]
) {
  if (centroIds.length === 0 || usuarioIds.length === 0) return []
  const { data, error } = await service
    .from('roles_usuario')
    .select('usuario_id, centro_id, rol, created_at, deleted_at')
    .in('centro_id', centroIds)
    .in('usuario_id', usuarioIds)
  if (error) throw new Error(`export: la lectura de los roles a la fecha falló: ${error.message}`)
  return data ?? []
}

/**
 * Los roles vivos de los autores de una conversación en su centro (para la etiqueta de cada
 * mensaje), como roles de la app: la directora sale como `admin`, Dirección en pantalla. Del
 * centro de la conversación: quien es profe aquí y tutora en otro centro sale como profe.
 */
export async function rolesDeAutores(
  client: Client,
  autorIds: string[],
  centroId: string
): Promise<Array<{ usuario_id: string; rol: Rol }>> {
  if (autorIds.length === 0) return []
  const { data, error } = await client
    .from('roles_usuario')
    .select('usuario_id, rol')
    .eq('centro_id', centroId)
    .in('usuario_id', autorIds)
    .is('deleted_at', null)
  if (error) throw new LecturaFallida('rolesDeAutores', error)
  return (data ?? []).flatMap(({ usuario_id, rol }) => {
    const deLaApp = rolDeLaApp(rol)
    return deLaApp ? [{ usuario_id, rol: deLaApp }] : []
  })
}

/** ¿Ese usuario tiene rol profe vivo en ese centro? (antes de asignarlo a un aula). */
export async function tieneRolProfeEn(
  client: Client,
  usuarioId: string,
  centroId: string
): Promise<boolean> {
  const { data, error } = await client
    .from('roles_usuario')
    .select('rol')
    .eq('usuario_id', usuarioId)
    .eq('centro_id', centroId)
    .eq('rol', 'profe')
    .is('deleted_at', null)
    .limit(1)
    .maybeSingle()
  if (error) throw new LecturaFallida('tieneRolProfeEn', error)
  return data !== null
}

/** ¿Ese usuario tiene rol familiar (tutor o autorizado) vivo en ese centro? (antes de vincularlo). */
export async function tieneRolFamiliarEn(
  client: Client,
  usuarioId: string,
  centroId: string
): Promise<boolean> {
  const { data, error } = await client
    .from('roles_usuario')
    .select('rol')
    .eq('usuario_id', usuarioId)
    .eq('centro_id', centroId)
    .is('deleted_at', null)
    .in('rol', ['tutor_legal', 'autorizado'])
    .limit(1)
    .maybeSingle()
  if (error) throw new LecturaFallida('tieneRolFamiliarEn', error)
  return data !== null
}

/** Los profes vivos de un centro explícito, con su nombre (candidatos a un aula). */
export async function profesDelCentroConNombre(client: Client, centroId: string) {
  return client
    .from('roles_usuario')
    .select('usuario:usuarios!inner(id, nombre_completo)')
    .eq('centro_id', centroId)
    .eq('rol', 'profe')
    .is('deleted_at', null)
}

/** Los ids de los profes vivos de un centro explícito (audiencias de citas y recordatorios). */
export async function profesDelCentro(client: Client, centroId: string): Promise<string[]> {
  const { data, error } = await client
    .from('roles_usuario')
    .select('usuario_id')
    .eq('centro_id', centroId)
    .eq('rol', 'profe')
    .is('deleted_at', null)
  if (error) throw new LecturaFallida('profesDelCentro', error)
  return (data ?? []).map((r) => r.usuario_id)
}

/**
 * La Dirección viva de un centro explícito (filas vivas `admin` y `directora`), sin repetir a nadie:
 * a quién avisa un mensaje de la familia en su hilo con Dirección (`destinatariosDeAdminFamilia`,
 * `20270225120000`). Lee con el cliente que le pasan (el servicio: quien escribe es la familia y no ve
 * los roles de otros). Un fallo de lectura lanza: «nadie» sería no avisar a la Dirección.
 */
export async function direccionVivaDelCentro(client: Client, centroId: string): Promise<string[]> {
  const { data, error } = await client
    .from('roles_usuario')
    .select('usuario_id')
    .eq('centro_id', centroId)
    .in('rol', ['admin', 'directora'])
    .is('deleted_at', null)
  if (error) throw new LecturaFallida('direccionVivaDelCentro', error)
  return [...new Set((data ?? []).map((r) => r.usuario_id))]
}

/** Una persona de la Dirección de un centro: la admin o una directora (pantalla de Dirección). */
export interface MiembroDireccion {
  usuarioId: string
  rol: 'admin' | 'directora'
  nombre: string
}

/**
 * Quién dirige un centro explícito: la admin y las directoras vivas, con su nombre, la admin
 * primero y después por nombre. Con la sesión de quien llama (`roles_admin_select`: Dirección del
 * centro). `null` si la lectura falla: la pantalla no puede enseñar una lista vacía como si
 * nadie dirigiera el centro.
 */
export async function direccionDelCentro(
  client: Client,
  centroId: string
): Promise<MiembroDireccion[] | null> {
  const { data, error } = await client
    .from('roles_usuario')
    .select('rol, usuario:usuarios!inner(id, nombre_completo)')
    .eq('centro_id', centroId)
    .in('rol', ['admin', 'directora'])
    .is('deleted_at', null)
  if (error) return null
  return (data ?? [])
    .map((f) => ({
      usuarioId: f.usuario.id,
      rol: f.rol as MiembroDireccion['rol'],
      nombre: f.usuario.nombre_completo,
    }))
    .sort((a, b) =>
      a.rol !== b.rol ? (a.rol === 'admin' ? -1 : 1) : a.nombre.localeCompare(b.nombre, 'es')
    )
}

/** Una persona del personal del centro, por su fila `profe` (activa o de baja temporal). */
export interface MiembroPersonal {
  usuarioId: string
  nombre: string
  /** Ruta en el bucket `usuarios-fotos` (SIN firmar); null si no hay avatar. */
  fotoUrl: string | null
}

/**
 * El personal del centro según `roles_usuario`, no según sus aulas: quien tiene la fila `profe`
 * viva (`activas`, con o sin aula) y quien la tiene retirada por una baja temporal (`deBaja`, que
 * Dirección puede reactivar). Quien salió del centro no sale. Con la sesión de Dirección
 * (`roles_admin_select`). `null` = la lectura falló.
 */
export async function personalDelCentro(
  client: Client,
  centroId: string
): Promise<{ activas: MiembroPersonal[]; deBaja: MiembroPersonal[] } | null> {
  const { data, error } = await client
    .from('roles_usuario')
    .select('deleted_at, deleted_reason, usuario:usuarios!inner(id, nombre_completo, foto_url)')
    .eq('centro_id', centroId)
    .eq('rol', 'profe')
    .or('deleted_at.is.null,deleted_reason.eq.baja_temporal')
  if (error) return null
  const porNombre = (a: MiembroPersonal, b: MiembroPersonal) =>
    a.nombre.localeCompare(b.nombre, 'es')
  const miembro = (f: (typeof data)[number]): MiembroPersonal => ({
    usuarioId: f.usuario.id,
    nombre: f.usuario.nombre_completo,
    fotoUrl: f.usuario.foto_url,
  })
  return {
    activas: data
      .filter((f) => f.deleted_at === null)
      .map(miembro)
      .sort(porNombre),
    deBaja: data
      .filter((f) => f.deleted_at !== null)
      .map(miembro)
      .sort(porNombre),
  }
}

/**
 * Las titulares (fila `admin` viva) de un centro explícito: a quién avisar de una petición de
 * olvido nueva (`20261126120000`). Con el cliente de servicio de quien avisa. Un fallo de lectura lanza
 * `LecturaFallida`: «ninguna titular» no es lo mismo que «no se pudo leer» (2026-12-03, forma 5 de la regla).
 * Quien avisa (`avisarTitular`) no rompe la petición por eso.
 */
export async function titularesDelCentro(client: Client, centroId: string): Promise<string[]> {
  const { data, error } = await client
    .from('roles_usuario')
    .select('usuario_id')
    .eq('centro_id', centroId)
    .eq('rol', 'admin')
    .is('deleted_at', null)
  if (error) throw new LecturaFallida('titularesDelCentro', error)
  return [...new Set((data ?? []).map((r) => r.usuario_id))]
}
