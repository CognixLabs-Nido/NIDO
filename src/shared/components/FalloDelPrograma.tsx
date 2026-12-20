'use client'

import { BugIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface Props {
  /** `pagina`: la pantalla entera falló; `seccion`: solo esta parte, el resto sigue. */
  alcance: 'pagina' | 'seccion'
  className?: string
}

/**
 * Lo que se ve cuando falla el PROGRAMA y no una lectura (decisiones del 2026-12-20, «un crash no se ve como una
 * lectura fallida» y «los textos de crash, recortados, y «Recargar» en la página»). Un crash no se arregla igual
 * que una lectura caída, así que no lleva el cartel de lectura ni su «Reintentar».
 *
 * La frase no dice que reintentar no sirva: a veces sí (un ChunkLoadError tras un despliegue se arregla
 * recargando). Por eso la PÁGINA lleva «Recargar», que pide la página entera otra vez al servidor
 * (`window.location.reload()`), no vuelve a pintar lo que ya tiene el navegador. «Una parte» no lleva botón: la
 * frase ya dice que lo demás funciona.
 */
export function FalloDelPrograma({ alcance, className }: Props) {
  const t = useTranslations('common.fallo_programa')
  return (
    <div
      role="alert"
      data-testid={alcance === 'pagina' ? 'fallo-programa-pagina' : 'fallo-programa-seccion'}
      className={cn(
        'flex flex-col items-center gap-2 text-center',
        alcance === 'pagina' ? 'px-6 py-16' : 'border-warning-300 rounded-md border px-3 py-4',
        className
      )}
    >
      <BugIcon className="text-muted-foreground size-8" aria-hidden />
      <p className="text-foreground text-sm font-medium">
        {alcance === 'pagina' ? t('pagina') : t('seccion')}
      </p>
      {alcance === 'pagina' && (
        <Button type="button" variant="outline" size="sm" onClick={() => window.location.reload()}>
          {t('recargar')}
        </Button>
      )}
    </div>
  )
}
