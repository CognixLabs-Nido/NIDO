import { ArrowLeftIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { AccesoDenegado } from '@/features/autorizaciones/components/AccesoDenegado'
import { FirmarAutorizacionPanel } from '@/features/autorizaciones/components/FirmarAutorizacionPanel'
import { MedicacionFicha } from '@/features/autorizaciones/components/MedicacionFicha'
import { RecogidaLista } from '@/features/autorizaciones/components/RecogidaLista'
import { RegistroAdministracionLista } from '@/features/autorizaciones/components/RegistroAdministracionLista'
import { getAdministracionesPorAutorizacion } from '@/features/autorizaciones/queries/get-administraciones'
import { getAutorizacionDetalle } from '@/features/autorizaciones/queries/get-autorizacion-detalle'
import { deSuFamilia } from '@/features/autorizaciones/lib/de-su-familia'
import { alcanceComoFamilia } from '@/features/centros/contexto/alcance-como-familia'
import { ambitoFamiliar, esDelAmbito } from '@/features/centros/contexto/ambito-familiar'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { rolDeFamilia } from '@/features/centros/contexto/puertas-de-area'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

interface PageProps {
  params: Promise<{ locale: string; id: string }>
}

export default async function FamilyAutorizacionDetallePage({ params }: PageProps) {
  const { locale, id } = await params
  const t = await getTranslations('autorizaciones')

  const contexto = await requireContextoCentro(locale)
  const rol = rolDeFamilia(contexto)
  if (!rol) redirect(`/${locale}/forbidden`)
  const { centroId } = contexto

  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'app/family/autorizaciones/[id]/page')
  if (!user) redirect(`/${locale}/login`)
  const { data: perfil, error } = await supabase
    .from('usuarios')
    .select('nombre_completo')
    .eq('id', user.id)
    .maybeSingle()
  if (error) throw new LecturaFallida('FamilyAutorizacionDetallePage', error)

  // Sin acceso (instancia fuera de su ámbito, p. ej. desde una notificación ajena):
  // mensaje en la misma página, nunca cerrar sesión ni mandar a una página aparte.
  const aut = await getAutorizacionDetalle(id)
  if (!aut) return <AccesoDenegado volverHref={`/${locale}/family/autorizaciones`} />
  if (aut.es_plantilla) return <AccesoDenegado volverHref={`/${locale}/family/autorizaciones`} />
  // Multicentro · Fase 2: la de otro centro no se abre aquí, aunque sea suya.
  if (!esDelAmbito(await ambitoFamiliar(centroId), aut.centro_id)) notFound()
  // Con el perfil de familia de alguien del personal, la de su aula o de un alumno no se abre aquí (decisión del
  // 2026-12-28): la misma regla que la lista (`deSuFamilia`).
  if ((await deSuFamilia(supabase, await alcanceComoFamilia(centroId), [aut])).length === 0)
    return <AccesoDenegado volverHref={`/${locale}/family/autorizaciones`} />

  // Medicación: la familia VE el registro de administraciones de su hijo (transparencia).
  const esMedicacionInstancia = !aut.es_plantilla && aut.tipo === 'medicacion'
  const administraciones = esMedicacionInstancia
    ? await getAdministracionesPorAutorizacion(aut.id)
    : []

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/${locale}/family/autorizaciones`}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        >
          <ArrowLeftIcon className="size-4" />
          {t('volver')}
        </Link>
      </div>

      <header className="space-y-1">
        <h1 className="text-h1 text-foreground">{aut.titulo}</h1>
        <p className="text-muted-foreground text-xs">
          {t('detalle.version', { v: aut.texto_version })}
        </p>
      </header>

      <section className="space-y-2">
        <h2 className="text-h3">{t('detalle.texto')}</h2>
        <div className="bg-muted/40 rounded-lg border p-4 text-sm whitespace-pre-wrap">
          {aut.texto === 'PENDIENTE' ? (
            <span className="text-muted-foreground">{t('detalle.texto_pendiente')}</span>
          ) : (
            aut.texto
          )}
        </div>
        <p className="text-muted-foreground text-xs">{t('aviso_legal')}</p>
      </section>

      {aut.tipo === 'recogida' && (
        <section>
          <RecogidaLista
            personas={aut.personas_vigentes ?? []}
            integridadOk={aut.integridad_ok}
            estadoFirma={aut.estado_firma_nino}
            adjuntos={aut.adjuntos_recogida}
          />
        </section>
      )}

      {aut.tipo === 'medicacion' && (
        <section className="space-y-4">
          <MedicacionFicha
            medicacion={aut.medicacion_vigente ?? null}
            integridadOk={aut.integridad_ok}
            estadoFirma={aut.estado_firma_nino}
          />
          {esMedicacionInstancia && (
            <RegistroAdministracionLista administraciones={administraciones} />
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-h3">{t('detalle.tu_firma')}</h2>
        <FirmarAutorizacionPanel
          autorizacionId={aut.id}
          tipo={aut.tipo}
          firmable={aut.firmable}
          roster={aut.roster}
          currentUserId={user.id}
          currentUserNombre={perfil?.nombre_completo ?? ''}
          personasIniciales={aut.personas_vigentes}
          medicacionInicial={aut.medicacion_vigente}
        />
      </section>
    </div>
  )
}
