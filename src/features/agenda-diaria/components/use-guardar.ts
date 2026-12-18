'use client'

import { useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

import type { ActionResult } from '../types'

/**
 * Una sola forma de guardar en toda la agenda (decisión del 2026-12-18): cada clic guarda. Si la base dice que no,
 * se avisa y quien llama vuelve a lo que había (`alFallar`); nunca se deja marcado lo que no se guardó.
 */
export function useGuardar() {
  const tErrors = useTranslations()
  const [pending, startTransition] = useTransition()
  function guardar<T>(accion: () => Promise<ActionResult<T>>, alFallar?: () => void) {
    startTransition(async () => {
      const r = await accion()
      if (!r.success) {
        alFallar?.()
        toast.error(tErrors(r.error))
      }
    })
  }
  return { pending, guardar }
}
