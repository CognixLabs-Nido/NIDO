'use client'

import { useCallback, useState } from 'react'
import { useTranslations } from 'next-intl'

import { logger } from '@/shared/lib/logger'
import { safeTranslateError } from '@/shared/lib/safe-translate'

/**
 * Lo que no se pudo hacer en un paso del alta, escrito en la pantalla hasta el siguiente intento.
 *
 * - `fallo`: un guardado que falló (decisión del 2026-12-21, la forma (3): «que vaya a Sentry y que lo vea
 *   quien lo sufre»). Va a Sentry con `logger.error`: el paso, qué se guardaba y la clave del error, nada
 *   personal (las claves son de los mensajes, no lo tecleado). Antes solo salía un toast que se iba, y en
 *   el servidor un `logger.warn`, que no llega a Sentry.
 * - `falta`: falta algo que el cierre va a exigir y que se rellena aquí. No es un fallo: no va a Sentry. El
 *   campo lo señala su propio error; esto dice, junto al botón, por qué no se avanza.
 */
export type Aviso = { tipo: 'fallo' | 'falta'; clave: string }

export function useAvisoGuardado(paso: string) {
  const [aviso, setAviso] = useState<Aviso | null>(null)

  /** `origen`: qué se estaba guardando (`identidad`, `dni`…), para saberlo en Sentry sin datos. */
  const fallo = useCallback(
    (origen: string, clave: string | undefined) => {
      const c = clave ?? 'alta.guardado_fallido.desconocido'
      // Solo una clave de mensaje sale hacia Sentry: un texto crudo de la base podría llevar un dato.
      const paraSentry = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/i.test(c) ? c : 'no_es_clave'
      logger.error(`alta: guardado fallido (${paso}/${origen})`, {
        paso,
        origen,
        clave: paraSentry,
      })
      setAviso({ tipo: 'fallo', clave: c })
    },
    [paso]
  )
  const falta = useCallback((clave = 'alta.obligatorios.faltan_en_pantalla') => {
    setAviso({ tipo: 'falta', clave })
  }, [])
  const limpiar = useCallback(() => setAviso(null), [])

  return { aviso, fallo, falta, limpiar }
}

/** Una excepción al guardar (la red, una acción que lanza) es un fallo con su clave, no un silencio. */
export const CLAVE_SIN_CONEXION = 'alta.guardado_fallido.sin_conexion'

export function AvisoGuardado({ aviso }: { aviso: Aviso | null }) {
  const t = useTranslations('alta.guardado_fallido')
  const tRoot = useTranslations()
  if (!aviso) return null
  return (
    <div
      role="alert"
      data-testid={aviso.tipo === 'fallo' ? 'alta-guardado-fallido' : 'alta-falta-obligatorio'}
      className="border-destructive/40 bg-destructive/5 rounded-lg border p-3 text-sm"
    >
      {aviso.tipo === 'fallo' && <p className="text-destructive font-medium">{t('titulo')}</p>}
      <p className={aviso.tipo === 'fallo' ? 'text-foreground mt-1' : 'text-destructive'}>
        {safeTranslateError(tRoot, aviso.clave)}
      </p>
      {aviso.tipo === 'fallo' && <p className="text-muted-foreground mt-1">{t('reintentar')}</p>}
    </div>
  )
}

/**
 * El asterisco de «obligatorio para terminar el alta», en la etiqueta del campo. Va por CSS, no como
 * texto: el nombre accesible del campo (y lo que buscan los tests por etiqueta) no cambia, y la nota de
 * arriba del paso dice qué quiere decir.
 */
export const CLASE_OBLIGATORIO = "after:text-destructive after:ml-0.5 after:content-['*']"

/** La nota de arriba del paso: qué quiere decir el asterisco. */
export function NotaObligatorios() {
  const t = useTranslations('alta.obligatorios')
  return <p className="text-muted-foreground text-xs">{t('nota')}</p>
}
