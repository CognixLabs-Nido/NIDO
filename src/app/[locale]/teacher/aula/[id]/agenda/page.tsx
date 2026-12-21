import { ChevronLeftIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { rolDelPersonalDelAula } from '@/features/aulas/lib/tarjetas-del-aula'
import { getAulaById } from '@/features/aulas/queries/get-aulas'
import { AgendaAulaCliente } from '@/features/agenda-diaria/components/AgendaAulaCliente'
import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'
import { getAgendasAulaDelDia } from '@/features/agenda-diaria/queries/get-agendas-aula-del-dia'
import { AvisoCentroDistinto } from '@/features/centros/components/AvisoCentroDistinto'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { agendaDelAulaLeeVinculos } from '@/features/centros/contexto/lo-que-ve-cada-rol'
import {
  getVinculosTutoresAula,
  type VinculoTutorMin,
} from '@/features/messaging/queries/get-vinculos-tutores-aula'
import { NoSePudoLeer } from '@/shared/components/NoSePudoLeer'
import { oNoLeido } from '@/shared/lib/en-seccion'

interface PageProps {
  params: Promise<{ id: string; locale: string }>
  searchParams: Promise<{ fecha?: string }>
}

/**
 * La agenda diaria del aula: un niño por fila, y en cada uno su agenda entera, donde la profesora apunta y comenta y
 * que es lo que ve la familia. Es la primera tarjeta del aula (decisión del 2026-12-19); hasta entonces iba debajo de
 * las tarjetas, en la pantalla del aula.
 */
export default async function TeacherAgendaAulaPage({ params, searchParams }: PageProps) {
  const { id, locale } = await params
  const { fecha: fechaQuery } = await searchParams
  const tTarjetas = await getTranslations('teacher.aula.tarjetas')

  const aula = await getAulaById(id)
  if (!aula) notFound()
  // Sin rol de personal en el centro del aula, la página no se sirve (decisiones del 2026-12-18).
  const rol = rolDelPersonalDelAula(await contextoEnCentro(aula.centro_id))
  if (!rol) redirect(`/${locale}/forbidden`)

  // Default: hoy hora Madrid. Si llega ?fecha=YYYY-MM-DD válida, la usamos; un valor inválido cae a hoy.
  const fecha = fechaQuery && /^\d{4}-\d{2}-\d{2}$/.test(fechaQuery) ? fechaQuery : hoyMadrid()

  // F5B-#33: la usan profe y admin (admin reusa la ruta: no hay /admin/aula/[id] paralelo). El rol decide qué pinta
  // NinoAgendaCard en «Escribir a la familia»: profe, el enlace al redirector /messages/nino/<id>; admin, el selector
  // de tutor. Los vínculos solo se leen para admin (es presentación, no seguridad: la barrera es la RLS). En paralelo
  // con la agenda. Censo C (2026-11-25): los vínculos son secundarios; si no se leen, se dice aquí y la agenda sigue.
  const [resumenes, vinculosPorNino]: [
    Awaited<ReturnType<typeof getAgendasAulaDelDia>>,
    Map<string, VinculoTutorMin[]> | null | undefined,
  ] = await Promise.all([
    getAgendasAulaDelDia(id, fecha),
    agendaDelAulaLeeVinculos(rol)
      ? oNoLeido(getVinculosTutoresAula(id), 'agenda del aula: vínculos')
      : Promise.resolve(undefined),
  ])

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
      <h1 className="text-h2 text-foreground">{tTarjetas('agenda')}</h1>
      {vinculosPorNino === null && <NoSePudoLeer alcance="seccion" />}
      <AgendaAulaCliente
        aulaId={id}
        locale={locale}
        fecha={fecha}
        resumenes={resumenes}
        rol={rol}
        vinculosPorNino={vinculosPorNino ?? undefined}
      />
    </div>
  )
}
