'use client'

import { useTranslations } from 'next-intl'

import { Button } from '@/components/ui/button'

/**
 * La página la sirve el proxy por REWRITE: la dirección es la que se pidió. Recargar la vuelve a pedir
 * entera, pasa otra vez por el proxy y, si Auth (o la lectura) contesta, la persona sigue donde estaba.
 */
export function Reintentar() {
  const t = useTranslations('common.lectura')
  return (
    <Button
      type="button"
      className="h-11 w-full text-base"
      data-testid="no-se-pudo-leer-reintentar"
      onClick={() => window.location.reload()}
    >
      {t('reintentar')}
    </Button>
  )
}
