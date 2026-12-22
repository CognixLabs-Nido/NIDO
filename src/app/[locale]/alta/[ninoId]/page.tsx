import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { getAutorizacionDetalle } from '@/features/autorizaciones/queries/get-autorizacion-detalle'
import { getCurrentUser } from '@/features/auth/queries/get-current-user'
import { AvisoCentroDistinto } from '@/features/centros/components/AvisoCentroDistinto'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { getDatosPedagogicos } from '@/features/datos-pedagogicos/queries/get-datos-pedagogicos'
import { firmarFotoNino } from '@/features/ninos/queries/get-foto-nino'
import { getNinoById, leerInfoMedicaParaEditar } from '@/features/ninos/queries/get-ninos'
import { leerFichaGestion } from '@/features/ninos/lib/ficha-gestion'
import { leerTarjetaSanitariaDe } from '@/features/ninos/lib/tarjeta-sanitaria'
import { BUCKET_DNI_TUTORES, BUCKET_LIBRO_FAMILIA, firmarRuta } from '@/shared/lib/adjuntos/storage'

import { AvisoFichaFirmada } from '@/features/alta/components/AvisoFichaFirmada'
import { leerEstadoFirmaFicha } from '@/features/alta/lib/ficha-firmada'
import { AltaCompletadaScreen } from '@/features/alta/components/AltaCompletadaScreen'
import { AltaTutorWizard } from '@/features/alta/components/AltaTutorWizard'
import { getMandatoDelAlta } from '@/features/alta/queries/get-mandato-del-alta'
import { mandatoSeFirmaSobreFondo } from '@/features/alta/lib/mandato-v3-servidor'
import { familiaTieneMandatoActivo } from '@/features/alta/queries/get-mandato-familia'
import { resolverEntradaAlta } from '@/features/alta/lib/entrada-alta'
import { resolverSalidaAlta } from '@/features/alta/lib/salida-alta'
import { puedeConsentirImagenAlta } from '@/features/alta/lib/consentimiento-imagen-alta'
import { leerRespuestaImagen, type RespuestaImagen } from '@/features/alta/lib/respuesta-imagen'
import { leerTutoresLegalesConCuenta } from '@/features/alta/lib/gate-alta'
import type { TutorImagenPapel } from '@/features/alta/components/RespuestaImagenAlta'
import { PASO_MIN_AUTENTICADO } from '@/features/alta/lib/estado-alta'
import { estadoMatriculaVigente } from '@/features/alta/lib/matricula-vigente'
import { resolverReutilizacionFamilia } from '@/features/alta/lib/reutilizacion-familia'
import { leerTutoresDeNino } from '@/features/alta/lib/tutores-familia'
import { leerDocumentosNino } from '@/features/documentos-centro/lib/firmar-documentos'

import type { MandatoSepaInicial } from '@/features/alta/components/PasoSepa'
import type { DatosTutorInicial } from '@/features/alta/components/PasoTutor'
import type { DatosPedagogicosInput } from '@/features/datos-pedagogicos/schemas/datos-pedagogicos'
import type { EstadoCivil } from '@/features/alta/schemas/alta-documentos'
import type { ImagenPanelData, MedicaInicial } from '@/features/alta/lib/tipos'
import { esFamiliaNuevaEnCentro } from '@/features/alta/queries/familia-nueva-en-centro'
import { leerPeticionServicios } from '@/features/peticion-servicios/queries/leer-peticion-servicios'
import { ofreceServicios } from '@/features/peticion-servicios/lib/peticion'
import { leerGastosGestion } from '@/features/gastos-gestion/queries/leer-gastos-gestion'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { logger } from '@/shared/lib/logger'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

interface PageProps {
  params: Promise<{ locale: string; ninoId: string }>
  searchParams: Promise<{ editar?: string }>
}

export const dynamic = 'force-dynamic'

/**
 * Wizard de alta del tutor (F11-G, 8 pasos). Esta ruta es la **entrada de reanudación**
 * (post-login): el paso `cuenta` se hizo en `/invitation/[token]`. Verifica tutela, gatea
 * por estado de matrícula y pre-carga lo persistido de cada paso (identidad + dirección,
 * pedagógicos, libro de familia, foto, panel de firma de imagen, documentos del centro, datos de los
 * tutores con sus DNIs, y los valores de familia que se propagan entre hermanos).
 */
