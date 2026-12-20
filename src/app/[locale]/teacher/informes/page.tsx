import { ClipboardListIcon } from 'lucide-react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { cn } from '@/lib/utils'

import { CrearInformeDialog } from '@/features/informes/components/CrearInformeDialog'
import { PublicarLoteButton } from '@/features/informes/components/PublicarLoteButton'
import { fondoInforme } from '@/features/informes/lib/estilos'
import { getCampanasInformeCursoActivo } from '@/features/informes/queries/get-campanas-informe'
import { getInformesDeMisAulas } from '@/features/informes/queries/get-informes-profe'
import { getPlantillasInforme } from '@/features/informes/queries/get-plantillas-informe'
import { PERIODOS_INFORME } from '@/features/informes/types'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { rolDelPersonal } from '@/features/centros/contexto/puertas-de-area'
import { nombreCompleto } from '@/shared/lib/nombre-completo'

interface PageProps {
  params: Promise<{ locale: string }>
}

/**
 * Informes de evolución — vista del profe. Lista sus aulas y, por niño, el estado
 * del informe de cada período (curso activo). Coordinadora/profesora pueden crear
 * y rellenar; tecnico/apoyo solo leen (sin botón crear, celdas de solo lectura).
 */
export default async function TeacherInformesPage({ params }: PageProps) {
  const { locale } = await params
  const t = await getTranslations('informes')

  const contexto = await requireContextoCentro(locale)
  const rol = rolDelPersonal(contexto)
  if (!rol) redirect(`/${locale}/forbidden`)
  const { centroId } = contexto

  const [aulas, plantillas, campanasData] = await Promise.all([
    getInformesDeMisAulas(centroId),
    getPlantillasInforme(centroId, false),
    getCampanasInformeCursoActivo(centroId),
  ])

  // Campañas abiertas: habilitan el "Publicar todos" por aula y, su período, el
  // ámbar de "pendiente AHORA" (resto de períodos → gris/neutro).
  const campanasAbiertas = (campanasData?.campanas ?? []).filter((c) => c.estado === 'abierta')
  const periodosConCampana = new Set(campanasAbiertas.map((c) => c.periodo))

  const puedeCrear = aulas.some((a) => a.puedeRedactar)
  // Niños de las aulas donde el profe redacta (para el diálogo de creación).
  const ninosRedactables = Array.from(
    new Map(
      aulas
        .filter((a) => a.puedeRedactar)
        .flatMap((a) => a.ninos)
        .map((n) => [n.id, { id: n.id, label: nombreCompleto(n) }])
    ).values()
  )
  const plantillaOpts = plantillas.map((p) => ({ id: p.id, label: p.titulo }))

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-2">
          <h1 className="text-h1 text-foreground flex items-center gap-2">
            <ClipboardListIcon className="text-primary-600 size-7" />
            {t('title')}
          </h1>
          <p className="text-muted-foreground text-sm">{t('teacher_intro')}</p>
        </div>
        {puedeCrear && (
          <CrearInformeDialog locale={locale} ninos={ninosRedactables} plantillas={plantillaOpts} />
        )}
      </header>

      {aulas.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('teacher_sin_aulas')}</p>
      ) : (
        aulas.map((aula) => (
          <section key={aula.id} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-h2 text-foreground">{aula.nombre}</h2>
              {/* "Publicar todos" por campaña abierta (solo aulas donde redacta). */}
              {aula.puedeRedactar && aula.ninos.length > 0 && campanasAbiertas.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {campanasAbiertas.map((c) => (
                    <PublicarLoteButton
                      key={c.id}
                      campanaId={c.id}
                      aulaId={aula.id}
                      label={`${t('campana.acciones.publicar_todos')} · ${t(`periodos.${c.periodo}`)}`}
                    />
                  ))}
                </div>
              )}
            </div>
            {aula.ninos.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t('teacher_aula_vacia')}</p>
            ) : (
              <ul className="divide-border divide-y rounded-lg border">
                {aula.ninos.map((nino) => (
                  <li key={nino.id} className="px-4 py-3">
                    <p className="mb-2 font-medium">
                      {nino.nombre} {nino.apellidos}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {PERIODOS_INFORME.map((periodo) => {
                        const est = nino.porPeriodo[periodo]
                        const label = t(`periodos.${periodo}`)
                        // Ámbar solo si el período tiene campaña abierta (= hay que
                        // hacerlo ahora); si no, gris/neutro.
                        const pendienteCampana = periodosConCampana.has(periodo)
                        if (est.id) {
                          return (
                            <Link
                              key={periodo}
                              href={`/${locale}/teacher/informes/${est.id}`}
                              className={cn(
                                'flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs',
                                fondoInforme(est.estado, pendienteCampana)
                              )}
                            >
                              <span>{label}</span>
                              <span className="text-muted-foreground">
                                · {t(`estado.${est.estado}`)}
                              </span>
                            </Link>
                          )
                        }
                        return (
                          <span
                            key={periodo}
                            className={cn(
                              'text-muted-foreground flex items-center gap-1.5 rounded-md border border-dashed px-2 py-1 text-xs',
                              fondoInforme(null, pendienteCampana)
                            )}
                          >
                            <span>{label}</span>
                            <span>· {t('teacher_sin_iniciar')}</span>
                          </span>
                        )
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))
      )}
    </div>
  )
}
