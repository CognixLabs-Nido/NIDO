'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

import { upsertAgendaCabecera } from '../actions/upsert-agenda-cabecera'
import type { EstadoGeneral, Humor } from '../schemas/agenda-diaria'

import { Chips } from './Chips'
import { useGuardar } from './use-guardar'

export interface ValoresCabecera {
  estado_general: EstadoGeneral | null
  humor: Humor | null
  observaciones_generales: string | null
}

const ESTADOS: EstadoGeneral[] = ['bien', 'regular', 'mal', 'mixto']
const HUMORES: Humor[] = ['feliz', 'tranquilo', 'inquieto', 'triste', 'cansado']

/**
 * La cabecera del día es UNA fila (estado, humor y observaciones), y la pantalla la enseña en dos sitios: arriba el
 * estado y el humor, abajo las observaciones. Un solo estado para los dos, para que guardar uno no pise el otro.
 */
export function useCabecera(ninoId: string, fecha: string, initial: ValoresCabecera | null) {
  const [valores, setValores] = useState<ValoresCabecera>(
    initial ?? { estado_general: null, humor: null, observaciones_generales: null }
  )
  const { pending, guardar } = useGuardar()
  function guardarCon(cambio: Partial<ValoresCabecera>) {
    const antes = valores
    const nuevo = { ...valores, ...cambio }
    setValores(nuevo)
    guardar(
      () => upsertAgendaCabecera({ nino_id: ninoId, fecha, ...nuevo }),
      () => setValores(antes)
    )
  }
  return { valores, guardarCon, pending }
}

type Cabecera = ReturnType<typeof useCabecera>

/** Cómo ha estado: estado general y humor, de un clic. */
export function EstadoYHumor({
  cabecera,
  diaCerrado,
}: {
  cabecera: Cabecera
  diaCerrado: boolean
}) {
  const t = useTranslations('agenda')
  const { valores, guardarCon } = cabecera
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label>{t('campos.estado_general')}</Label>
        <Chips
          etiqueta={t('campos.estado_general')}
          opciones={ESTADOS.map((v) => ({ value: v, label: t(`estado_general_opciones.${v}`) }))}
          valor={valores.estado_general}
          onElegir={(v) => guardarCon({ estado_general: v })}
          disabled={diaCerrado}
          testId="estado-general"
        />
      </div>
      <div className="space-y-1.5">
        <Label>{t('campos.humor')}</Label>
        <Chips
          etiqueta={t('campos.humor')}
          opciones={HUMORES.map((v) => ({ value: v, label: t(`humor_opciones.${v}`) }))}
          valor={valores.humor}
          onElegir={(v) => guardarCon({ humor: v })}
          disabled={diaCerrado}
          testId="humor"
        />
      </div>
    </div>
  )
}

/** Las observaciones del día: se guardan al salir del campo, si han cambiado. */
export function ObservacionesDelDia({
  ninoId,
  cabecera,
  diaCerrado,
}: {
  ninoId: string
  cabecera: Cabecera
  diaCerrado: boolean
}) {
  const t = useTranslations('agenda')
  const [texto, setTexto] = useState(cabecera.valores.observaciones_generales ?? '')
  function alSalir() {
    const valor = texto.trim() === '' ? null : texto
    if (valor !== cabecera.valores.observaciones_generales) {
      cabecera.guardarCon({ observaciones_generales: valor })
    }
  }
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`obs-dia-${ninoId}`}>{t('campos.observaciones_generales')}</Label>
      <Textarea
        id={`obs-dia-${ninoId}`}
        rows={2}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={alSalir}
        disabled={diaCerrado}
        maxLength={500}
      />
    </div>
  )
}
