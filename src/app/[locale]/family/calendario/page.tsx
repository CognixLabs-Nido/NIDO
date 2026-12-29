import { CalendarDaysIcon } from 'lucide-react'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { LeyendaTiposDia } from '@/features/calendario-centro/components/LeyendaTiposDia'
import { getCalendarioMes } from '@/features/calendario-centro/queries/get-calendario-mes'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { alcanceComoFamilia, esDeSuFamilia } from '@/features/centros/contexto/alcance-como-familia'
import { rolDeFamilia } from '@/features/centros/contexto/puertas-de-area'
import { CalendarioConEventos } from '@/features/eventos/components/CalendarioConEventos'
import { getEventosMes } from '@/features/eventos/queries/get-eventos-mes'

interface PageProps {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ anio?: string; mes?: string }>
}

function hoyMadrid(): { anio: number; mes: number } {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
  })
  const parts = fmt.formatToParts(new Date())
  return {
    anio: Number(parts.find((p) => p.type === 'year')!.value),
    mes: Number(parts.find((p) => p.type === 'month')!.value),
  }
}

export default async function FamilyCalendarioPage({ params, searchParams }: PageProps) {
  const { locale } = await params
  const { anio: anioQ, mes: mesQ } = await searchParams
  const t = await getTranslations('calendario')

  const contexto = await requireContextoCentro(locale)
  const rol = rolDeFamilia(contexto)
  if (!rol) redirect(`/${locale}/forbidden`)
  const { centroId } = contexto

  const hoy = hoyMadrid()
  const anioNum = anioQ && /^\d{4}$/.test(anioQ) ? Number(anioQ) : hoy.anio
  const mesNum =
    mesQ && /^\d{1,2}$/.test(mesQ) && Number(mesQ) >= 1 && Number(mesQ) <= 12
      ? Number(mesQ)
      : hoy.mes

  const [overrides, todos, alcance] = await Promise.all([
    getCalendarioMes(centroId, anioNum, mesNum),
    getEventosMes(centroId, anioNum, mesNum),
    alcanceComoFamilia(centroId),
  ])
  // Con el perfil de familia de alguien del personal, la RLS le da también los eventos de su aula y de sus alumnos:
  // solo los de su familia (decisión del 2026-12-28). Para una familia, todos los que ya veía.
  const eventos = todos.filter((e) => esDeSuFamilia(alcance, e))

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-h1 text-foreground flex items-center gap-2">
          <CalendarDaysIcon className="text-primary-600 size-7" />
          {t('title')}
        </h1>
        <p className="text-muted-foreground text-sm">{t('vista_solo_lectura')}</p>
      </header>

      <CalendarioConEventos
        mesInicial={mesNum}
        anioInicial={anioNum}
        overrides={overrides}
        eventos={eventos}
        locale={locale as 'es' | 'en' | 'va'}
        esAdmin={false}
        esFamilia
        centroId={centroId}
      />

      <LeyendaTiposDia />
    </div>
  )
}
