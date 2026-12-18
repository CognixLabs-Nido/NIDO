import { ChevronLeftIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'
import { rolDelPersonalDelAula } from '@/features/aulas/lib/tarjetas-del-aula'
import { getAulaById } from '@/features/aulas/queries/get-aulas'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { PaseServiciosCliente } from '@/features/parte-servicio/components/PaseServiciosCliente'
import { leerPaseServiciosAula } from '@/features/parte-servicio/lib/leer-pase-servicios'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

interface PageProps {
  params: Promise<{ id: string; locale: string }>
  searchParams: Promise<{ fecha?: string }>
}

/**
 * El parte de servicios de UN aula (2026-12-18). La consulta trae solo los niños del aula
 * (`listado_pase_servicios_aula`), con la puerta del pase del centro: Dirección o cualquier profe del centro del aula.
 */
export default async function TeacherAulaServiciosPage({ params, searchParams }: PageProps) {
  const { id, locale } = await params
  const { fecha: fechaQuery } = await searchParams
  const t = await getTranslations('teacher.aula')
  const tServicio = await getTranslations('parte_servicio')

  const aula = await getAulaById(id)
  if (!aula) notFound()
  const rol = rolDelPersonalDelAula(await contextoEnCentro(aula.centro_id))
  if (!rol) redirect(`/${locale}/forbidden`)

  const fecha = fechaQuery && /^\d{4}-\d{2}-\d{2}$/.test(fechaQuery) ? fechaQuery : hoyMadrid()
  let filas: Awaited<ReturnType<typeof leerPaseServiciosAula>>
  try {
    filas = await leerPaseServiciosAula(await createClient(), id, aula.centro_id, fecha)
  } catch (e) {
    // Una lista vacía diría «no hay niños» y el parte se guardaría sobre ella: no se pinta.
    throw new LecturaFallida('aula: pase de servicios', e instanceof Error ? e : null)
  }

  return (
    <div className="space-y-6">
      <Link
        href={`/${locale}/teacher/aula/${id}`}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium"
      >
        <ChevronLeftIcon className="size-4" />
        {aula.nombre}
      </Link>
      <header className="space-y-1">
        <h1 className="text-h1 text-foreground">{tServicio('title')}</h1>
        <p className="text-muted-foreground text-sm">{t('servicios.subtitle')}</p>
      </header>
      <PaseServiciosCliente
        key={fecha}
        centroId={aula.centro_id}
        locale={locale}
        fecha={fecha}
        filas={filas}
        aulaInicial={id}
      />
    </div>
  )
}
