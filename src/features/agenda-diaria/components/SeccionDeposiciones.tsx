'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

import { upsertDeposicion } from '../actions/upsert-deposicion'
import { horaMadrid } from '../lib/fecha'
import {
  esAnulado,
  type CantidadDeposicion,
  type ConsistenciaDeposicion,
  type TipoDeposicion,
} from '../schemas/agenda-diaria'
import type { DeposicionRow } from '../types'

import { BotonMarcarErroneo } from './BotonMarcarErroneo'
import { Chips } from './Chips'
import { useGuardar } from './use-guardar'

interface Props {
  ninoId: string
  fecha: string
  deposiciones: DeposicionRow[]
  diaCerrado: boolean
}

const TIPOS: TipoDeposicion[] = ['pipi', 'caca', 'mixto']
const CONSISTENCIAS: ConsistenciaDeposicion[] = ['normal', 'dura', 'blanda', 'diarrea']
const CANTIDADES: CantidadDeposicion[] = ['poca', 'normal', 'mucha']

/**
 * Pañal y WC. Se elige pipí, caca o los dos (y, si hay caca, la consistencia), y el clic en la cantidad lo apunta a
 * la hora de ahora. La cantidad no tiene valor por defecto: la dice la profe. Con un contador de cada tipo.
 */
export function SeccionDeposiciones({ ninoId, fecha, deposiciones, diaCerrado }: Props) {
  const t = useTranslations('agenda')
  const [tipo, setTipo] = useState<TipoDeposicion | null>(null)
  const [consistencia, setConsistencia] = useState<ConsistenciaDeposicion | null>(null)
  const [nuevas, setNuevas] = useState<DeposicionRow[]>([])
  const { pending, guardar } = useGuardar()

  const lista = [
    ...deposiciones,
    ...nuevas.filter((n) => !deposiciones.some((d) => d.id === n.id)),
  ].sort((a, b) => (a.hora ?? '').localeCompare(b.hora ?? ''))
  const vivas = lista.filter((d) => !esAnulado(d.observaciones))
  const cuenta = (tp: TipoDeposicion) => vivas.filter((d) => d.tipo === tp).length

  // Con caca, la consistencia también la elige la profe: sin ella no se apunta (forma 4 del censo C).
  const listo = tipo !== null && (tipo === 'pipi' || consistencia !== null)

  function apuntar(cantidad: CantidadDeposicion) {
    if (tipo === null || !listo) return
    const hora = horaMadrid()
    const cons = tipo === 'pipi' ? null : consistencia
    guardar(async () => {
      const r = await upsertDeposicion(ninoId, fecha, {
        hora,
        tipo,
        consistencia: cons,
        cantidad,
        observaciones: null,
      })
      if (r.success) {
        setNuevas((prev) => [
          ...prev,
          {
            id: r.data.id,
            agenda_id: '',
            hora,
            tipo,
            consistencia: cons,
            cantidad,
            observaciones: null,
            updated_at: '',
          },
        ])
        setTipo(null)
        setConsistencia(null)
      }
      return r
    })
  }

  return (
    <div className="space-y-3" aria-busy={pending}>
      <p className="text-muted-foreground text-sm" data-testid="contador-deposiciones">
        {TIPOS.map((tp) => `${t(`tipo_deposicion_opciones.${tp}`)}: ${cuenta(tp)}`).join(' · ')}
      </p>
      {lista.length > 0 && (
        <ul className="space-y-1.5">
          {lista.map((d) => {
            const anulado = esAnulado(d.observaciones)
            return (
              <li
                key={d.id}
                className={cn(
                  'border-border/60 flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm',
                  anulado && 'opacity-50'
                )}
              >
                {anulado && <Badge variant="secondary">{t('estado.anulado')}</Badge>}
                {d.hora && <span className="font-mono text-xs">{d.hora.slice(0, 5)}</span>}
                <Badge variant="info">{t(`tipo_deposicion_opciones.${d.tipo}`)}</Badge>
                <span className={cn(anulado && 'line-through')}>
                  {t(`cantidad_deposicion_opciones.${d.cantidad}`)}
                </span>
                {d.consistencia && (
                  <span className={cn('text-muted-foreground', anulado && 'line-through')}>
                    · {t(`consistencia_opciones.${d.consistencia}`)}
                  </span>
                )}
                {!diaCerrado && !anulado && (
                  <div className="ml-auto">
                    <BotonMarcarErroneo tabla="deposiciones" id={d.id} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {!diaCerrado && (
        <div className="border-border bg-muted/30 space-y-2 rounded-lg border p-3">
          <Chips
            etiqueta={t('campos.tipo')}
            opciones={TIPOS.map((v) => ({ value: v, label: t(`tipo_deposicion_opciones.${v}`) }))}
            valor={tipo}
            onElegir={(v) => {
              setTipo(v)
              if (v === 'pipi') setConsistencia(null)
            }}
            testId="deposicion-tipo"
          />
          {tipo !== null && tipo !== 'pipi' && (
            <Chips
              etiqueta={t('campos.consistencia')}
              opciones={CONSISTENCIAS.map((v) => ({
                value: v,
                label: t(`consistencia_opciones.${v}`),
              }))}
              valor={consistencia}
              onElegir={setConsistencia}
              testId="deposicion-consistencia"
            />
          )}
          <p className="text-muted-foreground text-xs">
            {listo ? t('deposicion.pulsa_cantidad') : t('deposicion.elige_antes')}
          </p>
          <Chips
            etiqueta={t('campos.cantidad')}
            opciones={CANTIDADES.map((v) => ({
              value: v,
              label: t(`cantidad_deposicion_opciones.${v}`),
            }))}
            valor={null}
            onElegir={apuntar}
            disabled={!listo || pending}
            testId="deposicion-cantidad"
          />
        </div>
      )}
    </div>
  )
}
