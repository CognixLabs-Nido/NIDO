'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { upsertComida } from '../actions/upsert-comida'
import type { CantidadComida, MomentoComida } from '../schemas/agenda-diaria'
import type { ComidaRow } from '../types'

import { ComentarioDeLaFila } from './ComentarioDeLaFila'
import { EscalaCinco } from './escala/EscalaCinco'
import { useGuardar } from './use-guardar'

export const MOMENTOS: MomentoComida[] = ['desayuno', 'media_manana', 'comida', 'merienda']

interface Props {
  ninoId: string
  fecha: string
  comidas: ComidaRow[]
  diaCerrado: boolean
}

type Valor = { cantidad: CantidadComida; descripcion: string | null }

/**
 * Las cuatro comidas del día, una fila por momento: cinco botones de un clic y el comentario. Una sola fila por
 * niño y momento en la base: marcar otra opción la cambia.
 */
export function SeccionComidas({ ninoId, fecha, comidas, diaCerrado }: Props) {
  const t = useTranslations('agenda')
  const [valores, setValores] = useState<Partial<Record<MomentoComida, Valor>>>(() =>
    Object.fromEntries(
      comidas.map((c) => [c.momento, { cantidad: c.cantidad, descripcion: c.descripcion }])
    )
  )
  const { pending, guardar } = useGuardar()

  function guardarMomento(momento: MomentoComida, valor: Valor) {
    const antes = valores
    setValores({ ...valores, [momento]: valor })
    guardar(
      () => upsertComida(ninoId, fecha, { momento, ...valor }),
      () => setValores(antes)
    )
  }

  return (
    <ul className="space-y-3" aria-busy={pending}>
      {MOMENTOS.map((m) => {
        const v = valores[m]
        const nombre = t(`momento_opciones.${m}`)
        return (
          <li key={m} className="grid gap-2 sm:grid-cols-[8rem_1fr] sm:items-start">
            <span className="text-foreground pt-2 text-sm font-medium">{nombre}</span>
            <div className="space-y-2">
              <EscalaCinco
                tipo="comida"
                valor={v?.cantidad ?? null}
                etiqueta={nombre}
                disabled={diaCerrado}
                onElegir={(cantidad) =>
                  guardarMomento(m, { cantidad, descripcion: v?.descripcion ?? null })
                }
                testId={`comida-${m}`}
              />
              <ComentarioDeLaFila
                valor={v?.descripcion ?? null}
                hayCantidad={Boolean(v)}
                disabled={diaCerrado}
                etiqueta={t('comentario.de', { momento: nombre })}
                onGuardar={(descripcion) =>
                  v && guardarMomento(m, { cantidad: v.cantidad, descripcion })
                }
                testId={`comentario-comida-${m}`}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