export default async function AltaTutorPage({ params, searchParams }: PageProps) {
  const { locale, ninoId } = await params
  const { editar } = await searchParams

  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'app/alta/[ninoId]/page')
  if (!user) notFound()

  const nino = await getNinoById(ninoId)
  if (!nino) notFound()

  // Gate de entrada (PR-3b-2 · B1). Con vínculo de tutor legal → entrada normal de tutor; con
  // vínculo de autorizado → a su inicio (el alta es del tutor legal, 2026-11-11). Sin vínculo, admin DEL CENTRO DEL NIÑO → MODO DIRECCIÓN (carga de
  // documentación en papel; la firma va a nombre de la Directora, presencial — eso lo
  // cablea B2). Profe → su panel; resto (admin de OTRO centro, sin rol) → notFound. El
  // rol se ata a `nino.centro_id`, NO al centro genérico, para que un admin de otro
  // centro no entre. La decisión pura vive en `resolverEntradaAlta` (testeada aislada).
  const { data: vinculo, error: errVinculo } = await supabase
    .from('vinculos_familiares')
    .select('id, tipo_vinculo')
    .eq('nino_id', ninoId)
    .eq('usuario_id', user.id)
    .is('deleted_at', null)
    .maybeSingle()
  // Sin el vínculo leído, la entrada caería por el camino de Dirección o en notFound.
  if (errVinculo) throw new LecturaFallida('alta: vínculo', errVinculo)

  const tieneVinculo = vinculo !== null
  const entrada = resolverEntradaAlta({
    tipoVinculo: vinculo?.tipo_vinculo ?? null,
    // Solo consultamos el rol si NO hay vínculo (el tutor no necesita el lookup).
    // Rol en el CENTRO DEL NIÑO, no en el activo (la cabecera avisa si son distintos).
    rolEnCentroNino: tieneVinculo ? null : ((await contextoEnCentro(nino.centro_id))?.rol ?? null),
  })
  if (entrada.tipo === 'redirect') redirect(`/${locale}/${entrada.destino}`)
  if (entrada.tipo === 'notfound') notFound()
  const modoDireccion = entrada.tipo === 'direccion'
  // La sección de imagen solo la ve quien puede dar el consentimiento (tutor legal o Dirección).
  const puedeConsentirImagen = puedeConsentirImagenAlta({
    modoDireccion,
    tipoVinculo: vinculo?.tipo_vinculo ?? null,
  })

  // Varias matrículas vigentes posibles (activa + pendiente del curso siguiente): sin
  // `maybeSingle`, que con dos filas daba error y reabría el asistente a un alumno activo.
  const { data: matriculasVigentes, error: errMatriculas } = await supabase
    .from('matriculas')
    .select('estado')
    .eq('nino_id', ninoId)
    .is('fecha_baja', null)
    .is('deleted_at', null)
  // Sin leerlas, el estado sería «sin matrícula» y el asistente se reabriría a un alumno activo.
  if (errMatriculas) throw new LecturaFallida('alta: matrículas', errMatriculas)
  const estadoMatricula = estadoMatriculaVigente(matriculasVigentes ?? [])

  // Alta YA validada (matrícula 'activa'): el wizard solo se reabre en modo edición
  // (`?editar=1`). Sin ese flag, el tutor va a su panel. En modo edición, los write-paths
  // detectan `activa` y encolan en `cambios_pendientes` (decisión J) en vez de aplicar.
  if (estadoMatricula === 'activa' && editar !== '1') redirect(`/${locale}/family`)
  // Fase 10b-2: el estado de la firma de la ficha (tutor legal o Dirección). Si no se lee, no se avisa
  // ni se ofrece firmar: no se sabe, y el paso de firma lo volverá a mirar la base.
  const estadoFirma =
    estadoMatricula === 'pendiente' || estadoMatricula === 'lista'
      ? await leerEstadoFirmaFicha(supabase, ninoId)
      : null
  const firma = estadoFirma?.ok ? estadoFirma.data : null
  const { data: perfilUsuario, error: errPerfil } = await supabase
    .from('usuarios')
    .select('nombre_completo')
    .eq('id', user.id)
    .maybeSingle()
  if (errPerfil) throw new LecturaFallida('alta: perfil', errPerfil)
  const nombreUsuario = perfilUsuario?.nombre_completo ?? ''
  if (estadoMatricula === 'lista' && editar !== '1') {
    return (
      <AltaCompletadaScreen
        ninoNombre={nino.nombre}
        editarHref={`/${locale}/alta/${ninoId}?editar=1`}
        salida={resolverSalidaAlta(modoDireccion, locale)}
        ninoId={ninoId}
        firma={firma}
        modoDireccion={modoDireccion}
        nombreUsuario={nombreUsuario}
      />
    )
  }

  // Columnas nuevas de `ninos` (G-0): dirección del menor, libro de familia, estado civil. Las de
  // gestión no se leen de la tabla desde `20270115130000`: salen por `ficha_gestion_ninos`, que
  // aquí contesta siempre (al tutor legal y a la Dirección; el autorizado ya no llega aquí).
  const [{ data: ninoBase, error: errNinoBase }, gestionesFamilia, tarjeta] = await Promise.all([
    supabase.from('ninos').select('familia_id, lugar_nacimiento').eq('id', ninoId).maybeSingle(),
    leerFichaGestion(supabase, [ninoId]),
    // Fase 7: la tarjeta sanitaria, por `sip_de_ninos` (contesta al tutor legal y a la Dirección).
    leerTarjetaSanitariaDe(supabase, ninoId),
  ])
  const gestion = gestionesFamilia?.get(ninoId)
  // El formulario no guarda lo que no pudo leer (2026-11-11, medido): con esta lectura fallida el
  // asistente se pintaba con la ficha en blanco, y «Guardar» del paso del menor dejaba a null el
  // DNI, las observaciones, la dirección y «cómo nos conoció» —con el aviso de guardado—. Aquí solo
  // llegan el tutor legal y la Dirección del centro, a quienes las dos lecturas contestan siempre:
  // sin la fila no se sabe qué hay guardado, y no se pinta un formulario que lo pisaría.
  if (errNinoBase || !ninoBase || !gestion || !tarjeta) {
    throw new Error(
      `alta: la ficha del niño no se pudo leer (${errNinoBase?.message ?? (!ninoBase ? 'fila' : !gestion ? 'gestión' : 'tarjeta')})`
    )
  }
  const ninoExtra = { ...ninoBase, ...gestion }

  // Propagación entre hermanos: si el niño no tiene dirección/estado civil, se rellena por
  // defecto con el de otro hijo del tutor (riesgo de divergencia aceptado, decisión G-1). Solo
  // hermanos de ESTE centro: cada centro es un responsable del tratamiento distinto, y el alta de
  // un centro no lee la ficha que el tutor tiene en otro (decisión del responsable, Fase 5).
  const { data: hermanosVinc, error: errHermanos } = await supabase
    .from('vinculos_familiares')
    .select('nino_id, nino:ninos!inner(centro_id)')
    .eq('nino.centro_id', nino.centro_id)
    .eq('usuario_id', user.id)
    .is('deleted_at', null)
    .neq('nino_id', ninoId)
  // Degradación DELIBERADA (censo C, 2026-11-26): esto solo rellena por defecto. Sin leer a los hermanos
  // el campo sale vacío, nunca con otro valor, y la familia lo escribe; no se para el alta por un relleno.
  if (errHermanos) logger.warn('alta: hermanos (sin relleno por defecto)', errHermanos.code)
  const hermanosIds = errHermanos ? [] : (hermanosVinc ?? []).map((h) => h.nino_id)

  let hermanoEstadoCivil: EstadoCivil | null = null
  let hermanoDireccion: {
    direccion_calle: string | null
    direccion_numero: string | null
    direccion_cp: string | null
    direccion_ciudad: string | null
  } | null = null
  if (hermanosIds.length > 0) {
    // Solo los hermanos vivos de este centro (la tabla filtra) y de ellos, lo de gestión (la
    // función): la dirección y el estado civil de un hermano del que no se es tutor legal no vienen.
    const { data: hermanosVivos, error: errHermanosVivos } = await supabase
      .from('ninos')
      .select('id')
      .in('id', hermanosIds)
      .eq('centro_id', nino.centro_id)
      .is('deleted_at', null)
    // La misma degradación: sin ellos, sin relleno.
    const gestionHermanos = errHermanosVivos
      ? null
      : await leerFichaGestion(
          supabase,
          (hermanosVivos ?? []).map((h) => h.id)
        )
    for (const h of gestionHermanos?.values() ?? []) {
      if (!hermanoEstadoCivil && h.estado_civil_familia) hermanoEstadoCivil = h.estado_civil_familia
      if (!hermanoDireccion && h.direccion_calle) hermanoDireccion = h
    }
  }

  const direccionInicial = {
    direccion_calle: ninoExtra?.direccion_calle ?? hermanoDireccion?.direccion_calle ?? null,
    direccion_numero: ninoExtra?.direccion_numero ?? hermanoDireccion?.direccion_numero ?? null,
    direccion_cp: ninoExtra?.direccion_cp ?? hermanoDireccion?.direccion_cp ?? null,
    direccion_ciudad: ninoExtra?.direccion_ciudad ?? hermanoDireccion?.direccion_ciudad ?? null,
  }
  const familiaEstadoCivil: EstadoCivil | null =
    ninoExtra?.estado_civil_familia ?? hermanoEstadoCivil

  const libroFamiliaUrl = ninoExtra?.libro_familia_path
    ? await firmarRuta(supabase, BUCKET_LIBRO_FAMILIA, ninoExtra.libro_familia_path)
    : null

  // Datos de los tutores (principal/secundario) con su DNI firmado, desde el perfil
  // COMPARTIDO `familia_tutores` (F-2b-3), resuelto por la familia del niño.
  // Sin leer el perfil de los tutores no hay alta (como los documentos): el paso del tutor guarda los
  // seis campos, y sobre un perfil que no se leyó pisaba el nombre y vaciaba la dirección
  // (2026-11-12, medido); además, de él salen la reutilización del hermano y el gate.
  const lecturaTutores = await leerTutoresDeNino(supabase, ninoId)
  if (!lecturaTutores.leidos) throw new Error('alta: no se pudo leer familia_tutores')
  const tutoresRows = lecturaTutores.tutores
  const personalesLeidos = lecturaTutores.personalesLeidos

  async function aDatosTutor(
    tipo: 'tutor_legal_principal' | 'tutor_legal_secundario'
  ): Promise<DatosTutorInicial | null> {
    const row = tutoresRows.find((r) => r.tipo_vinculo === tipo)
    if (!row) return null
    const dniUrl = row.dni_documento_path
      ? await firmarRuta(supabase, BUCKET_DNI_TUTORES, row.dni_documento_path)
      : null
    return {
      email: row.email,
      nombre_completo: row.nombre_completo,
      direccion_calle: row.direccion_calle,
      direccion_numero: row.direccion_numero,
      direccion_cp: row.direccion_cp,
      direccion_ciudad: row.direccion_ciudad,
      dni_url: dniUrl,
      telefono: row.telefono,
      fecha_nacimiento: row.fecha_nacimiento,
      dni_numero: row.dni_numero,
      estudios: row.estudios,
      empresa: row.empresa,
      // Fase 6: lo que no se pudo leer no se ofrece a guardar (la pantalla lo dice). Un tutor con su
      // propia cuenta, visto por el otro, gestiona él sus datos.
      legibles: row.ve_personales,
      // Solo si la lectura funcionó: si falló, no es «lo gestiona el otro», es «no se pudo leer».
      gestionaElOtro:
        personalesLeidos && row.tiene_cuenta && row.usuario_id !== user?.id && !row.ve_personales,
    }
  }
  let datosTutor1 = await aDatosTutor('tutor_legal_principal')
  const datosTutor2 = await aDatosTutor('tutor_legal_secundario')

  // Prefill del tutor 1: nombre/email de su cuenta; dirección heredada de un hermano si falta.
  const perfil = await getCurrentUser()
  if (!datosTutor1) {
    datosTutor1 = {
      email: user.email ?? null,
      nombre_completo: perfil?.nombreCompleto ?? null,
      direccion_calle: hermanoDireccion?.direccion_calle ?? null,
      direccion_numero: hermanoDireccion?.direccion_numero ?? null,
      direccion_cp: hermanoDireccion?.direccion_cp ?? null,
      direccion_ciudad: hermanoDireccion?.direccion_ciudad ?? null,
      dni_url: null,
      telefono: null,
      fecha_nacimiento: null,
      dni_numero: null,
      estudios: null,
      empresa: null,
      legibles: true,
      gestionaElOtro: false,
    }
  }
  // Fase 6: el teléfono que dejó en la lista de espera pre-rellena el suyo, editable. La sesión del
  // tutor no lee `lista_espera` (solo la Dirección): se lee con el servidor SOLO ese teléfono, del
  // prospecto de ESTE niño, y solo si aún no tiene uno guardado; aquí ya se ha autorizado la entrada.
  if (datosTutor1.legibles && !datosTutor1.telefono) {
    const { data: prospecto, error: errProspecto } = await createServiceRoleClient()
      .from('lista_espera')
      .select('telefono_tutor')
      .eq('nino_id', ninoId)
      .maybeSingle()
    // Degradación DELIBERADA, como la de los hermanos: un relleno; sin él, el teléfono sale vacío.
    if (errProspecto)
      logger.warn('alta: teléfono de la lista de espera (sin relleno)', errProspecto.code)
    if (!errProspecto && prospecto?.telefono_tutor)
      datosTutor1 = { ...datosTutor1, telefono: prospecto.telefono_tutor }
  }

  // Sin leerlos, el paso no ofrece el formulario (guarda el estado entero: pisaría lo guardado con los
  // valores por defecto, 2026-11-12, medido) y lo dice; el paso pedagógico no es obligatorio.
  const lecturaPed = await getDatosPedagogicos(ninoId)
  const datosPed = lecturaPed.leidos ? lecturaPed.datos : null
  const datosPedagogicosInicial: DatosPedagogicosInput | null = datosPed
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

  // U-3: el acuse médico es POR NIÑO. El filtro por `nino_id` es lo que hace que el 2.º hijo
  // vea el checkbox sin marcar (el acuse del hermano ya no lo satisface), espejo del gate.
  const { data: consentMedico, error: errConsentMedico } = await supabase
    .from('consentimientos')
    .select('id')
    .eq('usuario_id', user.id)
    .eq('tipo', 'datos_medicos')
    .eq('nino_id', ninoId)
    .is('revocado_en', null)
    .limit(1)
    .maybeSingle()
  // Sin leerlo, la casilla saldría sin marcar a quien ya consintió.
  if (errConsentMedico) throw new LecturaFallida('alta: consentimiento médico', errConsentMedico)
  const consintioDatosMedicos = consentMedico !== null

  // El formulario no guarda la ficha médica que no pudo leer (2026-11-12, medido): con la lectura
  // fallida —o negada, sin `puede_ver_info_medica`— los pasos médicos abrían en blanco, y lo tecleado
  // sustituía lo guardado (y lo borrado lo vaciaba) sin que nadie lo hubiera visto. Sin leerla, el
  // paso de salud y emergencias (dos pasos hasta el 2026-12-21) lo dice y no guarda; se puede omitir.
  const medica = await leerInfoMedicaParaEditar(ninoId, 'alta')
  const medicaInicial: MedicaInicial | null = medica.leida ? medica.ficha : null

  const foto = await firmarFotoNino(nino.foto_url)

  // Panel de firma de imagen (instancia por niño, igual que el flujo previo).
  const imagenPanel = await panelFirma(supabase, nino.centro_id, ninoId, 'autorizacion_imagenes')
  const imagenSinPlantilla =
    imagenPanel === null && (await sinPlantilla(supabase, nino.centro_id, 'autorizacion_imagenes'))

  // Los documentos del centro (fase 4): lo que le toca firmar al niño, con la sesión. Las normas son
  // uno de ellos desde el 4b-2 (decisiones del 2026-11-06): ni la autorización de normas ni la casilla.
  // Si la lectura falla no hay alta: una lista vacía diría «no hay nada que firmar».
  const documentosCentro = await leerDocumentosNino(supabase, ninoId)
  if (!documentosCentro.ok) throw new Error(documentosCentro.error)
  // Imagen: ¿el niño puede salir en fotos? (`existe_consentimiento_imagen`: un «sí» vigente y ningún
  // «no», desde la 10a-2; habilita subir su foto). Y la respuesta de quien hace el alta, que es lo que
  // pide el cierre (fase 10: cada tutor responde por sí). Sin leerla no hay alta: «sin respuesta»
  // sería decirlo sin haberlo mirado.
  const { data: imagenConsentida, error: errImagen } = await supabase.rpc(
    'existe_consentimiento_imagen',
    {
      p_nino_id: ninoId,
    }
  )
  if (errImagen) throw new LecturaFallida('alta: consentimiento de imagen', errImagen)
  const imagenAceptado = imagenConsentida ?? false
  const miRespuesta = await leerRespuestaImagen(supabase, ninoId, user.id)
  if (!miRespuesta.ok) throw new Error('alta: la respuesta a la imagen no se lee')
  // Alta en papel (10b-2): la respuesta de imagen es del tutor legal que firmó el papel, anotada por
  // Dirección, nunca a su nombre (decisión del 2026-11-18). Los tutores legales con cuenta y su
  // respuesta; `null` si no se pudieron leer (la pantalla lo dice y no se anota nada).
  let tutoresImagenPapel: TutorImagenPapel[] | null = null
  if (modoDireccion) {
    const conCuenta = await leerTutoresLegalesConCuenta(supabase, ninoId)
    if (conCuenta) {
      const respuestas = await Promise.all(
        conCuenta.map((c) => leerRespuestaImagen(supabase, ninoId, c.usuarioId))
      )
      if (respuestas.every((r) => r.ok)) {
        tutoresImagenPapel = conCuenta.map((c, k) => ({
          usuarioId: c.usuarioId,
          nombre: tutoresRows.find((r) => r.usuario_id === c.usuarioId)?.nombre_completo ?? '—',
          respuesta: (respuestas[k] as { ok: true; respuesta: RespuestaImagen }).respuesta,
        }))
      }
    }
  }

  // SEPA (G-2): datos del centro (acreedor, con su CID desde el 0c-2) y mandato activo previo del
  // tutor 1 (titular).
  const { data: centro, error: errCentro } = await supabase
    .from('centros')
    .select('nombre, direccion, identificador_acreedor')
    .eq('id', nino.centro_id)
    .maybeSingle()
  // Sin el centro leído no se sabe si domicilia: montar el alta sin el paso SEPA le diría a la familia
  // que el centro no domicilia (C, 2026-11-23). Se lanza, como las otras lecturas de esta página.
  if (errCentro) throw new Error(`alta: no se pudo leer el centro: ${errCentro.message}`)
  // Con fondo del mandato, el PDF sale en castellano y el paso lo dice antes de firmar (en papel no hay PDF).
  const mandatoEnCastellano = !modoDireccion && (await mandatoSeFirmaSobreFondo(nino.centro_id))

  // El IBAN va cifrado (G-2bis) y no se pre-rellena: solo titular/identificador/PDF para el preview.
  // Sin leerlo, el paso diría que no hay mandato y pediría firmar otro: lanza.
  const mandatoRow = await getMandatoDelAlta(supabase, ninoId, user.id)
  const mandatoSepaInicial: MandatoSepaInicial | null = mandatoRow
    ? {
        titular: mandatoRow.titular,
        identificador: mandatoRow.identificador_mandato,
        // Sin enlace (2026-11-22): el PDF se abre por la ruta, que deja la lectura antes de servirlo.
        documentoUrl: mandatoRow.documento_path
          ? `/${locale}/mandato-sepa/${mandatoRow.id}?origen=alta`
          : null,
      }
    : null

  // F-2c-2: el mandato es de la FAMILIA. Si la familia del niño YA tiene uno activo (p. ej.
  // el 2º hijo, o un reintento del 1º), el paso SEPA muestra un INFORMATIVO enmascarado
  // (****{ultimos4}) sin re-pedir IBAN/firma. Se resuelve por familia (RLS del tutor).
  const mandatoFamilia = ninoExtra?.familia_id
    ? await familiaTieneMandatoActivo(ninoExtra.familia_id)
    : null

  // U-3 — "tutor ya existente": si este niño es el 2.º (o 3.º…) de la familia y el perfil
  // compartido del titular ya está completo, los pasos de FAMILIA (tutor 1, tutor 2, SEPA) se
  // presentan RESUELTOS —solo lectura, confirmables— en vez de en blanco. Lo por-niño (menor,
  // salud, imagen, documentos del centro) se sigue pidiendo entero. La decisión vive en la pieza pura.
  const tutor1Row = tutoresRows.find((r) => r.tipo_vinculo === 'tutor_legal_principal')
  const reutilizacion = resolverReutilizacionFamilia({
    tieneHermanos: hermanosIds.length > 0,
    tutor1ConNombre: Boolean(tutor1Row?.nombre_completo),
    tutor1ConDni: Boolean(tutor1Row?.dni_documento_path),
    mandatoFamiliaActivo: mandatoFamilia !== null,
  })

  // El wizard SIEMPRE arranca en el primer paso navegable (`acuses`) y recorre todo en orden;
  // la completitud la exige el gate de finalizar, no el arranque. (Antes un heurístico saltaba
  // a `medico`/`emergencia` según identidad + acuse médico y, como el alta nace con identidad
  // cargada, se saltaba acuses/menor/tutor en la primera entrada — bug de navegación.)
  const pasoInicial = PASO_MIN_AUTENTICADO

  // Fase 8b: lo que el centro ofrece al niño y lo ya contestado, con la sesión. Si no se puede leer,
  // el paso sale (no se sabe si hay servicios) y dice que no se ha podido cargar, sin ofrecer
  // guardar: la base no deja cerrar el alta sin contestar, así que no se cierra a ciegas.
  const peticion = await leerPeticionServicios(supabase, ninoId)

  // Fase 9: los gastos de gestión del curso del alta, con la sesión. Igual que los servicios: si no
  // se pueden leer, el paso sale y lo dice, sin ofrecer guardar (la base no cierra el alta sin ellos).
  const gastos = await leerGastosGestion(supabase, ninoId)

  // Fase 5b: «cómo nos has conocido» solo a familias nuevas en el centro (decidido el 2026-11-10),
  // o si ya está contestado (que se pueda corregir). Se cuenta después de autorizar (arriba).
  // Sin poder contar (`null`) no se pregunta: degradación DELIBERADA (decidido el 2026-11-26, spec
  // fallos-leidos-c.md): es una pregunta opcional, y preguntarla «por si acaso» molesta a una familia que
  // ya está en el centro, justo lo que se decidió que no pasara.
  const familiaNueva = ninoExtra?.familia_id
    ? await esFamiliaNuevaEnCentro(ninoId, ninoExtra.familia_id)
    : null
  const mostrarComoNosConocio = familiaNueva === true || Boolean(ninoExtra?.como_nos_conocio)

  const t = await getTranslations('alta')
  const enEdicionValidada = estadoMatricula === 'activa' && editar === '1'

  return (
    <div className="space-y-4">
      <AvisoCentroDistinto centroRegistroId={nino.centro_id} />
      <header className="space-y-1">
        <h1 className="text-h2">{t('titulo')}</h1>
        <p className="text-muted-foreground text-sm">{t('subtitulo', { nombre: nino.nombre })}</p>
      </header>
      {/* Fase 10b-2: la ficha está firmada y la firma vale; cambiar un dato firmado la deja sin valor. */}
      {estadoMatricula === 'lista' && editar === '1' && firma?.vigente && <AvisoFichaFirmada />}
      {enEdicionValidada && (
        <p className="border-accent-warm-300 bg-accent-warm-50 text-accent-warm-800 rounded-xl border p-3 text-sm">
          {t('edicion_validada_aviso')}
        </p>
      )}
      <AltaTutorWizard
        locale={locale}
        ninoId={ninoId}
        ninoNombre={nino.nombre}
        pasoInicial={pasoInicial}
        identidadInicial={{
          primer_apellido: nino.primer_apellido,
          segundo_apellido: nino.segundo_apellido,
          fecha_nacimiento: nino.fecha_nacimiento,
          sexo: nino.sexo,
          nacionalidad: nino.nacionalidad,
          idioma_principal: nino.idioma_principal,
          lugar_nacimiento: ninoExtra?.lugar_nacimiento ?? null,
          dni: ninoExtra?.dni ?? null,
          sip: tarjeta.sip,
          hermanos_total: ninoExtra?.hermanos_total ?? null,
          hermanos_lugar: ninoExtra?.hermanos_lugar ?? null,
          direccion_provincia: ninoExtra?.direccion_provincia ?? null,
          observaciones_familia: ninoExtra?.observaciones_familia ?? null,
          como_nos_conocio: ninoExtra?.como_nos_conocio ?? null,
          como_nos_conocio_otro: ninoExtra?.como_nos_conocio_otro ?? null,
        }}
        mostrarComoNosConocio={mostrarComoNosConocio}
        direccionInicial={direccionInicial}
        datosPedagogicosInicial={datosPedagogicosInicial}
        datosPedagogicosLeidos={lecturaPed.leidos}
        libroFamiliaUrl={libroFamiliaUrl}
        consintioDatosMedicos={consintioDatosMedicos}
        medicaInicial={medicaInicial}
        medicaLeida={medica.leida}
        fotoInicialUrl={foto.url ?? foto.urlMiniatura}
        imagenPanel={imagenPanel}
        imagenSinPlantilla={imagenSinPlantilla}
        documentosCentro={documentosCentro.data}
        centroTieneDocumentos={documentosCentro.data.length > 0}
        imagenAceptado={imagenAceptado}
        miRespuestaImagen={miRespuesta.respuesta}
        tutoresImagenPapel={tutoresImagenPapel}
        familiaEstadoCivil={familiaEstadoCivil}
        datosTutor1={datosTutor1}
        datosTutor2={datosTutor2}
        centroNombre={centro?.nombre ?? ''}
        centroDireccion={centro?.direccion ?? ''}
        // Sin CID no se firma ningún mandato: el wizard no monta el paso SEPA (0c, 2026-11-04).
        centroCid={centro?.identificador_acreedor?.trim() || null}
        centroTieneCid={Boolean(centro?.identificador_acreedor?.trim())}
        mandatoEnCastellano={mandatoEnCastellano}
        centroTieneServicios={!peticion.ok || ofreceServicios(peticion.opciones)}
        peticionServicios={
          peticion.ok ? { opciones: peticion.opciones, respuestas: peticion.respuestas } : null
        }
        cursoTieneGastos={!gastos.ok || gastos.gastos.length > 0}
        gastosGestion={gastos.ok ? gastos.gastos : null}
        mandatoSepaInicial={mandatoSepaInicial}
        mandatoFamilia={mandatoFamilia}
        currentUserId={user.id}
        currentUserNombre={perfil?.nombreCompleto ?? ''}
        modoDireccion={modoDireccion}
        puedeConsentirImagen={puedeConsentirImagen}
        reutilizacion={reutilizacion}
        puedeLeerFichaMedica={firma?.puedeFirmar !== 'sin_acceso_ficha_medica'}
      />
    </div>
  )
}

