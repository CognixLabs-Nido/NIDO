'use client'

import { cn } from '@/lib/utils'

/** Botones de un clic con palabra (estado, humor, tipo de biberón, ml…). El elegido va marcado. */
export function Chips<T extends string | number>({
  opciones,
  valor,
  onElegir,
  etiqueta,
  disabled,
  testId,
}: {
  opciones: ReadonlyArray<{ value: T; label: string }>
  valor: T | null
  onElegir: (v: T) => void
  etiqueta: string
  disabled?: boolean
  testId?: string
}) {
  return (
    <div role="group" aria-label={etiqueta} className="flex flex-wrap gap-1.5" data-testid={testId}>
      {opciones.map((o) => {
        const elegido = valor === o.value
        return (
          <button
            key={String(o.value)}
            type="button"
            disabled={disabled}
            aria-pressed={elegido}
            data-testid={testId ? `${testId}-${o.value}` : undefined}
            onClick={() => onElegir(o.value)}
            className={cn(
              'min-h-9 rounded-full border px-3 py-1 text-sm transition-colors',
              'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
              'disabled:cursor-not-allowed disabled:opacity-60',
              elegido
                ? 'border-primary-500 bg-primary-100 text-primary-800 font-medium'
                : 'border-border text-muted-foreground hover:bg-muted/60 hover:text-foreground'
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
