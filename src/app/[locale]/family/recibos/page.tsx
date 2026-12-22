import { CoinsIcon, LandmarkIcon, PencilIcon } from 'lucide-react'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { mandatoSeFirmaSobreFondo } from '@/features/alta/lib/mandato-v3-servidor'
import { familiaTieneMandatoActivo } from '@/features/alta/queries/get-mandato-familia'
import { ambitoFamiliar, familiaDelUsuarioEn } from '@/features/centros/contexto/ambito-familiar'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { MarcarRecibosVistosOnMount } from '@/features/notificaciones/components/MarcarRecibosVistosOnMount'
import { DomiciliacionTutorDialog } from '@/features/recibos/components/DomiciliacionTutorDialog'
import { ESTADO_BADGE_VARIANT, formatPeriodo } from '@/features/recibos/lib/formato'
import { getRecibosFamilia, idsDeRecibos } from '@/features/recibos/queries/get-recibos-familia'
import { createClient } from '@/lib/supabase/server'
import { EmptyState } from '@/shared/components/EmptyState'
import { formatEuros } from '@/shared/lib/format-money'
import { localeIntl } from '@/shared/lib/locale-intl'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

interface PageProps {
  params: Promise<{ locale: string }>
}

/**
 * Recibos — vista de familia (F-4-6, grano familia). Lista los recibos de la FAMILIA del
 * tutor legal EN EL CENTRO ACTIVO (un recibo = una fila: regular, esporádico o re-giro),
 * ordenados por período (más reciente primero). Solo lectura: cada recibo enlaza a su detalle
 * con el desglose por hijo. La RLS (`es_tutor_de_familia`) deja ver los de todas sus familias;
 * el ámbito del centro activo los acota (multicentro · Fase 2). Los BORRADORES no confirmados
 * por Dirección quedan fuera. Al montar, marca como vistos los que lista (baja el aviso de
 * "recibos nuevos" del inicio).
 */
