import { BookOpenIcon } from 'lucide-react'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { ResumenSemanaWidget } from '@/features/inicio/components/ResumenSemanaWidget'
import { AvisosInicio } from '@/features/notificaciones/components/AvisosInicio'
import { getAvisosInicio } from '@/features/notificaciones/queries/get-avisos-inicio'
import { getAulasDeLaProfe } from '@/features/profe-centro/queries/get-aulas-de-la-profe'
import { EmptyState } from '@/shared/components/EmptyState'

interface PageProps {
  params: Promise<{ locale: string }>
}

export default async function TeacherDashboard({ params }: PageProps) {
  const { locale } = await params
  const t = await getTranslations('teacher.dashboard')
  const { centroId } = await requireContextoCentro(locale)
  // La misma lectura que «Agenda diaria» (2026-12-16).
  const aulas = await getAulasDeLaProfe(centroId)

  const avisos = await getAvisosInicio('profe', centroId)

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-h1 text-foreground">{t('title')}</h1>
        <p className="text-muted-foreground text-sm">{t('subtitle')}</p>
      </header>
      <AvisosInicio avisos={avisos} rol="profe" locale={locale} />
      {centroId && (
        <ResumenSemanaWidget
          centroId={centroId}
          agendaHref={`/${locale}/citas`}
          calendarioHref={`/${locale}/teacher/calendario`}
        />
      )}
      {aulas.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={<BookOpenIcon strokeWidth={1.75} />}
              title={t('ningun_aula')}
              description={t('ningun_aula_descripcion')}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {aulas.map((a) => (
            <Link
              key={a.id}
              href={`/${locale}/teacher/aula/${a.id}`}
              className="focus-visible:ring-ring rounded-2xl focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <Card className="hover:border-accent-warm-200 h-full transition hover:shadow-lg">
                <CardContent className="flex items-start gap-4">
                  <div className="bg-accent-warm-100 text-accent-warm-700 flex h-12 w-12 shrink-0 items-center justify-center rounded-xl">
                    <BookOpenIcon className="size-6" strokeWidth={2.5} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-foreground text-lg font-semibold">{a.nombre}</h2>
                    <p className="text-muted-foreground mt-1 text-xs">{t('cohorte_label')}:</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {a.cohorte_anos_nacimiento.map((y) => (
                        <Badge key={y} variant="warm">
                          {y}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
