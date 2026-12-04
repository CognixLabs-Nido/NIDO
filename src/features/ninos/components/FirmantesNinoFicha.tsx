'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import { fijarFirmantesNino } from '../actions/fijar-firmantes-nino'

type Valor = 'uno' | 'ambos'

/**
 * Quién firma la documentación del niño (decisión de Jose del 2026-12-03): a priori un tutor; Dirección
 * puede pedir los dos, y entonces toda su documentación los pide a los dos. Se enseña lo guardado: el
 * alta lo escribe a la vista («un tutor») y aquí se cambia.
 */
export function FirmantesNinoFicha({
  ninoId,
  ambos,
  soloLectura,
}: {
  ninoId: string
  ambos: boolean
  soloLectura: boolean
}) {
  const t = useTranslations('admin.ninos.firmantes')
  const tErrors = useTranslations()
  const [pending, startTransition] = useTransition()
  const [actual, setActual] = useState<Valor>(ambos ? 'ambos' : 'uno')
  const items: { value: Valor; label: string }[] = [
    { value: 'uno', label: t('uno') },
    { value: 'ambos', label: t('ambos') },
  ]

  function cambiar(nuevo: Valor) {
    if (nuevo === actual) return
    startTransition(async () => {
      const r = await fijarFirmantesNino({ ninoId, ambos: nuevo === 'ambos' })
      if (!r.success) {
        toast.error(tErrors(r.error))
        return
      }
      setActual(nuevo)
      toast.success(t('guardado'))
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-foreground font-medium">{t('etiqueta')}</p>
        <p className="text-muted-foreground text-xs">{t('hint')}</p>
      </div>
      <Select items={items} value={actual} onValueChange={(v) => cambiar(v as Valor)}>
        <SelectTrigger
          size="sm"
          className="w-56"
          disabled={pending || soloLectura}
          aria-label={t('etiqueta')}
          data-testid="firmantes-nino"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
