import { PhoneIcon, UsersRoundIcon } from 'lucide-react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { Card, CardContent } from '@/components/ui/card'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { rolDeLaProfesora } from '@/features/centros/contexto/puertas-de-area'
import { getFamiliasDeMisAulas } from '@/features/profe-centro/queries/get-familias-de-mis-aulas'
import { EmptyState } from '@/shared/components/EmptyState'
import { nombreCompleto } from '@/shared/lib/nombre-completo'

interface PageProps {
  params: Promise<{ locale: string }>
}

/**
 * «Familias» en el menú de la profesora (2026-12-16): agrupado por aula, cada niño con sus tutores legales
 * (nombre, parentesco y teléfono). Los autorizados no salen: no son la familia (decisión del 2026-12-16). El
 * nombre del niño lleva a su ficha. Lo decide `familias_de_mis_aulas`, que es de la profesora del centro:
 * a la Dirección le contestaría 42501, y tiene su propio listado en `/admin/familias`.
 */
export default async function TeacherFamiliasPage({ params }: PageProps) {
  const { locale } = await params
  const t = await getTranslations('teacher.familias')
  const tParentesco = await getTranslations('vinculo.parentesco')
  const contexto = await requireContextoCentro(locale)
  const rol = rolDeLaProfesora(contexto)
  if (!rol) redirect(`/${locale}/forbidden`)
  const { centroId } = contexto
  const aulas = await getFamiliasDeMisAulas(centroId)

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-h1 text-foreground">{t('title')}</h1>
        <p className="text-muted-foreground text-sm">{t('subtitle')}</p>
      </header>
      {aulas.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState icon={<UsersRoundIcon strokeWidth={1.75} />} title={t('sin_ninos')} />
          </CardContent>
        </Card>
      ) : (
        aulas.map((aula) => (
          <section key={aula.id} className="space-y-3" data-testid="familias-aula">
            <h2 className="text-h3 text-foreground">{aula.nombre}</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {aula.ninos.map((nino) => {
                const nombre = nombreCompleto(nino)
                return (
                  <Card key={nino.id}>
                    <CardContent className="space-y-2 text-sm">
                      <Link
                        href={`/${locale}/teacher/ninos/${nino.id}`}
                        className="text-foreground font-semibold hover:underline"
                        aria-label={t('ver_ficha', { nombre })}
                      >
                        {nombre}
                      </Link>
                      {nino.tutores.length === 0 ? (
                        <p className="text-muted-foreground">{t('sin_tutores')}</p>
                      ) : (
                        <ul className="space-y-1">
                          {nino.tutores.map((tutor, i) => (
                            <li key={`${tutor.nombre}-${i}`} className="flex flex-wrap gap-x-2">
                              <span className="text-foreground">{tutor.nombre}</span>
                              {tutor.parentesco && (
                                <span className="text-muted-foreground">
                                  {tParentesco(tutor.parentesco)}
                                </span>
                              )}
                              {tutor.telefono ? (
                                <a
                                  href={`tel:${tutor.telefono}`}
                                  className="text-primary-700 inline-flex items-center gap-1 hover:underline"
                                >
                                  <PhoneIcon className="size-3.5" />
                                  {tutor.telefono}
                                </a>
                              ) : (
                                <span className="text-muted-foreground">{t('sin_telefono')}</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </section>
        ))
      )}
    </div>
  )
}
