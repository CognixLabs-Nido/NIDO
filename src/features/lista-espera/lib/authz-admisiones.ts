import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { esAdminEn } from '@/features/centros/contexto/roles-del-usuario'
import type { Database } from '@/types/db'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * U-5 — gate "¿soy admin de ESTE centro?" para las acciones de admisiones que leen por
 * SERVICE ROLE (la detección de tutor por email consulta `auth.users` y `roles_usuario`,
 * fuera del alcance del admin por RLS). Donde todo va por el cliente autenticado basta la
 * propia RLS (`lista_espera_admin_all`); aquí no, así que el gate se hace explícito.
 *
 * Extraído de `anadirHijoAFamilia` (U-2), que hacía esta misma comprobación inline antes de
 * jubilarse: mismo criterio, un solo sitio.
 */
/**
 * El centro de un curso (el del prospecto: el trigger de `lista_espera` lo deriva igual), o
 * `null` si no existe o la RLS no deja leerlo.
 */
export async function centroDelCurso(
  supabase: SupabaseClient<Database>,
  cursoId: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from('cursos_academicos')
    .select('centro_id')
    .eq('id', cursoId)
    .maybeSingle()
  if (error) throw new LecturaFallida('centroDelCurso', error)
  return data?.centro_id ?? null
}

export async function esAdminDelCentro(
  supabase: SupabaseClient<Database>,
  centroId: string
): Promise<boolean> {
  const userData = { user: await usuarioOLanza(supabase, 'lista-espera/lib/authz-admisiones') }
  if (!userData?.user) return false

  return esAdminEn(supabase, userData.user.id, centroId)
}
