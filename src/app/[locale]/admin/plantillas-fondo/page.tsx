import { FileImageIcon } from 'lucide-react'
import { redirect } from 'next/navigation'
import { getFormatter, getTranslations } from 'next-intl/server'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { SubirFondoDialog } from '@/features/plantillas-fondo/components/SubirFondoDialog'
import { TIPOS_FONDO } from '@/features/plantillas-fondo/lib/comprobar'
import { getFondosAdmin } from '@/features/plantillas-fondo/queries/get-fondos-admin'
import { EmptyState } from '@/shared/components/EmptyState'

/**
 * El fondo de la ficha y del mandato (punto 9, `20270305120000`): el PDF del centro sobre el que se componen la
 * ficha de solicitud v2 y el mandato SEPA v4. Solo la admin del centro, como la base (`privado.es_responsable`).
 * Sin fondo, la firma sigue con la ficha v1 y el mandato v3 (decisión del 2026-12-22): la pantalla lo dice.
 */
export default async function AdminPlantillasFondoPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  const t = await getTranslations('plantillas_fondo.pantalla')
  const format = await getFormatter()
  const { centroId, esResponsable } = await requireContextoCentro(locale)
  if (!esResponsable) redirect(`/${locale}/forbidden`)

  const fondos = await getFondosAdmin(centroId)

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-h1 text-foreground flex items-center gap-2">
          <FileImageIcon className="text-primary-600 size-7" />
          {t('titulo')}
        </h1>
        <p className="text-muted-foreground max-w-prose text-sm">{t('intro')}</p>
      </header>
      {fondos === null ? (
        <EmptyState icon={<FileImageIcon strokeWidth={1.75} />} title={t('error_carga')} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {TIPOS_FONDO.map((tipo) => {
            const delTipo = fondos.filter((f) => f.tipo === tipo)
            const vigente = delTipo[0]
            return (
              <Card key={tipo} data-testid={`fondo-${tipo}`}>
                <CardHeader className="flex flex-row items-start justify-between gap-3">
                  <CardTitle className="text-base">{t(`titulo_${tipo}`)}</CardTitle>
                  <SubirFondoDialog
                    locale={locale}
                    centroId={centroId}
                    tipo={tipo}
                    hayVigente={vigente !== undefined}
                  />
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {vigente ? (
                    <>
                      <p className="flex flex-wrap items-center gap-2">
                        <Badge>{t('vigente')}</Badge>
                        {t('vigente_detalle', {
                          fecha: format.dateTime(new Date(vigente.subida_at), {
                            dateStyle: 'medium',
                          }),
                          paginas: vigente.paginas,
                          kb: Math.max(1, Math.round(vigente.bytes / 1024)),
                        })}
                      </p>
                      <p className="text-muted-foreground font-mono text-xs">
                        {t('huella', { huella: vigente.sha256.slice(0, 16) })}
                      </p>
                      <p className="text-muted-foreground text-xs">{t(`con_fondo_${tipo}`)}</p>
                      {delTipo.length > 1 && (
                        <p className="text-muted-foreground text-xs">
                          {t('anteriores', { n: delTipo.length - 1 })}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-muted-foreground">{t(`sin_fondo_${tipo}`)}</p>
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