type ServerClient = Awaited<ReturnType<typeof createClient>>

/** Busca la instancia publicada del tipo dado para el niño, en su centro, visible para el tutor
 * (RLS), y devuelve su panel de firma (firmable + roster). Null si no hay ninguna. */
async function panelFirma(
  supabase: ServerClient,
  centroId: string,
  ninoId: string,
  tipo: 'autorizacion_imagenes'
): Promise<ImagenPanelData | null> {
  const { data: instancia, error } = await supabase
    .from('autorizaciones')
    .select('id')
    .eq('centro_id', centroId)
    .eq('tipo', tipo)
    .eq('es_plantilla', false)
    .eq('estado', 'publicada')
    .eq('nino_id', ninoId)
    .limit(1)
    .maybeSingle()
  if (error) throw new LecturaFallida('panelFirma', error)
  if (!instancia) return null
  const detalle = await getAutorizacionDetalle(instancia.id)
  if (!detalle) return null
  return { autorizacionId: detalle.id, firmable: detalle.firmable, roster: detalle.roster }
}

/** ¿El centro NO tiene plantilla publicada del tipo? → el paso de firma se omite. */
async function sinPlantilla(
  supabase: ServerClient,
  centroId: string,
  tipo: 'autorizacion_imagenes'
): Promise<boolean> {
  const { data: plantilla, error: errPlantilla } = await supabase
    .from('autorizaciones')
    .select('id')
    .eq('centro_id', centroId)
    .eq('tipo', tipo)
    .eq('es_plantilla', true)
    .eq('estado', 'publicada')
    .eq('texto_definitivo', true)
    .limit(1)
    .maybeSingle()
  // Sin leerla, `null` diría «falta la plantilla».
  if (errPlantilla) throw new LecturaFallida('alta: plantilla', errPlantilla)
  return plantilla === null
}
