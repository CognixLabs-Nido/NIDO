import { ChevronLeftIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { SiestaCliente } from '@/features/agenda-diaria/components/SiestaCliente'
import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'
import { getSiesta } from '@/features/agenda-diaria/queries/get-siesta'
import { rolDelPersonalDelAula } from '@/features/aulas/lib/tarjetas-del-aula'
import { getAulaById } from '@/features/aulas/queries/get-aulas'
import { AvisoCentroDistinto } from '@/features/centros/components/AvisoCentroDistinto'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { logger } from '@/shared/lib/logger'

interface PageProps {
  params: Promise<{ locale: string; id: string }>
  searchParams: Promise<{ fecha?: string }>
}

/** Siesta del aula (decisión del 2026-12-19): todos los niños, sin pestañas ni menú. */
export default async function TeacherSiestaPage({ params, searchParams }: PageProps) {
  const { locale, id } = await params
  const { fecha: fechaQ } = await searchParams
  const t = await getTranslations('agenda.siesta')

  const aula = await getAulaById(id)
  if (!aula) notFound()
  // Sin rol de personal en el centro del aula, la página no se sirve (decisiones del 2026-12-18).
  const rol = rolDelPersonalDelAula(await contextoEnCentro(aula.centro_id))
  if (!rol) redirect(`/${locale}/forbidden`)

  const fecha = fechaQ && /^\d{4}-\d{2}-\d{2}$/.test(fechaQ) ? fechaQ : hoyMadrid()

  // Si no se pudo leer, no se ofrece apuntar: sobre filas en blanco, un clic pisaría lo apuntado, y sin las alertas
  // se pintaría «sin alergia». Se dice, y se recarga.
  let estado: Awaited<ReturnType<typeof getSiesta>> | null = null
  try {
    estado = await getSiesta(id, fecha)
  } catch (e) {
    logger.warn('siesta sin leer', e instanceof Error ? e.message : 'desconocido')
  }

  return (
    <div className="space-y-6">
      <AvisoCentroDistinto centroRegistroId={aula.centro_id} />
      <Link
        href={`/${locale}/teacher/aula/${id}`}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium"
      >
        <ChevronLeftIcon className="size-4" />
        {aula.nombre}
      </Link>
      {estado ? (
        <SiestaCliente aulaId={id} fecha={fecha} locale={locale} estado={estado} />
      ) : (
        <p className="text-destructive text-sm" role="alert" data-testid="siesta-no-leido">
          {t('no_leido')}
        </p>
      )}
    </div>
  )
}
