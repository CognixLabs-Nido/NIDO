'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

import { upsertBiberon } from '../actions/upsert-biberon'
import { horaMadrid } from '../lib/fecha'
import { esAnulado, type TipoBiberon } from '../schemas/agenda-diaria'
import type { BiberonRow } from '../types'

import { BotonMarcarErroneo } from './BotonMarcarErroneo'
import { Chips } from './Chips'
import { useGuardar } from './use-guardar'

interface Props {
  ninoId: string
  fecha: string
  biberones: BiberonRow[]
  diaCerrado: boolean
}

const TIPOS: TipoBiberon[] = ['materna', 'formula', 'agua', 'infusion', 'zumo']
const ML_RAPIDOS = [60, 90, 120, 150, 180, 210, 240] as const

/**
 * Los biberones del día. Se elige el tipo y si se lo ha tomado entero (sin valor por defecto: lo dice la profe,
 * forma (d)), y el clic en los ml lo apunta a la hora de ahora. Un biberón mal apuntado se anula, como siempre.
 */
export function SeccionBiberones({ ninoId, fecha, biberones, diaCerrado }: Props) {
  const t = useTranslations('agenda')
  const [tipo, setTipo] = useState<TipoBiberon | null>(null)
  const [entero, setEntero] = useState<boolean | null>(null)
  const [otraMl, setOtraMl] = useState('')
  const [nuevos, setNuevos] = useState<BiberonRow[]>([])
  const { pending, guardar } = useGuardar()
  const listo = tipo !== null && entero !== null && !diaCerrado

  const lista = [...biberones, ...nuevos.filter((n) => !biberones.some((b) => b.id === n.id))].sort(
    (a, b) => a.hora.localeCompare(b.hora)
  )

  function apuntar(ml: number) {
    if (tipo === null || entero === null) return
    const hora = horaMadrid()
    const input = { hora, cantidad_ml: ml, tipo, tomado_completo: entero, observaciones: null }
    guardar(async () => {
      const r = await upsertBiberon(ninoId, fecha, input)
      if (r.success) {
        setNuevos((prev) => [
          ...prev,
          {
            id: r.data.id,
            agenda_id: '',
            hora,
            cantidad_ml: ml,
            tipo,
            tomado_completo: entero,
            observaciones: null,
            updated_at: '',
          },
        ])
        setOtraMl('')
      }
      return r
    })
  }

  return (
    <div className="space-y-3" aria-busy={pending}>
      {lista.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('sin_registros')}</p>
      ) : (
        <ul className="space-y-1.5">
          {lista.map((b) => {
            const anulado = esAnulado(b.observaciones)
            return (
              <li
                key={b.id}
                className={cn(
                  'border-border/60 flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm',
                  anulado && 'opacity-50'
                )}
              >
                {anulado && <Badge variant="secondary">{t('estado.anulado')}</Badge>}
                <span className="font-mono text-xs">{b.hora.slice(0, 5)}</span>
                <Badge variant="info">{t(`tipo_biberon_opciones.${b.tipo}`)}</Badge>
                <span className={cn(anulado && 'line-through')}>{b.cantidad_ml} ml</span>
                <span className="text-muted-foreground text-xs">
                  {t(`tomado_completo_opciones.${b.tomado_completo ? 'si' : 'no'}`)}
                </span>
                {!diaCerrado && !anulado && (
                  <div className="ml-auto">
                    <BotonMarcarErroneo tabla="biberones" id={b.id} />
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
            opciones={TIPOS.map((v) => ({ value: v, label: t(`tipo_biberon_opciones.${v}`) }))}
            valor={tipo}
            onElegir={setTipo}
            testId="biberon-tipo"
          />
          <Chips
            etiqueta={t('campos.tomado_completo')}
            opciones={[
              { value: 'si' as const, label: t('tomado_completo_opciones.si') },
              { value: 'no' as const, label: t('tomado_completo_opciones.no') },
            ]}
            valor={entero === null ? null : entero ? 'si' : 'no'}
            onElegir={(v) => setEntero(v === 'si')}
            testId="biberon-entero"
          />
          <p className="text-muted-foreground text-xs">
            {listo ? t('biberon.pulsa_ml') : t('biberon.elige_antes')}
          </p>
          <div className="flex flex-wrap items-end gap-1.5">
            <Chips
              etiqueta={t('campos.cantidad_ml')}
              opciones={ML_RAPIDOS.map((ml) => ({ value: ml, label: `${ml} ml` }))}
              valor={null}
              onElegir={apuntar}
              disabled={!listo || pending}
              testId="biberon-ml"
            />
            <div className="flex items-end gap-1.5">
              <div className="space-y-1">
                <Label className="text-xs" htmlFor={`biberon-otra-${ninoId}`}>
                  {t('biberon.otra_cantidad')}
                </Label>
                <Input
                  id={`biberon-otra-${ninoId}`}
                  type="number"
                  min={0}
                  max={500}
                  className="w-24"
                  value={otraMl}
                  onChange={(e) => setOtraMl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && otraMl !== '') apuntar(Number(otraMl))
                  }}
                  disabled={!listo || pending}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
