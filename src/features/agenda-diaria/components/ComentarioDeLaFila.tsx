'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { Input } from '@/components/ui/input'

/**
 * El comentario de un momento. Se guarda al salir del campo, con la cantidad marcada: la fila no existe sin ella
 * (la cantidad es NOT NULL), así que hasta marcar una opción el campo está apagado y lo dice.
 */
export function ComentarioDeLaFila({
  valor,
  hayCantidad,
  disabled,
  etiqueta,
  onGuardar,
  testId,
}: {
  valor: string | null
  hayCantidad: boolean
  disabled?: boolean
  etiqueta: string
  onGuardar: (texto: string | null) => void
  testId?: string
}) {
  const t = useTranslations('agenda')
  const [texto, setTexto] = useState(valor ?? '')
  return (
    <Input
      aria-label={etiqueta}
      placeholder={hayCantidad ? t('comentario.placeholder') : t('comentario.antes_marca')}
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => {
        const nuevo = texto.trim() === '' ? null : texto
        if (nuevo !== (valor ?? null)) onGuardar(nuevo)
      }}
      disabled={disabled || !hayCantidad}
      maxLength={500}
      data-testid={testId}
    />
  )
}
