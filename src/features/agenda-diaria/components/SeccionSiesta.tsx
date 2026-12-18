'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import { upsertSueno } from '../actions/upsert-sueno'
import type { CantidadSueno } from '../schemas/agenda-diaria'
import type { SuenoRow } from '../types'

import { ComentarioDeLaFila } from './ComentarioDeLaFila'
import { EscalaCinco } from './escala/EscalaCinco'
import { useGuardar } from './use-guardar'

interface Props {
  ninoId: string
  fecha: string
  siesta: SuenoRow | null
  diaCerrado: boolean
}

type Valor = {
  cantidad: CantidadSueno
  hora_inicio: string | null
  hora_fin: string | null
  observaciones: string | null
}

/**
 * La siesta del día (una por día): cuánto ha dormido, de un clic. Las horas son opcionales y van plegadas; si
 * alguien las pone, se guardan con la cantidad.
 */
export function SeccionSiesta({ ninoId, fecha, siesta, diaCerrado }: Props) {
  const t = useTranslations('agenda')
  const [valor, setValor] = useState<Valor | null>(
    siesta
      ? {
          cantidad: siesta.cantidad,
          hora_inicio: siesta.hora_inicio?.slice(0, 5) ?? null,
          hora_fin: siesta.hora_fin?.slice(0, 5) ?? null,
          observaciones: siesta.observaciones,
        }
      : null
  )
  const [conHoras, setConHoras] = useState(Boolean(siesta?.hora_inicio || siesta?.hora_fin))
  const [inicio, setInicio] = useState(valor?.hora_inicio ?? '')
  const [fin, setFin] = useState(valor?.hora_fin ?? '')
  const { pending, guardar } = useGuardar()

  function guardarCon(nuevo: Valor) {
    const antes = valor
    setValor(nuevo)
    guardar(
      () => upsertSueno(ninoId, fecha, nuevo),
      () => setValor(antes)
    )
  }

  function guardarHoras() {
    if (!valor) return
    const hora_inicio = inicio === '' ? null : inicio
    const hora_fin = fin === '' ? null : fin
    if (hora_inicio === valor.hora_inicio && hora_fin === valor.hora_fin) return
    guardarCon({ ...valor, hora_inicio, hora_fin })
  }

  return (
    <div className="space-y-2" aria-busy={pending}>
      <EscalaCinco
        tipo="sueno"
        valor={valor?.cantidad ?? null}
        etiqueta={t('secciones.suenos')}
        disabled={diaCerrado}
        onElegir={(cantidad) =>
          guardarCon({
            cantidad,
            hora_inicio: valor?.hora_inicio ?? null,
            hora_fin: valor?.hora_fin ?? null,
            observaciones: valor?.observaciones ?? null,
          })
        }
        testId="siesta"
      />
      <ComentarioDeLaFila
        valor={valor?.observaciones ?? null}
        hayCantidad={Boolean(valor)}
        disabled={diaCerrado}
        etiqueta={t('comentario.de', { momento: t('secciones.suenos') })}
        onGuardar={(observaciones) => valor && guardarCon({ ...valor, observaciones })}
        testId="comentario-siesta"
      />
      {conHoras ? (
        <div className="grid max-w-xs grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-xs" htmlFor={`siesta-inicio-${ninoId}`}>
              {t('campos.hora_inicio')}
            </Label>
            <Input
              id={`siesta-inicio-${ninoId}`}
              type="time"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
              onBlur={guardarHoras}
              disabled={diaCerrado || !valor}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor={`siesta-fin-${ninoId}`}>
              {t('campos.hora_fin')}
            </Label>
            <Input
              id={`siesta-fin-${ninoId}`}
              type="time"
              value={fin}
              onChange={(e) => setFin(e.target.value)}
              onBlur={guardarHoras}
              disabled={diaCerrado || !valor}
            />
          </div>
        </div>
      ) : (
        !diaCerrado && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setConHoras(true)}
            disabled={!valor}
            data-testid="siesta-anadir-horas"
          >
            {t('siesta.anadir_horas')}
          </Button>
        )
      )}
    </div>
  )
}