export default async function FamilyRecibosPage({ params }: PageProps) {
  const { locale } = await params
  const t = await getTranslations('recibos')
  const tDom = await getTranslations('family.domiciliacion')
  const { centroId } = await requireContextoCentro(locale)
  const recibos = await getRecibosFamilia(await ambitoFamiliar(centroId))
  const ids = idsDeRecibos(recibos)

  // F-2c-4: domiciliación SEPA de la FAMILIA del tutor (ver + registrar/sustituir con firma
  // digital). La familia es la suya en el centro activo, resuelta server-side desde auth.uid().
  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'app/family/recibos/page')
  const familia = await familiaDelUsuarioEn(centroId)
  let dom: {
    centroNombre: string
    centroDireccion: string
    /** Sin CID del centro no se firma ningún mandato (0c): no se ofrece domiciliar. */
    centroCid: string | null
    /** Con fondo del mandato, el PDF sale en castellano y el diálogo lo dice antes de firmar. */
    enCastellano: boolean
    userId: string
    mandato: Awaited<ReturnType<typeof familiaTieneMandatoActivo>>
  } | null = null
  if (familia && user) {
    const [{ data: centro, error: errCentro }, mandato, enCastellano] = await Promise.all([
      supabase
        .from('centros')
        .select('nombre, direccion, identificador_acreedor')
        .eq('id', familia.centroId)
        .maybeSingle(),
      familiaTieneMandatoActivo(familia.familiaId),
      mandatoSeFirmaSobreFondo(familia.centroId),
    ])
    // Sin el centro leído, sin CID: no se ofrecería domiciliar, como si el centro no domiciliara.
    if (errCentro) throw new LecturaFallida('recibos de la familia: centro', errCentro)
    dom = {
      centroNombre: centro?.nombre ?? '',
      centroDireccion: centro?.direccion ?? '',
      centroCid: centro?.identificador_acreedor?.trim() || null,
      enCastellano,
      userId: user.id,
      mandato,
    }
  }
  const fechaFirmaLegible = dom?.mandato?.fecha_firma
    ? new Intl.DateTimeFormat(localeIntl(locale), { dateStyle: 'long' }).format(
        new Date(dom.mandato.fecha_firma)
      )
    : null

  return (
    <div className="space-y-8">
      <MarcarRecibosVistosOnMount reciboIds={ids} />
      <header className="space-y-2">
        <h1 className="text-h1 text-foreground flex items-center gap-2">
          <CoinsIcon className="text-primary-600 size-7" />
          {t('title')}
        </h1>
        <p className="text-muted-foreground text-sm">{t('family_intro')}</p>
      </header>

      {/* Domiciliación SEPA (F-2c-4) — mandato de la familia + registrar/sustituir con firma digital. */}
      {dom && (
        <section className="space-y-3">
          <h2 className="text-h3 text-foreground flex items-center gap-2">
            <LandmarkIcon className="text-muted-foreground size-4" />
            {tDom('titulo')}
          </h2>
          <Card>
            <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-sm">
              {dom.mandato ? (
                <>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-foreground font-medium">
                      {dom.mandato.ultimos4
                        ? `••••${dom.mandato.ultimos4}`
                        : tDom('cuenta_registrada')}
                      {dom.mandato.titular
                        ? ` · ${tDom('a_nombre_de', { titular: dom.mandato.titular })}`
                        : ''}
                    </p>
                    {fechaFirmaLegible && (
                      <p className="text-muted-foreground text-xs">
                        {tDom('desde', { fecha: fechaFirmaLegible })}
                      </p>
                    )}
                  </div>
                  {dom.centroCid ? (
                    <DomiciliacionTutorDialog
                      locale={locale}
                      centroId={familia!.centroId}
                      centroNombre={dom.centroNombre}
                      centroDireccion={dom.centroDireccion}
                      centroCid={dom.centroCid}
                      enCastellano={dom.enCastellano}
                      titularInicial={dom.mandato.titular}
                      trigger={
                        <Button variant="outline" size="sm">
                          <PencilIcon className="size-4" />
                          {tDom('cambiar')}
                        </Button>
                      }
                    />
                  ) : (
                    <p className="text-muted-foreground text-xs">{tDom('sin_cid')}</p>
                  )}
                </>
              ) : (
                <>
                  <p className="text-muted-foreground min-w-0 flex-1">{tDom('sin')}</p>
                  {dom.centroCid ? (
                    <DomiciliacionTutorDialog
                      locale={locale}
                      centroId={familia!.centroId}
                      centroNombre={dom.centroNombre}
                      centroDireccion={dom.centroDireccion}
                      centroCid={dom.centroCid}
                      enCastellano={dom.enCastellano}
                      trigger={
                        <Button variant="outline" size="sm">
                          <LandmarkIcon className="size-4" />
                          {tDom('configurar')}
                        </Button>
                      }
                    />
                  ) : (
                    <p className="text-muted-foreground text-xs">{tDom('sin_cid')}</p>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </section>
      )}

      {recibos.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={<CoinsIcon strokeWidth={1.75} />}
              title={t('family_sin_recibos')}
              description={t('family_sin_recibos_desc')}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="divide-y rounded-md border">
          {recibos.map((r) => (
            <Link
              key={r.id}
              href={`/${locale}/family/recibos/${r.id}`}
              className="hover:bg-muted/50 focus-visible:ring-ring flex flex-wrap items-center justify-between gap-3 p-3 text-sm transition focus-visible:ring-2 focus-visible:outline-none"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {r.esEsporadico && r.conceptoEsporadico
                    ? r.conceptoEsporadico
                    : formatPeriodo(r.anio, r.mes, locale)}
                </span>
                <Badge variant={ESTADO_BADGE_VARIANT[r.estado]}>
                  {t(`estado_recibo.${r.estado}`)}
                </Badge>
                {r.esEsporadico && <Badge variant="outline">{t('esporadico_badge')}</Badge>}
                {r.esRegiro && <Badge variant="outline">{t('regiro_badge')}</Badge>}
                {r.esEsporadico && r.ninoNombre && (
                  <span className="text-muted-foreground">
                    {t('cargo_de_hijo', { nombre: r.ninoNombre })}
                  </span>
                )}
              </div>
              <span className="font-medium tabular-nums">
                {formatEuros(r.totalCentimos, locale)}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
