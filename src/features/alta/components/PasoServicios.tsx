'use client'

import { useState, useTransition } from 'react'

import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { guardarPeticionServicios } from '@/features/peticion-servicios/actions/guardar-peticion-servicios'
import { FilasServicios } from '@/features/peticion-servicios/components/FilasServicios'
import {
  filasServicios,
  preciosDelDia,
  respuestasDeValores,
  valoresIniciales,
  type OpcionServicio,
  type RespuestaServicio,
  type Servicio,
} from '@/features/peticion-servicios/lib/peticion'

import { formatEuros } from '@/shared/lib/format-money'

import { AvisoGuardado, CLAVE_SIN_CONEXION, useAvisoGuardado } from './AvisoGuardado'

interface Props {
  locale: string
  ninoId: string
  /** Lo que el centro ofrece y lo ya contestado; `null` si no se pudo leer (no se ofrece guardar). */
  peticion: { opciones: OpcionServicio[]; respuestas: RespuestaServicio[] } | null
  esUltimo: boolean
  onNext: () => void
  onBack: () => void
}

/**
 * Fase 8b — el paso de los servicios del alta. Una fila por servicio que el centro tiene en Cuotas
 * con un mensual, con No / Todos los meses y el precio del concepto. Un servicio no se contrata por
 * días sueltos (2026-12-22): el aviso dice lo que cuesta el día que el niño se queda, con el precio
 * del centro para este niño, porque la familia tiene derecho a saberlo al firmar. Contestar cada fila es
 * obligatorio para seguir, y la base lo vuelve a exigir al cerrar (`servicios_por_contestar`). Es
 * una petición: la Dirección la ve al validar y aplica las mensuales desde el mes siguiente al de
 * la incorporación.
 */
export function PasoServicios({ locale, ninoId, peticion, esUltimo, onNext, onBack }: Props) {
  const t = useTranslations('peticion_servicios')
  const tAlta = useTranslations('alta')
  const filas = filasServicios(peticion?.opciones ?? [])
  const diarios = preciosDelDia(peticion?.opciones ?? [])
  const precios = diarios
    .map((o) => {
      const nombre =
        diarios.filter((d) => d.servicio === o.servicio).length > 1
          ? `${t(`servicio.${o.servicio}`)} (${o.nombre})`
          : t(`servicio.${o.servicio}`)
      const importe =
        o.importeCentimos === null
          ? t('precio_sin_importe')
          : t('precio_dia', { importe: formatEuros(o.importeCentimos, locale) })
      return `${nombre}: ${importe}`
    })
    .join('; ')
  const [valores, setValores] = useState<Partial<Record<Servicio, string>>>(() =>
    valoresIniciales(filas, peticion?.respuestas ?? [])
  )
  const [intentado, setIntentado] = useState(false)
  const [pending, startTransition] = useTransition()
  const aviso = useAvisoGuardado('servicios')

  const completas = filas.every((f) => valores[f.servicio])

  function guardar() {
    setIntentado(true)
    aviso.limpiar()
    if (!completas) {
      aviso.falta('peticion_servicios.faltan_filas')
      return
    }
    startTransition(async () => {
      try {
        const r = await guardarPeticionServicios({
          nino_id: ninoId,
          respuestas: respuestasDeValores(filas, valores),
        })
        if (!r.success) {
          aviso.fallo('peticion', r.error)
          return
        }
        toast.success(r.data.pendienteValidacion ? t('guardado_cola') : t('guardado'))
        onNext()
      } catch {
        aviso.fallo('excepcion', CLAVE_SIN_CONEXION)
      }
    })
  }

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{t('intro')}</p>
      {precios && (
        <p className="text-muted-foreground text-xs" data-testid="aviso-dia-suelto">
          {t('aviso_dia_suelto', { precios })}
        </p>
      )}
      <p className="text-muted-foreground text-xs">{t('aviso_mensual_empieza')}</p>

      {peticion === null ? (
        <p
          role="alert"
          className="border-accent-warm-300 bg-accent-warm-50 text-accent-warm-800 rounded-xl border p-3 text-sm"
        >
          {t('no_leida')}
        </p>
      ) : (
        <FilasServicios
          locale={locale}
          filas={filas}
          valores={valores}
          onChange={(s, v) => setValores((prev) => ({ ...prev, [s]: v }))}
          marcarSinContestar={intentado}
          disabled={pending}
        />
      )}

      <AvisoGuardado aviso={aviso.aviso} />
      <div className="flex justify-between border-t pt-4">
        <Button type="button" variant="outline" onClick={onBack} disabled={pending}>
          {tAlta('wizard.atras')}
        </Button>
        {peticion !== null && (
          <Button type="button" onClick={guardar} disabled={pending}>
            {pending
              ? tAlta('wizard.guardando')
              : esUltimo
                ? tAlta('wizard.finalizar')
                : tAlta('wizard.guardar_siguiente')}
          </Button>
        )}
      </div>
    </div>
  )
}
