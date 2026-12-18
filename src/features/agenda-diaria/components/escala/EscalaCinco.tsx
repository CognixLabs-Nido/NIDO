'use client'

import { useTranslations } from 'next-intl'

import { cn } from '@/lib/utils'

import type { CantidadComida, CantidadSueno } from '../../schemas/agenda-diaria'

import { SimboloEscala, type TipoEscala } from './SimboloEscala'

/** Las cinco opciones, en el orden de la pantalla (de menos a más). Los valores son los de la base. */
export const ESCALA_COMIDA: readonly CantidadComida[] = ['nada', 'poco', 'mitad', 'mayoria', 'todo']
export const ESCALA_SUENO: readonly CantidadSueno[] = [
  'nada',
  'poco',
  'media_siesta',
  'casi_toda',
  'toda',
]

type ValorDe<T extends TipoEscala> = T extends 'comida' ? CantidadComida : CantidadSueno

interface Props<T extends TipoEscala> {
  tipo: T
  valor: ValorDe<T> | null
  onElegir: (v: ValorDe<T>) => void
  disabled?: boolean
  /** Nombre del grupo para el lector de pantalla («Desayuno», «Siesta de Lucía»…). */
  etiqueta: string
  /** En el pase: solo el símbolo en la celda; la palabra va en la cabecera de la columna y en el aria-label. */
  soloSimbolo?: boolean
  testId?: string
}

/** Cinco botones de un clic, con símbolo y palabra. El elegido va marcado (`aria-pressed`). */
export function EscalaCinco<T extends TipoEscala>({
  tipo,
  valor,
  onElegir,
  disabled,
  etiqueta,
  soloSimbolo,
  testId,
}: Props<T>) {
  const t = useTranslations('agenda')
  const opciones = (tipo === 'comida' ? ESCALA_COMIDA : ESCALA_SUENO) as readonly ValorDe<T>[]
  return (
    <div role="group" aria-label={etiqueta} className="flex flex-wrap gap-1.5" data-testid={testId}>
      {opciones.map((v, i) => {
        const elegido = valor === v
        const palabra =
          tipo === 'comida'
            ? t(`cantidad_comida_opciones.${v as CantidadComida}`)
            : t(`cantidad_sueno_opciones.${v as CantidadSueno}`)
        return (
          <button
            key={v}
            type="button"
            disabled={disabled}
            aria-pressed={elegido}
            aria-label={soloSimbolo ? palabra : undefined}
            data-testid={testId ? `${testId}-${v}` : undefined}
            onClick={() => onElegir(v)}
            className={cn(
              'flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-1 text-xs font-medium transition-colors',
              'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
              'disabled:cursor-not-allowed disabled:opacity-60',
              elegido
                ? tipo === 'comida'
                  ? 'border-accent-warm-500 bg-accent-warm-100 text-accent-warm-800'
                  : 'border-primary-500 bg-primary-100 text-primary-800'
                : 'border-border text-muted-foreground hover:bg-muted/60 hover:text-foreground bg-transparent'
            )}
          >
            <SimboloEscala tipo={tipo} nivel={i as 0 | 1 | 2 | 3 | 4} className="size-6" />
            {!soloSimbolo && <span>{palabra}</span>}
          </button>
        )
      })}
    </div>
  )
}
