import { redirect } from 'next/navigation'

import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { listasParaCrear } from '@/features/centros/contexto/lo-que-ve-cada-rol'
import { rolDeComunicaciones } from '@/features/centros/contexto/puertas-de-area'
import { RecordatoriosView } from '@/features/recordatorios/components/RecordatoriosView'
import { destinosParaRol } from '@/features/recordatorios/lib/form-helpers'
import { getAulasParaRecordatorios } from '@/features/recordatorios/queries/get-aulas-para-recordatorios'
import { getNinosParaRecordatorios } from '@/features/recordatorios/queries/get-ninos-para-recordatorios'
import { getProfesParaRecordatorios } from '@/features/recordatorios/queries/get-profes-para-recordatorios'
import {
  getRecordatoriosCompletadosDeUsuario,
  getRecordatoriosPendientesDeUsuario,
} from '@/features/recordatorios/queries/get-recordatorios-usuario'
import { createClient } from '@/lib/supabase/server'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

interface PageProps {
  params: Promise<{ locale: string }>
}

export default async function RemindersPage({ params }: PageProps) {
  const { locale } = await params

  const contexto = await requireContextoCentro(locale)
  const rol = rolDeComunicaciones(contexto)
  if (!rol) redirect(`/${locale}/forbidden`)
  const { centroId } = contexto
  // F6-C: los 4 roles acceden a /reminders. admin/profe CREAN y reciben;
  // tutor_legal/autorizado SOLO reciben (sin botón crear → ver RecordatoriosView).

  const supabase = await createClient()
  const userData = { user: await usuarioOLanza(supabase, 'app/reminders/page') }
  const userId = userData.user?.id
  if (!userId) redirect(`/${locale}/login`)

  // El form (creación) es solo para staff. Los pickers (aulas/profes) solo se
  // cargan para quien puede usarlos.
  const listas = listasParaCrear(rol)

  const [pendientes, completados, ninos, aulas, profes] = await Promise.all([
    getRecordatoriosPendientesDeUsuario(centroId),
    getRecordatoriosCompletadosDeUsuario(centroId),
    listas.ninos ? getNinosParaRecordatorios(centroId) : Promise.resolve([]),
    listas.aulas ? getAulasParaRecordatorios(listas.aulas, centroId) : Promise.resolve([]),
    listas.profes ? getProfesParaRecordatorios(centroId) : Promise.resolve([]),
  ])

  return (
    <RecordatoriosView
      locale={locale}
      centroId={centroId}
      userId={userId}
      destinos={destinosParaRol(rol)}
      ninos={ninos}
      aulas={aulas}
      profes={profes}
      pendientes={pendientes}
      completados={completados}
    />
  )
}
