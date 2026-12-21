import { redirect } from 'next/navigation'

import { AgendaView } from '@/features/agenda/components/AgendaView'
import { rangoDeVista, ymd } from '@/features/agenda/lib/fechas'
import { getCitasRango } from '@/features/agenda/queries/get-citas-rango'
import { getPreferenciaVistaAgenda } from '@/features/agenda/queries/get-preferencia-vista'
import type { VistaAgenda } from '@/features/agenda/types'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { listasParaCrear } from '@/features/centros/contexto/lo-que-ve-cada-rol'
import { rolDeComunicaciones } from '@/features/centros/contexto/puertas-de-area'
import { getAulasParaRecordatorios } from '@/features/recordatorios/queries/get-aulas-para-recordatorios'
import { getNinosParaRecordatorios } from '@/features/recordatorios/queries/get-ninos-para-recordatorios'
import { getProfesParaRecordatorios } from '@/features/recordatorios/queries/get-profes-para-recordatorios'

interface PageProps {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ vista?: string; fecha?: string }>
}

function esVista(v: string | undefined): v is VistaAgenda {
  return v === 'dia' || v === 'semana' || v === 'mes'
}

const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/

export default async function AgendaPage({ params, searchParams }: PageProps) {
  const { locale } = await params
  const sp = await searchParams

  const contexto = await requireContextoCentro(locale)
  const rol = rolDeComunicaciones(contexto)
  if (!rol) redirect(`/${locale}/forbidden`)
  const { centroId } = contexto
  const listas = listasParaCrear(rol)

  const vista: VistaAgenda = esVista(sp.vista) ? sp.vista : await getPreferenciaVistaAgenda()
  const fecha = sp.fecha && FORMATO_FECHA.test(sp.fecha) ? sp.fecha : ymd(new Date())

  const { desde, hasta } = rangoDeVista(vista, fecha)

  const [citas, ninos, aulas, profes] = await Promise.all([
    getCitasRango(centroId, desde, hasta),
    listas.ninos ? getNinosParaRecordatorios(centroId) : Promise.resolve([]),
    listas.aulas ? getAulasParaRecordatorios(listas.aulas, centroId) : Promise.resolve([]),
    listas.profes ? getProfesParaRecordatorios(centroId) : Promise.resolve([]),
  ])

  return (
    <AgendaView
      locale={locale}
      centroId={centroId}
      rol={rol}
      vista={vista}
      fecha={fecha}
      citas={citas}
      ninos={ninos}
      aulas={aulas}
      profes={profes}
    />
  )
}
