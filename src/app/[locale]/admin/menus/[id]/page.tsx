import { notFound, redirect } from 'next/navigation'

import { getCalendarioMes } from '@/features/calendario-centro/queries/get-calendario-mes'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { rolDeDireccion } from '@/features/centros/contexto/puertas-de-area'
import { EditorMenuMensual } from '@/features/menus/components/EditorMenuMensual'
import { getPlantillaMes } from '@/features/menus/queries/get-plantilla-mes'

interface PageProps {
  params: Promise<{ locale: string; id: string }>
}

export default async function AdminMenuEditorPage({ params }: PageProps) {
  const { locale, id } = await params

  const contexto = await requireContextoCentro(locale)
  const rol = rolDeDireccion(contexto)
  if (!rol) redirect(`/${locale}/forbidden`)
  const { centroId } = contexto

  const plantillaConMenus = await getPlantillaMes(id)
  if (!plantillaConMenus) notFound()
  if (plantillaConMenus.plantilla.centro_id !== centroId) redirect(`/${locale}/forbidden`)

  const overridesCalendario = await getCalendarioMes(
    centroId,
    plantillaConMenus.plantilla.anio,
    plantillaConMenus.plantilla.mes
  )

  return (
    <EditorMenuMensual
      plantilla={plantillaConMenus.plantilla}
      menus={plantillaConMenus.menus}
      overridesCalendario={overridesCalendario}
      locale={locale as 'es' | 'en' | 'va'}
      backHref={`/${locale}/admin/menus`}
    />
  )
}
