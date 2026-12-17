import type { SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/types/db'

import { centrosDelSuperusuario, centrosDelUsuario, type CentroDelUsuario } from './resolver'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Los roles de un usuario, con el cliente y el usuario que pasa quien llama (multicentro · Fase 1).
 *
 * Es la única lectura de `roles_usuario` del usuario actual fuera de las páginas: la usan
 * `get-contexto-centro.ts` (con el cliente de la sesión) y los núcleos de las acciones, que reciben
 * el cliente inyectado para poder probarse contra la BD. Ninguna función de aquí elige un centro:
 * todas reciben el centro EXPLÍCITO o devuelven la lista entera.
 *
 * Una lectura fallida lanza `LecturaFallida` (censo C, 2026-11-25; antes devolvía `null` y quien llamaba lo
 * leía como «sin roles» o «no autorizado»). `esSuperusuario` tiene su propia regla (2026-12-03): ver abajo.
 *
 * El superusuario (Fase 3, ADR-0061) no tiene filas de admin en `roles_usuario`: es admin de
 * todos los centros. `is_superadmin()` mira al usuario de la SESIÓN de `supabase`, así que estas
 * funciones son para el usuario actual (`usuarioId` = el de la sesión), como ya eran.
 */

type Client = SupabaseClient<Database>

/**
 * ¿El usuario de la sesión es superusuario? La usan puertas en los dos sentidos: unas abren al
 * superusuario (el panel de plataforma, el export de la persona entera) y otras le cierran el paso (los
 * registros presenciales en nombre de una familia, ADR-0061: `registros-presenciales.test.ts`). Antes,
 * con `is_superadmin` caída contaba como «no», y en los siete bloqueos presenciales eso los abría (censo
 * C, decisión de Jose del 2026-12-03).
 *
 * Con `is_superadmin` caída se decide por las filas propias, sin esa tabla (decisión de Jose del
 * 2026-12-03, «la admin del centro tiene permiso propio: no debería depender de que se pueda leer la
 * tabla de superusuarios»): quien tiene un rol vivo propio en `roles_usuario` NO es superusuario (el
 * superusuario no tiene filas: ADR-0061, la migración `20261023120100` retiró las suyas; en producción,
 * 0 el 2026-12-03; hoy no lo impide ninguna constraint de la base), y se contesta «no»; quien no tiene ninguna solo podría ser el superusuario, y
 * lanza `LecturaFallida`. Así el fallo bloquea solo a quien SOLO sería superusuario.
 */
export async function esSuperusuario(supabase: Client): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_superadmin')
  if (!error) return data === true
  const { data: sesion, error: errSesion } = await supabase.auth.getUser()
  const usuarioId = sesion?.user?.id
  if (errSesion || !usuarioId) throw new LecturaFallida('esSuperusuario', error)
  // entre-centros: cualquier rol vivo propio, en el centro que sea, dice que no es superusuario (no tiene filas).
  const { data: propias, error: errPropias } = await supabase
    .from('roles_usuario')
    .select('id')
    .eq('usuario_id', usuarioId)
    .is('deleted_at', null)
    .limit(1)
  if (errPropias) throw new LecturaFallida('esSuperusuario: roles propios', errPropias)
  if ((propias ?? []).length > 0) return false
  throw new LecturaFallida('esSuperusuario', error)
}

/**
 * Los centros del usuario con sus roles activos, ordenados por id. El superusuario tiene además
 * todos los centros que existen, como admin. Si una lectura falla, lanza `LecturaFallida` (censo C,
 * 2026-11-25): antes devolvía `null`, y quien la llamaba lo leía como «sin roles» (→ /forbidden a
 * un usuario con roles) o como «no es Dirección».
 */
export async function leerCentrosDe(
  supabase: Client,
  usuarioId: string
): Promise<CentroDelUsuario[]> {
  const [{ data, error }, esSuper] = await Promise.all([
    // entre-centros: los centros del usuario, para elegir en cuál entra.
    supabase
      .from('roles_usuario')
      .select('centro_id, rol')
      .eq('usuario_id', usuarioId)
      .is('deleted_at', null),
    esSuperusuario(supabase),
  ])
  if (error) throw new LecturaFallida('leerCentrosDe', error)
  const propios = centrosDelUsuario(data ?? [])
  if (!esSuper) return propios
  // entre-centros: el superusuario es admin de todos los centros que existen.
  const { data: centros, error: errorCentros } = await supabase
    .from('centros')
    .select('id')
    .is('deleted_at', null)
  if (errorCentros) throw new LecturaFallida('leerCentrosDe', errorCentros)
  return centrosDelSuperusuario(
    propios,
    (centros ?? []).map((c) => c.id)
  )
}

