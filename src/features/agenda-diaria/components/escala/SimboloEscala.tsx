/**
 * El símbolo de cada opción de la escala de cinco: un plato que se va llenando (comida) o una luna que se va
 * llenando (siesta). Nivel 0 = vacío, 4 = lleno. Decorativo: la palabra va siempre al lado (aria-hidden).
 */
export type TipoEscala = 'comida' | 'sueno'

const FRACCION = [0, 0.25, 0.5, 0.75, 1] as const

/** Sector circular de centro (12,12) y radio r, desde las 12 en punto, en el sentido de las agujas. */
function sector(r: number, fraccion: number): string {
  if (fraccion <= 0) return ''
  if (fraccion >= 1) return `M12 ${12 - r} A${r} ${r} 0 1 1 11.99 ${12 - r} Z`
  const ang = fraccion * 2 * Math.PI
  const x = 12 + r * Math.sin(ang)
  const y = 12 - r * Math.cos(ang)
  const grande = fraccion > 0.5 ? 1 : 0
  return `M12 12 L12 ${12 - r} A${r} ${r} 0 ${grande} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`
}

export function SimboloEscala({
  tipo,
  nivel,
  className,
}: {
  tipo: TipoEscala
  nivel: 0 | 1 | 2 | 3 | 4
  className?: string
}) {
  const f = FRACCION[nivel]
  if (tipo === 'comida') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle
          cx="12"
          cy="12"
          r="7.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          opacity="0.5"
        />
        {f > 0 && <path d={sector(7.5, f)} fill="currentColor" />}
      </svg>
    )
  }
  // La luna: el cuerpo se rellena de abajo arriba; la sombra de la media luna va encima.
  const alto = 20 * f
  const id = `luna-${nivel}`
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={id}>
          <path d="M15.5 2.5a9.5 9.5 0 1 0 6 16.8A8 8 0 0 1 15.5 2.5Z" />
        </clipPath>
      </defs>
      {alto > 0 && (
        <rect
          x="0"
          y={22 - alto}
          width="24"
          height={alto}
          fill="currentColor"
          clipPath={`url(#${id})`}
        />
      )}
      <path
        d="M15.5 2.5a9.5 9.5 0 1 0 6 16.8A8 8 0 0 1 15.5 2.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  )
}
