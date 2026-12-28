'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'

import { COOKIE_CENTRO_ACTIVO, OPCIONES_COOKIE_CENTRO_ACTIVO } from '../contexto/cookie'
import { contextoEnCentro } from '../contexto/get-contexto-centro'
import { registrarEntradaEnCentro } from '../lib/entrada-en-centro'
import { rutaDeVuelta } from '../contexto/ruta-de-vuelta'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'

const EntradaSchema = z.object({
  centroId: z.string().uuid(),
  locale: z.enum(['es', 'en', 'va']),
  returnTo: z.string().max(2000).nullish(),
})

export type ResultadoElegirCentro = { success: false; error: string }

/**
 * Fija el centro activo (multicentro · Fase 1). Es lo ÚNICO que escribe la cookie: el render
 * de una página nunca la toca (MisterFC #756). Solo acepta un centro donde el usuario tiene un
 * rol activo; si no, no escribe nada.
 *
 * El superusuario (Fase 3, ADR-0061) entra en cualquier centro, y cada entrada queda en
 * `audit_log` (`registrar_entrada_superusuario`) ANTES de escribir la cookie: si no se puede
 * registrar, no entra. Su cookie es de sesión: al cerrar el navegador vuelve a elegir, y esa
 * entrada también queda registrada.
 */
export async function elegirCentro(entrada: {
  centroId: string
  locale: string
  returnTo?: string | null
}): Promise<ResultadoElegirCentro> {
  try {
    const parsed = EntradaSchema.safeParse(entrada)
    if (!parsed.success) return { success: false, error: 'centros.elegir.errors.invalido' }

    const contexto = await contextoEnCentro(parsed.data.centroId)
    if (!contexto) return { success: false, error: 'centros.elegir.errors.no_es_tuyo' }

    if ((await registrarEntradaEnCentro(contexto)) === 'no_registrada')
      return { success: false, error: 'centros.elegir.errors.entrada_no_registrada' }
    // La del superusuario, de sesión (sin maxAge).
    const { maxAge, ...deSesion } = OPCIONES_COOKIE_CENTRO_ACTIVO
    const opciones = contexto.esSuperusuario ? deSesion : { ...deSesion, maxAge }
    ;(await cookies()).set(COOKIE_CENTRO_ACTIVO, contexto.centroId, opciones)
    redirect(rutaDeVuelta(parsed.data.locale, parsed.data.returnTo))
  } catch (e) {
    return falloDeLectura(e)
  }
}
