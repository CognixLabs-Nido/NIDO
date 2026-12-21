import {
  ArchiveIcon,
  BookOpenIcon,
  ChevronLeftIcon,
  FileTextIcon,
  HeartIcon,
  InfoIcon,
  UsersIcon,
  GraduationCapIcon,
} from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { createClient } from '@/lib/supabase/server'
import { contextoEnCentro, getEstadoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { exportsDeLaFicha } from '@/features/centros/contexto/lo-que-ve-cada-rol'
import {
  getHistoricoMatriculas,
  getInfoMedica,
  getMatriculasPorNino,
  getNinoById,
} from '@/features/ninos/queries/get-ninos'
import { leerFichaGestionDe } from '@/features/ninos/lib/ficha-gestion'
import { leerTarjetaSanitariaDe } from '@/features/ninos/lib/tarjeta-sanitaria'
import { TarjetaSanitariaCard } from '@/features/ninos/components/TarjetaSanitariaCard'
import {
  BUCKET_JUSTIFICANTES_GESTION,
  BUCKET_SIP_NINOS,
  firmarRuta,
} from '@/shared/lib/adjuntos/storage'
import { GastosGestionDireccion } from '@/features/gastos-gestion/components/GastosGestionDireccion'
import { leerGastosGestion } from '@/features/gastos-gestion/queries/leer-gastos-gestion'
import { FichaMedicaBloqueada } from '@/features/ninos/components/FichaMedicaBloqueada'
import { HistorialMatriculas } from '@/features/ninos/components/HistorialMatriculas'
import { LecturasFichaMedica } from '@/features/ninos/components/LecturasFichaMedica'
import { getLecturasFichaMedica } from '@/features/ninos/queries/get-lecturas-ficha-medica'
import { SubirFotoNino } from '@/features/ninos/components/SubirFotoNino'
import { RevocarImagenNinoButton } from '@/features/ninos/components/RevocarImagenNinoButton'
import { firmarFotoNino } from '@/features/ninos/queries/get-foto-nino'
import { DatosPedagogicosTab } from '@/features/datos-pedagogicos/components/DatosPedagogicosTab'
import { getDatosPedagogicos } from '@/features/datos-pedagogicos/queries/get-datos-pedagogicos'
import { datosPedagogicosContestados } from '@/features/datos-pedagogicos/lib/contestados'
import { ExportButton } from '@/features/export/components/ExportButton'
import { AltaDocumentacionTab } from '@/features/ninos/components/AltaDocumentacionTab'
import { getAltaDocumentacion } from '@/features/ninos/queries/get-alta-documentacion'
import { AvisoFichaFirmada } from '@/features/alta/components/AvisoFichaFirmada'
import { FichaFirmadaDireccion } from '@/features/alta/components/FichaFirmadaDireccion'
import { leerEstadoFirmaFicha, leerUltimaFirmaFicha } from '@/features/alta/lib/ficha-firmada'
import { AvanceAltaCard } from '@/features/matriculas/components/AvanceAltaCard'
import { leerPeticionServicios } from '@/features/peticion-servicios/queries/leer-peticion-servicios'
import { getAltasSinTerminar } from '@/features/matriculas/queries/get-altas-sin-terminar'
import { getAvanceAltas } from '@/features/matriculas/queries/get-avance-alta'
import { AbrirConversacionDireccionButton } from '@/features/messaging/components/AbrirConversacionDireccionButton'
import { FirmantesNinoFicha } from '@/features/ninos/components/FirmantesNinoFicha'
import { DarDeBajaNinoButton } from '@/features/ninos/components/DarDeBajaNinoButton'
import { ReincorporarNinoButton } from '@/features/ninos/components/ReincorporarNinoButton'
import { getAulasCursoActivo } from '@/features/aulas/queries/get-aulas-curso-activo'
import { NuevoRecordatorioContextual } from '@/features/recordatorios/components/NuevoRecordatorioContextual'
import { EstadoRetencionNino } from '@/features/retencion/components/EstadoRetencionNino'
import { getEstadoRetencionNino } from '@/features/retencion/queries/get-estado-retencion-nino'
import { EmptyState } from '@/shared/components/EmptyState'
import { DocumentosCentroNino } from '@/features/documentos-centro/components/DocumentosCentroNino'
import {
  leerDocumentosNino,
  modoFirmaDocumento,
} from '@/features/documentos-centro/lib/firmar-documentos'
import { etiquetaIdiomaPrincipal, idiomasVisibles } from '@/shared/lib/idioma-centinela'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

interface PageProps {
  params: Promise<{ id: string; locale: string }>
  searchParams: Promise<{ tab?: string }>
}

/** Las pestañas a las que se puede llegar con `?tab=` (el inicio lleva a «documentacion», 4c). */
const PESTANAS = ['personales', 'medica', 'pedagogico', 'vinculos', 'matriculas', 'documentacion']

export default async function NinoDetallePage({ params, searchParams }: PageProps) {
  const { id, locale } = await params
  const { tab } = await searchParams
  const pestana = tab && PESTANAS.includes(tab) ? tab : 'personales'
  const t = await getTranslations('admin.ninos')
  const tMed = await getTranslations('medico')
  const tFicha = await getTranslations('messages.ficha_nino')
  const tExport = await getTranslations('export')
  const tPed = await getTranslations('pedagogico')
  const tFotos = await getTranslations('fotos.nino')
  // F-3-E — en la ficha de Dirección se pueden abrir también los archivados (baja),
  // en solo-lectura. La RLS admin ya lo gatea; el tutor y el alta siguen dando notFound.
  const nino = await getNinoById(id, { incluirArchivado: true })
  if (!nino) notFound()
  const archivado = nino.deleted_at !== null

  const foto = await firmarFotoNino(nino.foto_url)
  // Los exports RGPD de Dirección son de la admin del centro DEL NIÑO (`export_datos_sujeto`);
  // a una directora la BD le daría un export recortado, como a la profe.
  // Y desde ese centro (2026-11-30, los centros no se cruzan): el export sale del centro de la sesión.
  const estado = await getEstadoCentro()
  const enSuCentro = estado.tipo === 'activo' && estado.contexto.centroId === nino.centro_id
  // La persona entera, de todos sus centros (art. 15 que llega por escrito): solo el superusuario.
  const { comoDireccion: exportaComoDireccion, entera: exportaEntera } = exportsDeLaFicha(
    estado,
    nino.centro_id,
    enSuCentro ? await contextoEnCentro(nino.centro_id) : null
  )

  const supabase = await createClient()
  // Lo de gestión (notas de Dirección y los campos del alta) no se lee de la tabla desde
  // `20270115130000`: sale por `ficha_gestion_ninos`, que a la Dirección del centro le contesta
  // siempre. Si la lectura falla o no trae la fila, se dice; nunca rayas como si no hubiera nada.
  const gestion = await leerFichaGestionDe(supabase, id)
  const campos5b = gestion ? { ...gestion, lugar_nacimiento: nino.lugar_nacimiento } : null
  // Fase 7: la tarjeta sanitaria (`sip_de_ninos`). `undefined` (no le toca) no pasa aquí: la
  // Dirección del centro la lee siempre; se trata como fallo de lectura.
  const tarjeta = (await leerTarjetaSanitariaDe(supabase, id)) ?? null
  const urlTarjeta = tarjeta?.sip_documento_path
    ? await firmarRuta(supabase, BUCKET_SIP_NINOS, tarjeta.sip_documento_path)
    : null
  const tMenor = await getTranslations('alta.menor')
  const comoNosConocio = campos5b?.como_nos_conocio
    ? campos5b.como_nos_conocio === 'otro'
      ? `${tMenor('como_nos_conocio_opciones.otro')}: ${campos5b.como_nos_conocio_otro ?? ''}`
      : tMenor(`como_nos_conocio_opciones.${campos5b.como_nos_conocio}`)
    : '—'
  const [{ data: vinculos, error }, info, matriculas, historico, lecturaPed, altaDoc, retencion] =
    await Promise.all([
      supabase
        .from('vinculos_familiares')
        .select(
          'id, tipo_vinculo, parentesco, descripcion_parentesco, usuario_id, usuario:usuarios!inner(nombre_completo)'
        )
        .eq('nino_id', id)
        .is('deleted_at', null),
      getInfoMedica(id, 'ficha'),
      getMatriculasPorNino(id),
      getHistoricoMatriculas(id),
      getDatosPedagogicos(id),
      getAltaDocumentacion(id),
      // Qué pasa con cada dato y cuándo (20261211120000): lo decide la BD; sin respuesta, no sale.
      getEstadoRetencionNino(id),
    ])
  if (error) throw new LecturaFallida('NinoDetallePage', error)
  // Sin leerlos no se ofrece el formulario, que guarda el estado entero: abriría con los valores por
  // defecto y pisaría lo guardado (2026-11-12, medido). Se dice.
  const pedNoLeidos = !lecturaPed.leidos
  const datosPed = lecturaPed.leidos ? lecturaPed.datos : null
  // Quién ha leído la ficha médica: la Dirección siempre, también con el niño de baja (y la familia,
  // en la suya). Decide la BD: a quien no, `no_autorizado` y la sección no sale. Después de leerla,
  // para que salga también esta lectura.
  const lecturas = await getLecturasFichaMedica(id)

  // Los documentos del centro (fase 4, 4c): lo que le toca firmar al niño y, sin vínculo, la firma
  // en papel. El modo lo decide el servidor con la regla de firmar (`modoFirmaDocumento`), y lo
  // vuelve a decidir al firmar.
  const sesionUser = { user: await usuarioOLanza(supabase, 'app/admin/ninos/[id]/page') }
  const [documentosCentro, modoFirma] = await Promise.all([
    leerDocumentosNino(supabase, id),
    sesionUser.user ? modoFirmaDocumento(supabase, id, sesionUser.user.id) : null,
  ])

  const matriculaActiva = matriculas.find((m) => m.fecha_baja === null)
  // Datos de baja para el banner de archivado: la última matrícula cerrada.
  const ultimaBaja = matriculas
    .filter((m) => m.estado === 'baja')
    .sort((a, b) => (b.fecha_baja ?? '').localeCompare(a.fecha_baja ?? ''))[0]
  const initials =
    (nino.nombre.charAt(0) + ((nino.apellidos ?? '').charAt(0) || '')).toUpperCase() || '?'

  // Avance del alta (P3c) — solo relevante mientras la matrícula no está 'activa'.
  const enAlta = matriculaActiva?.estado === 'pendiente' || matriculaActiva?.estado === 'lista'
  // Lo que lleva hecho el alta: lo mismo que la lista de altas en proceso (`getAvanceAltas`), sacado
  // de lo que hizo la familia. La identidad no cuenta: la pone la invitación.
  const avance = enAlta
    ? ((await getAvanceAltas(supabase, nino.centro_id, [id]))?.get(id) ?? null)
    : null
  // Fase 8b: la petición de servicios, para verla y corregirla al validar. `null` fuera del alta.
  const peticionServicios = enAlta ? await leerPeticionServicios(supabase, id) : null
  // Fase 9: los gastos de gestión del curso del alta. Siempre (no solo en el alta): Dirección marca
  // el cobro cuando quiere. El justificante, con un enlace firmado con la sesión (la RLS del bucket).
  const gastosLeidos = await leerGastosGestion(supabase, id)
  const urlsJustificante: Record<string, string | null> = {}
  if (gastosLeidos.ok)
    for (const g of gastosLeidos.gastos)
      urlsJustificante[g.cursoId] = g.justificantePath
        ? await firmarRuta(supabase, BUCKET_JUSTIFICANTES_GESTION, g.justificantePath)
        : null
  // El alta sin terminar (20261209120000): su estado y el botón, solo con la matrícula pendiente.
  // Censo C: `'no_leido'` si la lectura falló (la tarjeta lo dice); antes quedaba como si no hubiera nada.
  const altasDelCentro =
    matriculaActiva?.estado === 'pendiente'
      ? await getAltasSinTerminar(supabase, nino.centro_id)
      : undefined
  const sinTerminar =
    altasDelCentro === null ? ('no_leido' as const) : altasDelCentro?.find((a) => a.ninoId === id)

  // Fase 10b-2: la ficha firmada, a Dirección. Con la matrícula en `lista` y la firma vigente, cambiar un
  // dato firmado la deja sin valor: se avisa ANTES de los formularios que lo cambian (2026-11-17).
  const [firmaEstado, firmaUltima] = await Promise.all([
    leerEstadoFirmaFicha(supabase, id),
    leerUltimaFirmaFicha(supabase, id),
  ])
  const estadoFirma = firmaEstado.ok ? firmaEstado.data : null
  const avisoFirma = matriculaActiva?.estado === 'lista' && estadoFirma?.vigente === true

  // F-3-F: para reincorporar (desarchivar) se elige aula del curso activo. Solo se
  // consulta en la ficha de un archivado (donde aparece el botón). Vacío ⇒ sin curso activo.
  const aulasReincorporar = archivado
    ? (await getAulasCursoActivo(nino.centro_id)).map((a) => ({ id: a.id, nombre: a.nombre }))
    : []

  return (
    <div className="space-y-6">
      <Link
        href={`/${locale}/admin/ninos`}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium"
      >
        <ChevronLeftIcon className="size-4" />
        {t('title')}
      </Link>

      <header className="bg-card border-border/60 flex flex-wrap items-center gap-4 rounded-2xl border p-5 shadow-md">
        <div className="bg-primary-100 text-primary-700 flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-xl font-bold">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-h2 text-foreground truncate">
            {nino.nombre}
            {nino.apellidos ? ` ${nino.apellidos}` : ''}
          </h1>
          <p className="text-muted-foreground text-sm">
            {t('fields.fecha_nacimiento')}: {nino.fecha_nacimiento ?? '—'}
          </p>
        </div>
        {matriculaActiva?.estado === 'pendiente' ? (
          <Badge variant="info">{t('badge.alta_en_curso')}</Badge>
        ) : matriculaActiva?.estado === 'lista' ? (
          <Badge variant="success">{t('badge.alta_pendiente_validacion')}</Badge>
        ) : (
          matriculaActiva && <Badge variant="warm">{matriculaActiva.aula_nombre}</Badge>
        )}
        {/* F-3-E: en un niño ARCHIVADO (baja) la ficha es solo-lectura → se ocultan
            TODAS las acciones de escritura (recordatorio, export, dar de baja). */}
        {!archivado && (
          <>
            {/* F6-C-3: crear un recordatorio "familia concreta" sobre este niño,
                con destino + niño preseleccionados. Rol admin (área /admin). */}
            <NuevoRecordatorioContextual
              locale={locale}
              rol="admin"
              centroId={nino.centro_id}
              preset={{ destinatario: 'familia_individual', nino_id: id }}
            />
            {/* F11-A5: export RGPD del niño a petición de acceso (la admin del centro). */}
            {exportaComoDireccion && (
              <ExportButton
                href={`/${locale}/export/nino/${id}`}
                label={tExport('exportar_nino')}
                filename={`nido-export-nino.zip`}
                size="sm"
              />
            )}
            {/* F-3-D: baja intra-curso (dirección). Archiva al niño y corta el acceso de
                sus tutores si es hijo único. Doble gate anti-accidente en el diálogo. */}
            <DarDeBajaNinoButton
              ninoId={id}
              centroId={nino.centro_id}
              nombreCompleto={`${nino.nombre}${nino.apellidos ? ` ${nino.apellidos}` : ''}`}
              locale={locale}
            />
          </>
        )}
        {/* F5B-Item1: el botón "Escribir a la familia" del header se
            eliminó para admin. Para admin, el acceso a la conversación
            con la dirección está ahora en `/messages` tab Dirección
            (split-view con lista de tutores) y, alternativamente, en la
            tabla Vínculos de esta misma ficha (botón por tutor). El
            redirector `/messages/nino/[id]` se conserva: profe lo usa
            desde NinoAgendaCard y family lo usa desde su ficha del niño. */}
      </header>

      {archivado && (
        <div className="border-warm-300 bg-warm-100 text-warm-800 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border-l-4 px-4 py-3 text-sm">
          <ArchiveIcon className="size-4 shrink-0" />
          <span className="font-semibold">{t('archivo.banner_titulo')}</span>
          {ultimaBaja?.fecha_baja && <span>· {ultimaBaja.fecha_baja}</span>}
          {ultimaBaja?.motivo_baja && (
            <span className="text-warm-700">· {ultimaBaja.motivo_baja}</span>
          )}
          {/* F-3-F: reincorporar (desarchivar) al niño. Doble gate (aula del curso
              activo + teclear el nombre). Abre una matrícula nueva; el historial queda. */}
          <div className="ml-auto">
            <ReincorporarNinoButton
              ninoId={id}
              nombreCompleto={`${nino.nombre}${nino.apellidos ? ` ${nino.apellidos}` : ''}`}
              aulas={aulasReincorporar}
            />
          </div>
        </div>
      )}

      {retencion && <EstadoRetencionNino estado={retencion} ninoId={id} />}

      <FichaFirmadaDireccion
        ninoId={id}
        estado={estadoFirma}
        ultima={firmaUltima.ok ? firmaUltima.data : null}
      />

      {avisoFirma && <AvisoFichaFirmada />}
      {enAlta && matriculaActiva && (
        <AvanceAltaCard
          estado={matriculaActiva.estado as 'pendiente' | 'lista'}
          matriculaId={matriculaActiva.id}
          avance={avance}
          pedagogicos={datosPedagogicosContestados(datosPed)}
          sinTerminar={sinTerminar}
          servicios={
            peticionServicios === null
              ? undefined
              : peticionServicios.ok
                ? {
                    ninoId: id,
                    opciones: peticionServicios.opciones,
                    respuestas: peticionServicios.respuestas,
                  }
                : null
          }
          locale={locale}
        />
      )}

      {(!gastosLeidos.ok || gastosLeidos.gastos.length > 0) && (
        <GastosGestionDireccion
          locale={locale}
          ninoId={id}
          gastos={gastosLeidos.ok ? gastosLeidos.gastos : null}
          urlsJustificante={urlsJustificante}
        />
      )}

      <Tabs defaultValue={pestana}>
        <TabsList>
          <TabsTrigger value="personales">
            <InfoIcon className="size-4" />
            {t('tabs.personales')}
          </TabsTrigger>
          <TabsTrigger value="medica">
            <HeartIcon className="size-4" />
            {t('tabs.medica')}
          </TabsTrigger>
          <TabsTrigger value="pedagogico">
            <BookOpenIcon className="size-4" />
            {t('tabs.pedagogico')}
          </TabsTrigger>
          <TabsTrigger value="vinculos">
            <UsersIcon className="size-4" />
            {t('tabs.vinculos')}
          </TabsTrigger>
          <TabsTrigger value="matriculas">
            <GraduationCapIcon className="size-4" />
            {t('tabs.matriculas')}
          </TabsTrigger>
          <TabsTrigger value="documentacion">
            <FileTextIcon className="size-4" />
            {t('tabs.documentacion')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="personales" className="space-y-3 pt-3">
          {avisoFirma && <AvisoFichaFirmada />}
          <Card>
            <CardContent className="space-y-2 text-sm">
              <Row k={t('fields.nombre')} v={nino.nombre} />
              <Row k={t('fields.apellidos')} v={nino.apellidos ?? '—'} />
              <Row k={t('fields.fecha_nacimiento')} v={nino.fecha_nacimiento ?? '—'} />
              <Row k={t('fields.sexo')} v={nino.sexo ?? '—'} />
              <Row
                k={t('fields.idioma_principal')}
                v={etiquetaIdiomaPrincipal(nino.idioma_principal)}
              />
              <Row k={t('fields.nacionalidad')} v={nino.nacionalidad ?? '—'} />
              {!campos5b ? (
                <p className="text-muted-foreground text-xs" data-testid="campos-5b-sin-lectura">
                  {t('fields.campos_alta_sin_lectura')}
                </p>
              ) : (
                <>
                  <Row k={t('fields.lugar_nacimiento')} v={campos5b.lugar_nacimiento ?? '—'} />
                  <Row k={t('fields.dni')} v={campos5b.dni ?? '—'} />
                  <Row
                    k={t('fields.hermanos')}
                    v={
                      campos5b.hermanos_total != null && campos5b.hermanos_lugar != null
                        ? t('fields.hermanos_valor', {
                            lugar: campos5b.hermanos_lugar,
                            total: campos5b.hermanos_total,
                          })
                        : '—'
                    }
                  />
                  <Row k={t('fields.provincia')} v={campos5b.direccion_provincia ?? '—'} />
                  <Row
                    k={t('fields.observaciones_familia')}
                    v={campos5b.observaciones_familia ?? '—'}
                  />
                  <Row k={t('fields.como_nos_conocio')} v={comoNosConocio} />
                </>
              )}
              <Row
                k={t('fields.notas_admin')}
                v={campos5b ? (campos5b.notas_admin ?? '—') : t('fields.campos_alta_sin_lectura')}
              />
              {/* Decisión del responsable del 2026-11-02: las notas salen en el export art. 15
                  de la familia. Hoy la app no tiene dónde escribirlas; el aviso va donde se ven. */}
              <p className="text-muted-foreground text-xs">{t('fields.notas_admin_aviso')}</p>
            </CardContent>
          </Card>
          {/* Quién firma su documentación (decisión de Jose del 2026-12-03). En archivado, solo lectura. */}
          <Card>
            <CardContent className="pt-1 text-sm">
              <FirmantesNinoFicha
                ninoId={nino.id}
                ambos={nino.requiere_ambos_firmantes}
                soloLectura={archivado}
              />
            </CardContent>
          </Card>
          {/* F-3-E: la foto es de escritura → oculta en archivado. El consentimiento de
              imagen ya NO se gestiona a mano aquí (IU-1): el flag se deriva del consent. */}
          {!archivado && (
            <Card>
              <CardContent className="space-y-4 pt-1">
                <h3 className="text-h3 text-foreground">{t('fotos.titulo')}</h3>
                {/* IU-3: mismo gate que enforza el route handler (`puede_aparecer_en_fotos`).
                    Avisado ANTES de subir: si no, el navegador sube la foto entera para
                    recibir un 403 (15-20 s con una foto de móvil). */}
                <SubirFotoNino
                  ninoId={nino.id}
                  locale={locale}
                  initialUrl={foto.urlMiniatura ?? foto.url}
                  alt={`${nino.nombre} ${nino.apellidos ?? ''}`.trim()}
                  bloqueado={!nino.puede_aparecer_en_fotos}
                  motivoBloqueo={tFotos('requiere_autorizacion')}
                />
                {/* IU-4: revocar el consent de imagen oculta al niño de las fotos y elimina
                    su perfil. Solo se ofrece si hoy puede aparecer (consent vigente). */}
                {/* Censo C (2026-11-25): sin permiso de imagen y con la foto guardada. Es lo que
                    deja un revocar cuyo borrado del fichero falló (ahora no se traga: la foto
                    se queda y se ve aquí), y se puede repetir. */}
                {!nino.puede_aparecer_en_fotos && nino.foto_url && (
                  <div className="border-t pt-4" data-testid="foto-sin-permiso">
                    <p className="text-warning-700 mb-2 text-xs" role="status">
                      {t('fotos.foto_sin_permiso.aviso_ficha', {
                        nombre: `${nino.nombre} ${nino.apellidos ?? ''}`.trim(),
                      })}
                    </p>
                    <RevocarImagenNinoButton
                      ninoId={nino.id}
                      nombreCompleto={`${nino.nombre} ${nino.apellidos ?? ''}`.trim()}
                      textos="admin.ninos.fotos.foto_sin_permiso"
                    />
                  </div>
                )}
                {nino.puede_aparecer_en_fotos && (
                  <div className="border-t pt-4">
                    <p className="text-muted-foreground mb-2 text-xs">
                      {t('fotos.revocar.explicacion')}
                    </p>
                    <RevocarImagenNinoButton
                      ninoId={nino.id}
                      nombreCompleto={`${nino.nombre} ${nino.apellidos ?? ''}`.trim()}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="medica" className="space-y-3 pt-3">
          {avisoFirma && <AvisoFichaFirmada />}
          <Card>
            <CardContent className="space-y-3 text-sm">
              <p className="text-muted-foreground border-info-300 bg-info-100 text-info-700 border-l-4 px-3 py-2 text-xs">
                {tMed('aviso_cifrado')}
              </p>
              {info && 'noLeida' in info ? (
                <p className="text-destructive text-sm" role="alert" data-testid="medica-no-leida">
                  {t('medica_no_leida')}
                </p>
              ) : info && 'bloqueadaDesde' in info ? (
                <FichaMedicaBloqueada desde={info.bloqueadaDesde} paraDireccion />
              ) : info ? (
                <>
                  <Row k={t('fields.alergias_graves')} v={info.alergias_graves ?? '—'} />
                  <Row k={t('fields.notas_emergencia')} v={info.notas_emergencia ?? '—'} />
                  <Row k={t('fields.medicacion_habitual')} v={info.medicacion_habitual ?? '—'} />
                  <Row k={t('fields.alergias_leves')} v={info.alergias_leves ?? '—'} />
                  <Row k={t('fields.medico_familia')} v={info.medico_familia ?? '—'} />
                  <Row k={t('fields.telefono_emergencia')} v={info.telefono_emergencia ?? '—'} />
                </>
              ) : (
                <EmptyState icon={<HeartIcon strokeWidth={1.75} />} title={t('medica_vacia')} />
              )}
            </CardContent>
          </Card>
          <LecturasFichaMedica
            registro={lecturas}
            descarga={{ href: `/${locale}/export/lecturas-ficha-medica/${id}`, para: 'entregar' }}
          />
        </TabsContent>

        <TabsContent value="pedagogico" className="space-y-3 pt-3">
          {avisoFirma && <AvisoFichaFirmada />}
          {pedNoLeidos ? (
            <p
              className="text-destructive text-sm"
              role="alert"
              data-testid="pedagogicos-no-leidos"
            >
              {tPed('no_leidos')}
            </p>
          ) : archivado ? (
            // F-3-E: en archivado, el form editable se sustituye por lectura.
            datosPed ? (
              <Card>
                <CardContent className="space-y-2 text-sm">
                  <Row
                    k={tPed('fields.lactancia_estado')}
                    v={
                      datosPed.lactancia_estado
                        ? tPed(`lactancia_opciones.${datosPed.lactancia_estado}`)
                        : '—'
                    }
                  />
                  <Row
                    k={tPed('fields.control_esfinteres')}
                    v={
                      datosPed.control_esfinteres
                        ? tPed(`control_esfinteres_opciones.${datosPed.control_esfinteres}`)
                        : '—'
                    }
                  />
                  <Row
                    k={tPed('fields.siesta_horario_habitual')}
                    v={datosPed.siesta_horario_habitual ?? '—'}
                  />
                  <Row
                    k={tPed('fields.tipo_alimentacion')}
                    v={
                      datosPed.tipo_alimentacion
                        ? tPed(`alimentacion_opciones.${datosPed.tipo_alimentacion}`)
                        : '—'
                    }
                  />
                  <Row
                    k={tPed('fields.idiomas_casa')}
                    v={idiomasVisibles(datosPed.idiomas_casa).join(', ') || '—'}
                  />
                  <Row
                    k={tPed('fields.tiene_hermanos_en_centro')}
                    v={datosPed.tiene_hermanos_en_centro ? tPed('si') : tPed('no')}
                  />
                </CardContent>
              </Card>
            ) : (
              <Card>
                <EmptyState
                  icon={<BookOpenIcon strokeWidth={1.75} />}
                  title={tPed('vacio_title')}
                />
              </Card>
            )
          ) : (
            <DatosPedagogicosTab
              ninoId={id}
              locale={locale}
              initial={
                datosPed
                  ? {
                      nino_id: datosPed.nino_id,
                      lactancia_estado: datosPed.lactancia_estado,
                      lactancia_observaciones: datosPed.lactancia_observaciones,
                      control_esfinteres: datosPed.control_esfinteres,
                      control_esfinteres_observaciones: datosPed.control_esfinteres_observaciones,
                      siesta_horario_habitual: datosPed.siesta_horario_habitual,
                      siesta_numero_diario: datosPed.siesta_numero_diario,
                      siesta_observaciones: datosPed.siesta_observaciones,
                      tipo_alimentacion: datosPed.tipo_alimentacion,
                      alimentacion_observaciones: datosPed.alimentacion_observaciones,
                      idiomas_casa: datosPed.idiomas_casa,
                      tiene_hermanos_en_centro: datosPed.tiene_hermanos_en_centro,
                    }
                  : null
              }
            />
          )}
        </TabsContent>

        <TabsContent value="vinculos" className="pt-3">
          {!vinculos || vinculos.length === 0 ? (
            <Card>
              <EmptyState icon={<UsersIcon strokeWidth={1.75} />} title={t('vinculos_vacios')} />
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('fields.tipo_vinculo')}</TableHead>
                    <TableHead>{t('fields.parentesco')}</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">{tFicha('escribir_familia')}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {vinculos.map((v) => {
                    const esTutor =
                      v.tipo_vinculo === 'tutor_legal_principal' ||
                      v.tipo_vinculo === 'tutor_legal_secundario' ||
                      v.tipo_vinculo === 'autorizado'
                    const nombre = v.usuario?.nombre_completo ?? ''
                    return (
                      <TableRow key={v.id}>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <Badge variant="warm" className="w-fit">
                              {v.tipo_vinculo}
                            </Badge>
                            {nombre && (
                              <span className="text-muted-foreground text-xs">{nombre}</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {v.parentesco}
                          {v.descripcion_parentesco ? ` (${v.descripcion_parentesco})` : ''}
                        </TableCell>
                        <TableCell className="text-right">
                          {/* F-3-E: acciones (export tutor, escribir a familia) ocultas en archivado. */}
                          {!archivado && (
                            <div className="flex justify-end gap-2">
                              {exportaComoDireccion && v.usuario_id && (
                                <ExportButton
                                  href={`/${locale}/export/usuario/${v.usuario_id}`}
                                  label={tExport('exportar_usuario')}
                                  filename="nido-export-usuario.zip"
                                  variant="ghost"
                                  size="sm"
                                />
                              )}
                              {exportaEntera && v.usuario_id && (
                                <ExportButton
                                  href={`/${locale}/export/usuario/${v.usuario_id}?alcance=persona`}
                                  label={tExport('exportar_usuario_entero')}
                                  filename="nido-export-usuario-entero.zip"
                                  variant="ghost"
                                  size="sm"
                                />
                              )}
                              {esTutor && v.usuario_id && (
                                <AbrirConversacionDireccionButton
                                  tutorId={v.usuario_id}
                                  centroId={nino.centro_id}
                                  locale={locale}
                                />
                              )}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        {/* F-8: la tab "Matrículas" se reconstruye como HISTÓRICO agrupado por curso
            académico (recorrido por aulas/cursos). Solo lectura: se muestra igual en la
            ficha normal y en la archivada (F-3-E-1). */}
        <TabsContent value="matriculas" className="pt-3">
          <HistorialMatriculas tramos={historico} />
        </TabsContent>

        <TabsContent value="documentacion" className="pt-3">
          <div className="space-y-4">
            {!archivado && (
              <DocumentosCentroNino
                locale={locale}
                ninoId={id}
                lectura={documentosCentro}
                modoDireccion={modoFirma !== 'digital'}
              />
            )}
            <AltaDocumentacionTab data={altaDoc} locale={locale} />
            {!archivado && (
              <TarjetaSanitariaCard
                locale={locale}
                ninoId={id}
                tarjeta={tarjeta}
                urlImagen={urlTarjeta}
              />
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-dashed border-neutral-200 pb-2 last:border-b-0 last:pb-0 sm:flex-row sm:items-baseline sm:gap-4">
      <span className="text-muted-foreground w-48 shrink-0 text-xs font-medium tracking-wide uppercase">
        {k}
      </span>
      <span className="text-foreground break-words">{v}</span>
    </div>
  )
}