/** El usuario en ese centro (rol principal y todos sus roles), o `null` si no tiene rol en él. */
export async function rolesEnCentro(
  supabase: Client,
  usuarioId: string,
  centroId: string
): Promise<CentroDelUsuario | null> {
  const centros = await leerCentrosDe(supabase, usuarioId)
  return centros.find((c) => c.centroId === centroId) ?? null
}

/**
 * Los roles vivos del usuario en CUALQUIER centro, sin agrupar. Solo para el proxy, que gatea el
 * prefijo de ruta (`/admin`, `/teacher`…) antes de que haya contexto de centro. El superusuario
 * suma `admin` (Fase 3): pasa a `/admin`, y la página le pide elegir centro.
 * Un fallo de lectura lanza `LecturaFallida` (antes, lista vacía: el proxy mandaba a `/forbidden` a
 * un usuario con roles).
 */
export async function rolesEnCualquierCentro(
  supabase: Client,
  usuarioId: string
): Promise<Database['public']['Enums']['user_role'][]> {
  const [{ data, error }, esSuper] = await Promise.all([
    // entre-centros: el proxy gatea la ruta antes de que haya centro (lo dice el comentario).
    supabase.from('roles_usuario').select('rol').eq('usuario_id', usuarioId).is('deleted_at', null),
    esSuperusuario(supabase),
  ])
  if (error) throw new LecturaFallida('rolesEnCualquierCentro', error)
  const roles = (data ?? []).map((r) => r.rol)
  return esSuper && !roles.includes('admin') ? [...roles, 'admin'] : roles
}

/**
 * ¿Es Dirección en ese centro (la admin o una directora, como `es_admin`)? Un fallo de lectura
 * lanza `LecturaFallida` (antes contaba como «no», y la Dirección leía «no autorizado»). Para lo
 * exclusivo de la admin, `esResponsableEn`.
 */
export async function esAdminEn(
  supabase: Client,
  usuarioId: string,
  centroId: string
): Promise<boolean> {
  return (await rolesEnCentro(supabase, usuarioId, centroId))?.roles.includes('admin') ?? false
}

/**
 * ¿Es la admin de ese centro, o el superusuario (como `privado.es_responsable`)? Lo exclusivo de
 * la admin: los datos y el logo del centro, las cuotas, los datos de acreedor, las plantillas
 * legales, cerrar el curso, la auditoría, los derechos RGPD y nombrar admins o directoras. Un
 * fallo de lectura lanza `LecturaFallida` (antes contaba como «no»).
 */
export async function esResponsableEn(
  supabase: Client,
  usuarioId: string,
  centroId: string
): Promise<boolean> {
  return (await rolesEnCentro(supabase, usuarioId, centroId))?.esResponsable ?? false
}

/** Los centros donde es Dirección, ordenados por id. Si la lectura falla, `LecturaFallida`. */
export async function centrosDondeEsAdmin(supabase: Client, usuarioId: string): Promise<string[]> {
  const centros = await leerCentrosDe(supabase, usuarioId)
  return centros.filter((c) => c.roles.includes('admin')).map((c) => c.centroId)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * El usuario de la sesión de `supabase`, si es Dirección en ese centro (explícito: de la página o
 * del registro que se toca). `null` si no hay sesión, el id no es un uuid o no es Dirección allí;
 * si la lectura de los roles falla, `LecturaFallida`. Para las acciones de Dirección; la RLS o la RPC siguen autorizando la
 * escritura.
 */
export async function usuarioAdminEn(supabase: Client, centroId: string): Promise<string | null> {
  return usuarioDeLaSesionSi(supabase, centroId, esAdminEn)
}

/**
 * Como `usuarioAdminEn`, para lo exclusivo de la admin: el usuario de la sesión si es la admin de
 * ese centro o el superusuario (`esResponsableEn`). Una directora recibe `null`.
 */
export async function usuarioResponsableEn(
  supabase: Client,
  centroId: string
): Promise<string | null> {
  return usuarioDeLaSesionSi(supabase, centroId, esResponsableEn)
}

async function usuarioDeLaSesionSi(
  supabase: Client,
  centroId: string,
  comprobar: (supabase: Client, usuarioId: string, centroId: string) => Promise<boolean>
): Promise<string | null> {
  if (!UUID.test(centroId)) return null
  // Con Auth sin contestar, LecturaFallida: antes era `null`, «no eres admin», y la admin leía «No tienes
  // permiso…» (forma 2 de los 168, 2026-12-17). `null` queda para «no hay sesión» de verdad.
  const usuarioId = (await usuarioOLanza(supabase, 'centros/roles-del-usuario:usuarioDeLaSesionSi'))
    ?.id
  if (!usuarioId) return null
  return (await comprobar(supabase, usuarioId, centroId)) ? usuarioId : null
}
