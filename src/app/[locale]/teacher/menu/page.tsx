import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'

import { formatearFechaHumano, hoyMadrid, offsetDias } from '@/features/agenda-diaria/lib/fecha'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { MenuDelDiaWidget } from '@/features/menus/components/MenuDelDiaWidget'

interface PageProps {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ fecha?: string }>
}

const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/

/**
 * El menú de comida en el menú de la profesora (2026-12-16): el menú del centro para un día, con el día
 * anterior y el siguiente. Reutiliza el widget de la familia (`MenuDelDiaWidget`, que lee `menu_del_dia_con_motivo`
 * desde el 2026-12-19): la profesora lo lee por `pertenece_a_centro`. Sin `?fecha=` válida, hoy (hora de Madrid).
 */
export default async function TeacherMenuPage({ params, searchParams }: PageProps) {
  const { locale } = await params
  const { fecha: fechaQuery } = await searchParams
  const t = await getTranslations('teacher.menu')
  const { centroId } = await requireContextoCentro(locale)

  const hoy = hoyMadrid()
  const fecha = fechaQuery && FORMATO_FECHA.test(fechaQuery) ? fechaQuery : hoy
  const base = `/${locale}/teacher/menu`
  const enlace =
    'border-border bg-background hover:bg-muted text-foreground inline-flex h-8 items-center gap-1 rounded-xl border px-3 text-sm font-medium transition-colors'

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-h1 text-foreground">{t('title')}</h1>
        <p className="text-muted-foreground text-sm">{t('subtitle')}</p>
      </header>
      <nav className="flex flex-wrap items-center gap-2" data-testid="menu-dias">
        <Link href={`${base}?fecha=${offsetDias(fecha, -1)}`} className={enlace}>
          <ChevronLeftIcon className="size-4" />
          {t('dia_anterior')}
        </Link>
        <span className="text-foreground px-2 font-medium capitalize" data-testid="menu-fecha">
          {formatearFechaHumano(fecha, locale)}
        </span>
        <Link href={`${base}?fecha=${offsetDias(fecha, 1)}`} className={enlace}>
          {t('dia_siguiente')}
          <ChevronRightIcon className="size-4" />
        </Link>
        {fecha !== hoy && (
          <Link href={base} className={enlace}>
            {t('hoy')}
          </Link>
        )}
      </nav>
      <MenuDelDiaWidget centroId={centroId} fecha={fecha} />
    </div>
  )
}
