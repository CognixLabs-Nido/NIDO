import { redirect } from 'next/navigation'

import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { anunciaAlCentro } from '@/features/centros/contexto/lo-que-ve-cada-rol'
import { rolDelPersonal } from '@/features/centros/contexto/puertas-de-area'
import { AnuncioComposer } from '@/features/messaging/components/AnuncioComposer'
import { getAulasParaAnuncio } from '@/features/messaging/queries/get-aulas-para-anuncio'

interface PageProps {
  params: Promise<{ locale: string }>
}

export default async function NuevoAnuncioPage({ params }: PageProps) {
  const { locale } = await params

  const contexto = await requireContextoCentro(locale)
  const rol = rolDelPersonal(contexto)
  if (!rol) redirect(`/${locale}/messages`)
  const { centroId } = contexto

  const aulas = await getAulasParaAnuncio(centroId)

  return (
    <AnuncioComposer
      locale={locale}
      centroId={centroId}
      rolEsAdmin={anunciaAlCentro(rol)}
      aulas={aulas}
    />
  )
}
