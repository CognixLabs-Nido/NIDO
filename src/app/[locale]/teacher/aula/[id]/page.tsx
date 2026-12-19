import {
  ChevronLeftIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  FileSignatureIcon,
  ImagePlusIcon,
  MoonIcon,
  NotebookPenIcon,
  UsersRoundIcon,
  UtensilsIcon,
} from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { Card, CardContent } from '@/components/ui/card'
import {
  puedeVerFamiliasDelAula,
  rolDelPersonalDelAula,
  tarjetasDelAula,
} from '@/features/aulas/lib/tarjetas-del-aula'
import { getAulaById } from '@/features/aulas/queries/get-aulas'
import { AvisoCentroDistinto } from '@/features/centros/components/AvisoCentroDistinto'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { NuevoRecordatorioContextual } from '@/features/recordatorios/components/NuevoRecordatorioContextual'
import { createClient } from '@/lib/supabase/server'

interface PageProps {
  params: Promise<{ id: string; locale: string }>
}

export default async function TeacherAulaPage({ params }: PageProps) {
  const { id, locale } = await params
  const tNav = await getTranslations('teacher.nav')
  const tTarjetas = await getTranslations('teacher.aula.tarjetas')

  const aula = await getAulaById(id)
  if (!aula) notFound()

  // El rol es el del CENTRO DEL AULA (decisión de Jose: la página se ve aunque no sea el centro
  // activo; la cabecera lo avisa con `AvisoCentroDistinto`). Sin rol de personal en ese centro, la página no se
  // sirve (decisión del 2026-12-18): antes se le trataba como 'profe'.
  const rol = rolDelPersonalDelAula(await contextoEnCentro(aula.centro_id))
  if (!rol) redirect(`/${locale}/forbidden`)

  // La tarjeta Familias, solo a quien la base deja leerlas (`familias_del_aula`): asignación viva en esta aula, en
  // cualquier categoría, o Dirección del centro. Otra profesora del centro no la ve. Si la pregunta falla, no es «no».
  const puedeVerFamilias = await puedeVerFamiliasDelAula(await createClient(), rol, id)
  const ICONOS = {
    agenda: NotebookPenIcon,
    asistencia: ClipboardCheckIcon,
    comedor: UtensilsIcon,
    siesta: MoonIcon,
    servicios: ClipboardListIcon,
    familias: UsersRoundIcon,
    autorizaciones: FileSignatureIcon,
    fotos: ImagePlusIcon,
  } as const
  const tarjetas = tarjetasDelAula(`/${locale}/teacher/aula/${id}`, puedeVerFamilias).map((t) => ({
    ...t,
    Icono: ICONOS[t.clave],
  }))

  return (
    <div className="space-y-6">
      <AvisoCentroDistinto centroRegistroId={aula.centro_id} />
      <Link
        href={`/${locale}/teacher`}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium"
      >
        <ChevronLeftIcon className="size-4" />
        {tNav('dashboard')}
      </Link>
      <header className="space-y-2">
        <h1 className="text-h1 text-foreground">{aula.nombre}</h1>
        {/* F6-C-3: recordatorio "a las familias de esta aula", con destino + aula preseleccionados. Solo staff
            (admin/profe) crea. Es un botón, no una tarjeta (2026-12-18).
            OJO: esta condición YA NO PUEDE SER FALSA. Desde la puerta de arriba (rolDelPersonalDelAula, 2026-12-18)
            `rol` solo es 'admin' o 'profe', así que el botón sale siempre que la página se sirve. No decide nada: se
            quita en el PR del censo de las decisiones de acceso escritas en las páginas (no en este). */}
        {(rol === 'admin' || rol === 'profe') && (
          <div className="pt-2">
            <NuevoRecordatorioContextual
              locale={locale}
              rol={rol}
              centroId={aula.centro_id}
              preset={{ destinatario: 'familias_aula', aula_id: id }}
            />
          </div>
        )}
      </header>

      {/* Las tarjetas del aula, en este orden y sin contadores (decisiones del 2026-12-18 y del 2026-12-19: la agenda
          es la primera y tiene su pantalla). */}
      <nav className="grid grid-cols-2 gap-3 md:grid-cols-3" aria-label={aula.nombre}>
        {tarjetas.map(({ clave, href, Icono }) => (
          <Link
            key={clave}
            href={href}
            data-testid={`tarjeta-aula-${clave}`}
            className="focus-visible:ring-ring rounded-2xl focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <Card className="hover:border-accent-warm-200 h-full transition hover:shadow-lg">
              <CardContent className="flex items-center gap-3">
                <div className="bg-accent-warm-100 text-accent-warm-700 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                  <Icono className="size-5" strokeWidth={2.5} />
                </div>
                <span className="text-foreground font-semibold">{tTarjetas(clave)}</span>
              </CardContent>
            </Card>
          </Link>
        ))}
      </nav>
    </div>
  )
}
