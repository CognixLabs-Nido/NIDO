'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'

import { activarCurso } from '../actions/activar-curso'
import { ERROR_CAMBIAR_ACTIVO, hrefPasarDeCurso } from '../lib/pasar-de-curso'

export function ActivarCursoButton({ cursoId, disabled }: { cursoId: string; disabled?: boolean }) {
  const t = useTranslations('admin.cursos')
  const tErrors = useTranslations()
  const locale = useLocale()
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          const r = await activarCurso(cursoId)
          if (r.success) {
            toast.success(t('activated'))
            return
          }
          toast.error(tErrors(r.error))
          // Otro curso ya está activo (otra persona lo activó con esta pantalla abierta): cambiar de curso es pasar
          // de curso, y se la lleva ahí con este curso.
          if (r.error === ERROR_CAMBIAR_ACTIVO) router.push(hrefPasarDeCurso(locale, cursoId))
        })
      }
    >
      {pending ? t('activating') : t('activar')}
    </Button>
  )
}
