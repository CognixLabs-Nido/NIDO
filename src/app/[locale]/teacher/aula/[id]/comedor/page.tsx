import { ChevronLeftIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { ComedorCliente } from '@/features/agenda-diaria/components/ComedorCliente'
import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'
import { MOMENTOS_COMEDOR } from '@/features/agenda-diaria/lib/momentos-comedor'
import { getComedor } from '@/features/agenda-diaria/queries/get-comedor'
import type { MomentoComida } from '@/features/agenda-diaria/schemas/agenda-diaria'
import { rolDelPersonalDelAula } from '@/features/aulas/lib/tarjetas-del-aula'
import { getAulaById } from '@/features/aulas/queries/get-aulas'
import { AvisoCentroDistinto } from '@/features/centros/components/AvisoCentroDistinto'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { logger } from '@/shared/lib/logger'

interface PageProps {
  params: Promise<{ locale: string; id: string }>
  searchParams: Promise<{ fecha?: string; momento?: string }>
}

/** Comedor del aula (decisión del 2026-12-19): desayuno, media mañana, comida y merienda, con el menú arriba. */
export default async function TeacherComedorPage({ params, searchParams }: PageProps) {
  const { locale, id } = await params
  const { fecha: fechaQ, momento: momentoQ } = await searchParams
  const t = await getTranslations('agenda.comedor')

  const aula = await getAulaById(id)
  if (!aula) notFound()
  // Sin rol de personal en el centro del aula, la página no se sirve (decisiones del 2026-12-18).
  const rol = rolDelPersonalDelAula(await contextoEnCentro(aula.centro_id))
  if (!rol) redirect(`/${locale}/forbidden`)

  const fecha = fechaQ && /^\d{4}-\d{2}-\d{2}$/.test(fechaQ) ? fechaQ : hoyMadrid()
  const momento: MomentoComida =
    momentoQ && (MOMENTOS_COMEDOR as readonly string[]).includes(momentoQ)
      ? (momentoQ as MomentoComida)
      : 'comida'

  // Si no se pudo leer, no se ofrece apuntar: sobre filas en blanco, un clic pisaría lo apuntado, y sin las alertas
  // se pintaría «sin alergia». Se dice, y se recarga.
  let estado: Awaited<ReturnType<typeof getComedor>> | null = null
  try {
    estado = await getComedor(id, fecha)
  } catch (e) {
    logger.warn('comedor sin leer', e instanceof Error ? e.message : 'desconocido')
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
        <ComedorCliente
          aulaId={id}
          fecha={fecha}
          locale={locale}
          momentoInicial={momento}
          estado={estado}
        />
      ) : (
        <p className="text-destructive text-sm" role="alert" data-testid="comedor-no-leido">
          {t('no_leido')}
        </p>
      )}
    </div>
  )
}
