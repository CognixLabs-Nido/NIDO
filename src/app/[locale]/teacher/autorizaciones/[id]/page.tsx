import { redirect } from 'next/navigation'

import { AutorizacionDetalleView } from '@/features/autorizaciones/components/AutorizacionDetalleView'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { rolDelPersonal } from '@/features/centros/contexto/puertas-de-area'

interface PageProps {
  params: Promise<{ locale: string; id: string }>
}

export default async function TeacherAutorizacionDetallePage({ params }: PageProps) {
  const { locale, id } = await params

  const contexto = await requireContextoCentro(locale)
  const rol = rolDelPersonal(contexto)
  if (!rol) redirect(`/${locale}/forbidden`)
  const { esResponsable } = contexto

  return (
    <AutorizacionDetalleView
      id={id}
      volverHref={`/${locale}/teacher/autorizaciones`}
      esResponsable={esResponsable}
    />
  )
}
