import { BookOpenIcon, UserIcon } from 'lucide-react'
import { getTranslations } from 'next-intl/server'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { getEstructuraCentro } from '@/features/profe-centro/queries/get-estructura-centro'
import { EmptyState } from '@/shared/components/EmptyState'

interface PageProps {
  params: Promise<{ locale: string }>
}

/**
 * «Centro» en el menú de la profesora (2026-12-16): una tarjeta por aula del curso activo, con cada persona
 * y su categoría. Un aula sin nadie lo dice. Lo decide `estructura_del_centro`.
 */
export default async function TeacherCentroPage({ params }: PageProps) {
  const { locale } = await params
  const t = await getTranslations('teacher.centro')
  const tTipo = await getTranslations('admin.personal.tipo_personal')
  const { centroId } = await requireContextoCentro(locale)
  const aulas = await getEstructuraCentro(centroId)

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-h1 text-foreground">{t('title')}</h1>
        <p className="text-muted-foreground text-sm">{t('subtitle')}</p>
      </header>
      {aulas.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState icon={<BookOpenIcon strokeWidth={1.75} />} title={t('sin_aulas')} />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {aulas.map((aula) => (
            <Card key={aula.id} data-testid="centro-aula">
              <CardContent className="space-y-3">
                <h2 className="text-foreground text-lg font-semibold">{aula.nombre}</h2>
                {aula.personas.length === 0 ? (
                  <p className="text-muted-foreground text-sm" data-testid="centro-aula-sin-nadie">
                    {t('aula_sin_nadie')}
                  </p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {aula.personas.map((p, i) => (
                      <li key={`${p.nombre}-${p.tipo}-${i}`} className="flex items-center gap-2">
                        <UserIcon className="text-muted-foreground size-4 shrink-0" />
                        <span className="text-foreground min-w-0 flex-1 truncate">{p.nombre}</span>
                        <Badge variant="warm">{tTipo(p.tipo)}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
