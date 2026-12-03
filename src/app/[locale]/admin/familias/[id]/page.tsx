import {
  ArchiveIcon,
  BabyIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LandmarkIcon,
  PencilIcon,
  ReceiptIcon,
  UserIcon,
  WalletIcon,
} from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { acreedorDelCentro } from '@/features/alta/lib/mandato-v2-servidor'
import { createClient } from '@/lib/supabase/server'
import { familiaTieneMandatoActivo } from '@/features/alta/queries/get-mandato-familia'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { DomiciliacionDialog } from '@/features/familias/components/DomiciliacionDialog'
import { EditarEtiquetaDialog } from '@/features/familias/components/EditarEtiquetaDialog'
import { ExportButton } from '@/features/export/components/ExportButton'
import { EditarTutorDialog } from '@/features/familias/components/EditarTutorDialog'
import { MetodoPagoFicha } from '@/features/familias/components/MetodoPagoFicha'
import { PromoverTitularDialog } from '@/features/familias/components/PromoverTitularDialog'
import { HistorialRecibosFamilia } from '@/features/recibos/components/HistorialRecibosFamilia'
import { getHistorialRecibosFamilia } from '@/features/recibos/queries/get-historial-recibos-familia'
import { MarcarDomiciliacionVistaOnMount } from '@/features/notificaciones/components/MarcarDomiciliacionVistaOnMount'
import {
  getFamiliaDetalle,
  type TutorDetalle,
} from '@/features/familias/queries/get-familia-detalle'
import { EmptyState } from '@/shared/components/EmptyState'
import { localeIntl } from '@/shared/lib/locale-intl'

interface PageProps {
  params: Promise<{ id: string; locale: string }>
}

