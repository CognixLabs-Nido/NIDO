import {
  ChevronLeftIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  FileSignatureIcon,
  ImagePlusIcon,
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
import { AgendaAulaCliente } from '@/features/agenda-diaria/components/AgendaAulaCliente'
import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'
import { getAgendasAulaDelDia } from '@/features/agenda-diaria/queries/get-agendas-aula-del-dia'
import { AvisoCentroDistinto } from '@/features/centros/components/AvisoCentroDistinto'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import {
  getVinculosTutoresAula,
  type VinculoTutorMin,
} from '@/features/messaging/queries/get-vinculos-tutores-aula'
import { NuevoRecordatorioContextual } from '@/features/recordatorios/components/NuevoRecordatorioContextual'
import { createClient } from '@/lib/supabase/server'
import { NoSePudoLeer } from '@/shared/components/NoSePudoLeer'
import { oNoLeido } from '@/shared/lib/en-seccion'

interface PageProps {
  params: Promise<{ id: string; locale: string }>
  searchParams: Promise<{ fecha?: string }>
}

export default async function TeacherAulaPage({ params, searchParams }: PageProps) {
  const { id, locale } = await params
  const { fecha: fechaQuery } = await searchParams
  const tNav = await getTranslations('teacher.nav')
  const tTarjetas = await getTranslations('teacher.aula.tarjetas')

  const aula = await getAulaById(id)
  if (!aula) notFound()

  // Default: hoy hora Madrid. Si llega ?fecha=YYYY-MM-DD válida, la usamos;
  // un valor inválido cae a hoy.
  const fecha = fechaQuery && /^\d{4}-\d{2}-\d{2}$/.test(fechaQuery) ? fechaQuery : hoyMadrid()

  // F5B-#33: la página /teacher/aula/[id] la usan tanto profe como admin
  // (admin reusa la ruta — no hay /admin/aula/[id] paralelo). El rol
  // determina qué renderiza NinoAgendaCard en su slot "Escribir a la
  // familia":
  //   - profe → Link legacy al redirector /messages/nino/<id>.
  //   - admin → EscribirAFamiliaAdminPicker (Dialog si ≥2 tutores) que
  //     redirige al SplitView del PR #32 con tutor preseleccionado.
  // La query de vínculos SOLO se ejecuta para admin (gating cliente, no
  // de seguridad; RLS es la verdadera barrera). Profe ahorra IO.
  // El rol es el del CENTRO DEL AULA (decisión de Jose: la página se ve aunque no sea el centro
  // activo; la cabecera lo avisa con `AvisoCentroDistinto`). Sin rol de personal en ese centro, la página no se
  // sirve (decisión del 2026-12-18): antes se le trataba como 'profe'.
  const rol = rolDelPersonalDelAula(await contextoEnCentro(aula.centro_id))
  if (!rol) redirect(`/${locale}/forbidden`)

  // Promise.all: paralelizamos la agenda con los vínculos (admin) o con
  // una resolved promise vacía (profe). Lección PR #32.
  const [resumenes, vinculosPorNino]: [
    Awaited<ReturnType<typeof getAgendasAulaDelDia>>,
    Map<string, VinculoTutorMin[]> | null | undefined,
  ] = await Promise.all([
    getAgendasAulaDelDia(id, fecha),
    // Censo C (2026-11-25): pantalla diaria, por sección. Los vínculos son secundarios (los botones de
    // escribir a la familia, solo Dirección): si no se leen, lo dice aquí y la agenda sigue.
    rol === 'admin'
      ? oNoLeido(getVinculosTutoresAula(id), 'agenda del aula: vínculos')
      : Promise.resolve(undefined),
  ])

  // La tarjeta Familias, solo a quien la base deja leerlas (`familias_del_aula`): asignación viva en esta aula, en
  // cualquier categoría, o Dirección del centro. Otra profesora del centro no la ve. Si la pregunta falla, no es «no».
  const puedeVerFamilias = await puedeVerFamiliasDelAula(await createClient(), rol, id)
  const ICONOS = {
    asistencia: ClipboardCheckIcon,
    servicios: ClipboardListIcon,
    familias: UsersRoundIcon,
    autorizaciones: FileSignatureIcon,
    'pase-rapido': UtensilsIcon,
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

      {/* Las tarjetas del aula (decisiones del 2026-12-18), en este orden y sin contadores. La agenda del día va
          debajo, en esta misma pantalla, y no lleva tarjeta. */}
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
