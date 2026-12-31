import 'server-only'

import type { User } from '@supabase/supabase-js'
import type { z } from 'zod'

import { acusesQueFaltan } from '@/features/auth/lib/acuse-de-la-cuenta'
import { CABECERA_PERFIL, perfilElegido } from '@/features/centros/contexto/perfil-activo'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'
import { createClient } from '@/lib/supabase/server'
import { esLecturaFallida } from '@/shared/lib/lectura-fallida'
import { logger } from '@/shared/lib/logger'

import {
  centroDeLaCabecera,
  conSesionDeLaApp,
  tokenDeLaCabecera,
  type SesionDeLaApp,
} from './sesion'

/** La cabecera con la que la app dice su centro (la web lo lleva en la cookie `nido_centro_activo`). */
export const CABECERA_CENTRO = 'x-nido-centro'

/** Lo que contesta la API de la app: el dato, o la clave i18n del error (como `ActionResult`). */
export function contestar(cuerpo: unknown, status = 200): Response {
  return Response.json(cuerpo, { status, headers: { 'cache-control': 'no-store' } })
}

/**
 * La respuesta de una acción de la web (`ActionResult`) por la API: 200 si sale, 503 si cayó una lectura
 * (`common.lectura_fallida`, «no se pudo leer», nunca «no hay») y 422 con su clave si la acción dice que no.
 */
export function contestarAccion(
  r: { success: true; data?: unknown } | { success: false; error: string }
): Response {
  return contestar(r, r.success ? 200 : r.error === 'common.lectura_fallida' ? 503 : 422)
}

export function error(clave: string, status: number): Response {
  return contestar({ success: false, error: clave }, status)
}

/**
 * El cuerpo JSON de una escritura, si es un objeto; si no (no es JSON, es una lista, es `null`), la respuesta 400
 * `app.peticion_invalida`. Va antes de abrir la sesión: no depende de quién pide.
 */
export async function cuerpoObjeto(request: Request): Promise<object | Response> {
  let cuerpo: unknown
  try {
    cuerpo = await request.json()
  } catch {
    return error('app.peticion_invalida', 400)
  }
  if (typeof cuerpo !== 'object' || cuerpo === null || Array.isArray(cuerpo))
    return error('app.peticion_invalida', 400)
  return cuerpo
}

/**
 * Validar con el schema zod de la acción de la web, el mismo que ella vuelve a aplicar: así el dato llega tipado a
 * la acción, sin castear el cuerpo (`check-doble-cast-lecturas`). Si no valida, la respuesta es la que daría la
 * acción: 422 con la clave del primer fallo (o `falloPorDefecto`). Va dentro de la ruta, después de las puertas.
 */
export function validarCuerpo<S extends z.ZodType>(
  schema: S,
  valor: unknown,
  falloPorDefecto: string
): { ok: true; data: z.output<S> } | { ok: false; respuesta: Response } {
  const leido = schema.safeParse(valor)
  if (leido.success) return { ok: true, data: leido.data }
  return {
    ok: false,
    respuesta: contestarAccion({
      success: false,
      error: leido.error.issues[0]?.message ?? falloPorDefecto,
    }),
  }
}

/**
 * Una ruta de la API de la app (`src/app/api/app/`, decisión del 2026-12-27). Lee el token y el centro de las
 * cabeceras, abre la sesión de la app (con ella `createClient` y `getEstadoCentro` leen de aquí, no de las cookies)
 * y hace lo que la web hace antes de servir una página (`src/proxy.ts`, que no pasa por `/api`):
 *
 *  - sin token, o con uno que Auth no reconoce → 401 `app.sin_sesion` (la app vuelve a su login);
 *  - con acuses de la cuenta pendientes → 403 `app.acuses_pendientes` (la app abre la web en el navegador para
 *    aceptarlos: decisión del 2026-12-27 sobre la invitación, la contraseña y los términos);
 *  - una lectura que falla (`LecturaFallida`) → 503 `common.lectura_fallida`, nunca «no hay» ni «no tienes acceso».
 *
 * Las puertas de cada área (quién ve qué) las pone cada ruta con las funciones de `puertas-de-area.ts`, como las
 * páginas de la web; y la RLS sigue autorizando cada fila.
 */
export async function rutaDeLaApp(
  request: Request,
  fn: (usuario: User) => Promise<Response>
): Promise<Response> {
  const token = tokenDeLaCabecera(request.headers.get('authorization'))
  if (!token) return error('app.sin_sesion', 401)
  return enSesion(
    {
      token,
      centroId: centroDeLaCabecera(request.headers.get(CABECERA_CENTRO)),
      perfil: perfilElegido(request.headers.get(CABECERA_PERFIL)),
      memoria: new Map(),
    },
    async () => {
      const supabase = await createClient()
      const usuario = await usuarioOLanza(supabase, 'api/app')
      if (!usuario) return error('app.sin_sesion', 401)
      if ((await acusesQueFaltan(supabase, usuario.id)).length > 0)
        return error('app.acuses_pendientes', 403)
      return fn(usuario)
    }
  )
}

/** Lo mismo sin token: solo para `entrar`, que es donde se consigue. */
export async function rutaDeLaAppSinSesion(
  fn: (sesion: SesionDeLaApp) => Promise<Response>
): Promise<Response> {
  const sesion: SesionDeLaApp = { token: null, centroId: null, perfil: null, memoria: new Map() }
  return enSesion(sesion, () => fn(sesion))
}

async function enSesion(sesion: SesionDeLaApp, fn: () => Promise<Response>): Promise<Response> {
  try {
    return await conSesionDeLaApp(sesion, fn)
  } catch (e) {
    if (!esLecturaFallida(e)) throw e
    logger.error(`api/app: lectura fallida (${e.donde})`, { code: e.codigo })
    return error('common.lectura_fallida', 503)
  }
}
