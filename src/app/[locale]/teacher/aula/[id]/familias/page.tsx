import { ChevronLeftIcon, PhoneIcon, UsersRoundIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { Card, CardContent } from '@/components/ui/card'
import {
  fichaDelNinoDesdeElAula,
  rolDelPersonalDelAula,
} from '@/features/aulas/lib/tarjetas-del-aula'
import { getAulaById } from '@/features/aulas/queries/get-aulas'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { leerFamiliasDelAula } from '@/features/profe-centro/lib/familias'
import { createClient } from '@/lib/supabase/server'
import { EmptyState } from '@/shared/components/EmptyState'
import { nombreCompleto } from '@/shared/lib/nombre-completo'

interface PageProps {
  params: Promise<{ id: string; locale: string }>
}

/**
 * Las familias de UN aula (2026-12-18): cada niño con sus tutores legales (nombre, parentesco y teléfono). La consulta
 * trae solo ese aula, y la base decide quién la lee: asignación viva en el aula, en cualquier categoría, o Dirección
 * del centro. A cualquier otro, 42501, y aquí no existe (`notFound`).
 */
export default async function TeacherAulaFamiliasPage({ params }: PageProps) {
  const { id, locale } = await params
  const t = await getTranslations('teacher.familias')
  const tAula = await getTranslations('teacher.aula')
  const tParentesco = await getTranslations('vinculo.parentesco')

  const aula = await getAulaById(id)
  if (!aula) notFound()
  const rol = rolDelPersonalDelAula(await contextoEnCentro(aula.centro_id))
  if (!rol) redirect(`/${locale}/forbidden`)
  const familias = await leerFamiliasDelAula(await createClient(), id)
  if (familias.estado === 'no_autorizado') notFound()
  const fichaBase = fichaDelNinoDesdeElAula(rol)

  return (
    <div className="space-y-6">
      <Link
        href={`/${locale}/teacher/aula/${id}`}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium"
      >
        <ChevronLeftIcon className="size-4" />
        {aula.nombre}
      </Link>
      <header className="space-y-1">
        <h1 className="text-h1 text-foreground">{t('title')}</h1>
        <p className="text-muted-foreground text-sm">{tAula('familias.subtitle')}</p>
      </header>
      {familias.ninos.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState icon={<UsersRoundIcon strokeWidth={1.75} />} title={tAula('ningun_nino')} />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="familias-del-aula">
          {familias.ninos.map((nino) => {
            const nombre = nombreCompleto(nino)
            return (
              <Card key={nino.id}>
                <CardContent className="space-y-2 text-sm">
                  <Link
                    href={`/${locale}/${fichaBase}/${nino.id}`}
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
      )}
    </div>
  )
}
