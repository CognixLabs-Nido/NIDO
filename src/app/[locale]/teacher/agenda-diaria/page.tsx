import { BookOpenIcon } from 'lucide-react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { Card, CardContent } from '@/components/ui/card'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { getAulasDeLaProfe } from '@/features/profe-centro/queries/get-aulas-de-la-profe'
import { EmptyState } from '@/shared/components/EmptyState'

interface PageProps {
  params: Promise<{ locale: string }>
}

/**
 * «Agenda diaria» en el menú de la profesora (2026-12-16). La agenda diaria vive en cada aula, en su pantalla
 * (`/teacher/aula/[id]/agenda`, 2026-12-19): con una sola aula, esta entrada lleva directa a ella; con varias, las
 * lista y cada una lleva a su agenda; sin ninguna, lo dice. Las aulas, con la misma
 * lectura que Inicio (`getAulasDeLaProfe`).
 */
export default async function TeacherAgendaDiariaPage({ params }: PageProps) {
  const { locale } = await params
  const t = await getTranslations('teacher.agenda_diaria')
  const { centroId } = await requireContextoCentro(locale)
  const aulas = await getAulasDeLaProfe(centroId)

  if (aulas.length === 1) redirect(`/${locale}/teacher/aula/${aulas[0].id}/agenda`)

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-h1 text-foreground">{t('title')}</h1>
        {aulas.length > 1 && <p className="text-muted-foreground text-sm">{t('subtitle')}</p>}
      </header>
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
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="agenda-diaria-aulas">
          {aulas.map((a) => (
            <li key={a.id}>
              <Link
                href={`/${locale}/teacher/aula/${a.id}/agenda`}
                className="focus-visible:ring-ring block rounded-2xl focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                <Card className="hover:border-accent-warm-200 transition hover:shadow-lg">
                  <CardContent className="flex items-center gap-3">
                    <BookOpenIcon className="text-accent-warm-700 size-5" strokeWidth={2.5} />
                    <span className="text-foreground font-semibold">{a.nombre}</span>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