/** F-6a — ficha de familia de Dirección: etiqueta + estado, tutores y hijos. Solo-lectura si archivada. */
export default async function FichaFamiliaPage({ params }: PageProps) {
  const { id, locale } = await params
  const t = await getTranslations('admin.familias')
  const tExport = await getTranslations('export')
  const { centroId, esResponsable } = await requireContextoCentro(locale)
  const familia = await getFamiliaDetalle(id, centroId)
  if (!familia) notFound()
  const archivada = familia.estado === 'inactiva'
  // Sin titular (p. ej. tras purgar al titular): la directora puede ascender al segundo tutor.
  const sinTitular =
    familia.tutores.length > 0 && !familia.tutores.some((x) => x.rol_familia === 'titular')

  // F-2c-3: mandato SEPA activo de la familia (o null) para la sección Domiciliación. F-6: y su
  // histórico de recibos, del centro de la página.
  // 0c: sin CID del centro no se firma ningún mandato; la ficha no ofrece registrarlo.
  const [mandato, historial, acreedor] = await Promise.all([
    familiaTieneMandatoActivo(id),
    getHistorialRecibosFamilia(familia.id, centroId),
    createClient().then((supabase) => acreedorDelCentro(supabase, centroId)),
  ])
  const centroCid = acreedor?.cid ?? null
  const fechaFirmaLegible = mandato?.fecha_firma
    ? new Intl.DateTimeFormat(localeIntl(locale), { dateStyle: 'long' }).format(
        new Date(mandato.fecha_firma)
      )
    : null

  return (
    <div className="space-y-6">
      {/* Abrir la ficha apaga el aviso de "domiciliación nueva" del inicio (read-on-open). */}
      <MarcarDomiciliacionVistaOnMount familiaId={familia.id} />
      <Link
        href={`/${locale}/admin/familias`}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium"
      >
        <ChevronLeftIcon className="size-4" />
        {t('title')}
      </Link>

      <header className="bg-card border-border/60 flex flex-wrap items-center gap-4 rounded-2xl border p-5 shadow-md">
        <div className="min-w-0 flex-1">
          <h1 className="text-h2 text-foreground truncate">{familia.etiqueta ?? '—'}</h1>
          <p className="text-muted-foreground text-sm">
            {t('resumen', { hijos: familia.hijos.length, tutores: familia.tutores.length })}
          </p>
        </div>
        {archivada ? (
          <Badge variant="warm">{t('estado.archivada')}</Badge>
        ) : (
          <Badge variant="success">{t('estado.activa')}</Badge>
        )}
        {/* Editar la etiqueta: solo en familia activa (solo-lectura si archivada). */}
        {!archivada && (
          <EditarEtiquetaDialog
            familiaId={familia.id}
            etiquetaActual={familia.etiqueta}
            trigger={
              <Button variant="outline" size="sm">
                <PencilIcon className="size-4" />
                {t('editar_etiqueta.abrir')}
              </Button>
            }
          />
        )}
      </header>

      {archivada && (
        <div className="border-warm-300 bg-warm-100 text-warm-800 flex items-center gap-2 rounded-2xl border-l-4 px-4 py-3 text-sm">
          <ArchiveIcon className="size-4 shrink-0" />
          <span className="font-semibold">{t('archivada_banner')}</span>
        </div>
      )}

      {/* Tutores */}
      <section className="space-y-3">
        <h2 className="text-h3 text-foreground flex items-center gap-2">
          <UserIcon className="text-muted-foreground size-4" />
          {t('tutores.titulo')}
        </h2>
        {!archivada && sinTitular && (
          <p className="text-muted-foreground text-sm">{t('promover.aviso_sin_titular')}</p>
        )}
        {familia.tutores.length === 0 ? (
          <Card>
            <EmptyState icon={<UserIcon strokeWidth={1.75} />} title={t('tutores.vacio')} />
          </Card>
        ) : (
          familia.tutores.map((tutor) => (
            <TutorCard
              key={tutor.id}
              tutor={tutor}
              archivada={archivada}
              puedePromover={!archivada && sinTitular && tutor.rol_familia === 'segundo_tutor'}
              // Fase 6: un tutor sin cuenta solo puede pedir sus datos (art. 15) a la Dirección.
              exportarHref={
                esResponsable && !tutor.tiene_cuenta ? `/${locale}/export/tutor/${tutor.id}` : null
              }
              etiquetaExportar={tExport('exportar_tutor_sin_cuenta')}
              t={t}
            />
          ))
        )}
      </section>

      {/* Forma de pago (PR-7): la coge cada recibo al generar; solo-lectura si archivada. */}
      <section className="space-y-3">
        <h2 className="text-h3 text-foreground flex items-center gap-2">
          <WalletIcon className="text-muted-foreground size-4" />
          {t('metodo_pago.titulo')}
        </h2>
        <Card>
          <CardContent className="pt-1 text-sm">
            {/* key: registrar el primer mandato la pasa a sepa en la BD; al refrescar, se remonta. */}
            <MetodoPagoFicha
              key={familia.metodo_pago ?? 'sin_elegir'}
              familiaId={familia.id}
              metodo={familia.metodo_pago}
              tieneMandato={mandato != null}
              soloLectura={archivada}
            />
          </CardContent>
        </Card>
      </section>

      {/* Domiciliación SEPA (F-2c-3) — mandato activo de la familia; solo-lectura si archivada. */}
      <section className="space-y-3">
        <h2 className="text-h3 text-foreground flex items-center gap-2">
          <LandmarkIcon className="text-muted-foreground size-4" />
          {t('domiciliacion.titulo')}
        </h2>
        <Card>
          <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-sm">
            {mandato ? (
              <>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-foreground font-medium">
                    {mandato.ultimos4
                      ? `••••${mandato.ultimos4}`
                      : t('domiciliacion.cuenta_registrada')}
                    {mandato.titular
                      ? ` · ${t('domiciliacion.a_nombre_de', { titular: mandato.titular })}`
                      : ''}
                  </p>
                  <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                    {fechaFirmaLegible && (
                      <span>{t('domiciliacion.desde', { fecha: fechaFirmaLegible })}</span>
                    )}
                    <Badge variant={mandato.metodo_firma === 'presencial' ? 'warm' : 'info'}>
                      {t(`domiciliacion.metodo.${mandato.metodo_firma}`)}
                    </Badge>
                    <span className="font-mono">{mandato.identificador_mandato}</span>
                  </p>
                </div>
                {!archivada &&
                  (centroCid ? (
                    <DomiciliacionDialog
                      familiaId={familia.id}
                      titularInicial={mandato.titular}
                      trigger={
                        <Button variant="outline" size="sm">
                          <PencilIcon className="size-4" />
                          {t('domiciliacion.cambiar')}
                        </Button>
                      }
                    />
                  ) : (
                    <p className="text-muted-foreground text-xs">{t('domiciliacion.sin_cid')}</p>
                  ))}
              </>
            ) : (
              <>
                <p className="text-muted-foreground min-w-0 flex-1">{t('domiciliacion.sin')}</p>
                {!archivada &&
                  (centroCid ? (
                    <DomiciliacionDialog
                      familiaId={familia.id}
                      trigger={
                        <Button variant="outline" size="sm">
                          <LandmarkIcon className="size-4" />
                          {t('domiciliacion.registrar')}
                        </Button>
                      }
                    />
                  ) : (
                    <p className="text-muted-foreground text-xs">{t('domiciliacion.sin_cid')}</p>
                  ))}
              </>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Recibos (F-6): qué se le ha cobrado, con lo que pasó en cada uno; se abren uno a uno. */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-h3 text-foreground flex items-center gap-2">
            <ReceiptIcon className="text-muted-foreground size-4" />
            {t('recibos.titulo')}
          </h2>
          <Link
            href={`/${locale}/admin/cuotas?tab=mes&familia=${familia.id}`}
            className="text-muted-foreground hover:text-foreground ml-auto text-sm font-medium"
          >
            {t('recibos.ver_en_cuotas')}
          </Link>
        </div>
        {!historial.ok ? (
          <Card>
            <CardContent className="text-warm-800 pt-1 text-sm">{t('recibos.error')}</CardContent>
          </Card>
        ) : historial.recibos.length === 0 ? (
          <Card>
            <EmptyState icon={<ReceiptIcon strokeWidth={1.75} />} title={t('recibos.vacio')} />
          </Card>
        ) : (
          <HistorialRecibosFamilia
            recibos={historial.recibos}
            familiaId={familia.id}
            locale={locale}
          />
        )}
      </section>

      {/* Hijos */}
      <section className="space-y-3">
        <h2 className="text-h3 text-foreground flex items-center gap-2">
          <BabyIcon className="text-muted-foreground size-4" />
          {t('hijos.titulo')}
        </h2>
        {familia.hijos.length === 0 ? (
          <Card>
            <EmptyState icon={<BabyIcon strokeWidth={1.75} />} title={t('hijos.vacio')} />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <ul className="divide-border/60 divide-y">
              {familia.hijos.map((h) => (
                <li key={h.id}>
                  <Link
                    href={`/${locale}/admin/ninos/${h.id}`}
                    className="hover:bg-muted/50 flex items-center gap-3 px-4 py-3 text-sm"
                  >
                    <span className="text-foreground font-medium">
                      {h.nombre}
                      {h.apellidos ? ` ${h.apellidos}` : ''}
                    </span>
                    {h.estado === 'archivado' ? (
                      <Badge variant="warm">{t('hijos.archivado')}</Badge>
                    ) : (
                      <Badge variant="success">{t('hijos.activo')}</Badge>
                    )}
                    {h.aula_nombre && <Badge variant="secondary">{h.aula_nombre}</Badge>}
                    <ChevronRightIcon className="text-muted-foreground ml-auto size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  )
}

function TutorCard({
  tutor,
  archivada,
  puedePromover,
  exportarHref,
  etiquetaExportar,
  t,
}: {
  tutor: TutorDetalle
  archivada: boolean
  puedePromover: boolean
  exportarHref: string | null
  etiquetaExportar: string
  t: Awaited<ReturnType<typeof getTranslations>>
}) {
  const direccion = [
    [tutor.direccion_calle, tutor.direccion_numero].filter(Boolean).join(' '),
    tutor.direccion_cp,
    tutor.direccion_ciudad,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <Card>
      <CardContent className="space-y-2 pt-1 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-foreground font-medium">{tutor.nombre_completo ?? '—'}</span>
          <Badge variant="info">
            {t(tutor.rol_familia === 'titular' ? 'roles.titular' : 'roles.segundo_tutor')}
          </Badge>
          {!tutor.tiene_cuenta && <Badge variant="warm">{t('sin_cuenta')}</Badge>}
          {puedePromover && (
            <PromoverTitularDialog
              tutorId={tutor.id}
              nombre={tutor.nombre_completo ?? '—'}
              trigger={
                <Button variant="outline" size="sm">
                  {t('promover.abrir')}
                </Button>
              }
            />
          )}
          {!archivada && (
            <EditarTutorDialog
              tutor={tutor}
              trigger={
                <Button variant="outline" size="sm" className="ml-auto">
                  <PencilIcon className="size-4" />
                  {t('editar_tutor.abrir')}
                </Button>
              }
            />
          )}
        </div>
        <Row k={t('fields.email')} v={tutor.email ?? '—'} />
        <Row k={t('fields.direccion')} v={direccion || '—'} />
        {tutor.dni_documento_path && <Row k={t('fields.dni')} v={t('dni_subido')} />}
        {/* Fase 6: la Dirección ve los cinco datos nuevos (por `tutores_de_familia`). */}
        {tutor.legibles ? (
          <>
            <Row k={t('fields.telefono')} v={tutor.telefono ?? '—'} />
            <Row k={t('fields.fecha_nacimiento')} v={tutor.fecha_nacimiento ?? '—'} />
            <Row k={t('fields.dni_numero')} v={tutor.dni_numero ?? '—'} />
            <Row k={t('fields.estudios')} v={tutor.estudios ?? '—'} />
            <Row k={t('fields.empresa')} v={tutor.empresa ?? '—'} />
          </>
        ) : (
          <p role="status" className="text-muted-foreground">
            {t('editar_tutor.no_legible')}
          </p>
        )}
        {exportarHref && (
          <ExportButton
            href={exportarHref}
            label={etiquetaExportar}
            filename="nido-export-tutor.zip"
            variant="ghost"
            size="sm"
          />
        )}
      </CardContent>
    </Card>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-3">
      <span className="text-muted-foreground w-40 shrink-0 text-xs font-medium tracking-wide uppercase">
        {k}
      </span>
      <span className="text-foreground break-words">{v}</span>
    </div>
  )
}
