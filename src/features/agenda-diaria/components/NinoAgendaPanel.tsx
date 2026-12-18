'use client'

import { useTranslations } from 'next-intl'

import type { AgendaCompleta, NinoAgendaResumen } from '../types'

import { SeccionBiberones } from './SeccionBiberones'
import { EstadoYHumor, ObservacionesDelDia, useCabecera } from './SeccionCabecera'
import { SeccionComidas } from './SeccionComidas'
import { SeccionDeposiciones } from './SeccionDeposiciones'
import { SeccionSiesta } from './SeccionSiesta'

interface Props {
  resumen: NinoAgendaResumen
  agenda: AgendaCompleta
  fecha: string
  diaCerrado: boolean
}

/**
 * La agenda del día de un niño en UNA pantalla, sin pestañas (decisión de Jose: «debes de verlo en una unica
 * pantalla todo, que sea facil de rellenar»). De arriba abajo: cómo ha estado, comidas, siesta, biberones, pañal y
 * WC, y las observaciones del día. Cada clic guarda; pasado el día, todo queda de solo lectura.
 *
 * Cada sección se vuelve a montar cuando cambian sus filas en la base (otra profe, Realtime): su `key` es la firma
 * de esas filas.
 */
export function NinoAgendaPanel({ resumen, agenda, fecha, diaCerrado }: Props) {
  const t = useTranslations('agenda')
  const ninoId = resumen.nino.id
  const cabecera = useCabecera(ninoId, fecha, agenda.cabecera)
  const siesta = agenda.suenos[0] ?? null

  return (
    <div className="space-y-5" data-testid={`agenda-una-pantalla-${ninoId}`}>
      <Bloque titulo={t('secciones.general')}>
        <EstadoYHumor cabecera={cabecera} diaCerrado={diaCerrado} />
      </Bloque>
      <Bloque titulo={t('secciones.comidas')}>
        <SeccionComidas
          key={firma(agenda.comidas)}
          ninoId={ninoId}
          fecha={fecha}
          comidas={agenda.comidas}
          diaCerrado={diaCerrado}
        />
      </Bloque>
      <Bloque titulo={t('secciones.suenos')}>
        <SeccionSiesta
          key={siesta ? `${siesta.id}:${siesta.updated_at}` : 'sin-siesta'}
          ninoId={ninoId}
          fecha={fecha}
          siesta={siesta}
          diaCerrado={diaCerrado}
        />
      </Bloque>
      <Bloque titulo={t('secciones.biberones')}>
        <SeccionBiberones
          ninoId={ninoId}
          fecha={fecha}
          biberones={agenda.biberones}
          diaCerrado={diaCerrado}
        />
      </Bloque>
      <Bloque titulo={t('secciones.deposiciones')}>
        <SeccionDeposiciones
          ninoId={ninoId}
          fecha={fecha}
          deposiciones={agenda.deposiciones}
          diaCerrado={diaCerrado}
        />
      </Bloque>
      <ObservacionesDelDia ninoId={ninoId} cabecera={cabecera} diaCerrado={diaCerrado} />
    </div>
  )
}

function Bloque({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-foreground text-sm font-semibold">{titulo}</h3>
      {children}
    </section>
  )
}

function firma(filas: Array<{ id: string; updated_at: string }>): string {
  return (
    filas
      .map((f) => `${f.id}:${f.updated_at}`)
      .sort()
      .join('|') || 'vacia'
  )
}
