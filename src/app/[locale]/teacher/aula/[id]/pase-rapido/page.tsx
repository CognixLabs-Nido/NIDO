import { ChevronLeftIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { PaseRapidoCliente } from '@/features/agenda-diaria/components/PaseRapidoCliente'
import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'
import { PESTANAS_PASE, type PestanaPase } from '@/features/agenda-diaria/lib/pestanas-pase'
import { getPaseRapido } from '@/features/agenda-diaria/queries/get-pase-rapido'
import { rolDelPersonalDelAula } from '@/features/aulas/lib/tarjetas-del-aula'
import { getAulaById } from '@/features/aulas/queries/get-aulas'
import { AvisoCentroDistinto } from '@/features/centros/components/AvisoCentroDistinto'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { logger } from '@/shared/lib/logger'

interface PageProps {
  params: Promise<{ locale: string; id: string }>
  searchParams: Promise<{ fecha?: string; momento?: string }>
}

/**
 * El pase rápido del aula (decisión 7 del 2026-12-18: la tarjeta «Comida» pasa a «Pase rápido», con los cuatro
 * momentos y la siesta dentro). Sustituye a la página de comida.
 */
export default async function TeacherPaseRapidoPage({ params, searchParams }: PageProps) {
  const { locale, id } = await params
  const { fecha: fechaQ, momento: momentoQ } = await searchParams
  const t = await getTranslations('agenda.pase_rapido')

  const aula = await getAulaById(id)
  if (!aula) notFound()
  // Sin rol de personal en el centro del aula, la página no se sirve (decisiones del 2026-12-18).
  const rol = rolDelPersonalDelAula(await contextoEnCentro(aula.centro_id))
  if (!rol) redirect(`/${locale}/forbidden`)

  const fecha = fechaQ && /^\d{4}-\d{2}-\d{2}$/.test(fechaQ) ? fechaQ : hoyMadrid()
  const pestana: PestanaPase =
    momentoQ && (PESTANAS_PASE as readonly string[]).includes(momentoQ)
      ? (momentoQ as PestanaPase)
      : 'comida'

  // Si no se pudo leer, no se ofrece el pase: sobre filas en blanco, un clic pisaría lo apuntado, y sin las alertas
  // se pintaría «sin alergia». Se dice, y se recarga.
  let estado: Awaited<ReturnType<typeof getPaseRapido>> | null = null
  try {
    estado = await getPaseRapido(id, fecha)
  } catch (e) {
    logger.warn('pase rápido sin leer', e instanceof Error ? e.message : 'desconocido')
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
        <PaseRapidoCliente
          aulaId={id}
          fecha={fecha}
          locale={locale}
          pestanaInicial={pestana}
          estado={estado}
        />
      ) : (
        <p className="text-destructive text-sm" role="alert" data-testid="pase-rapido-no-leido">
          {t('no_leido')}
        </p>
      )}
    </div>
  )
}
