/**
 * Lo que contestan las rutas de familia de la API (`/api/app/v1/familia/…`, spec `app-movil-familia.md`): el mismo
 * dato que la página de la web, con los nombres de la web.
 */

export interface InicioFamilia {
  avisos: {
    pendientesFirma: number
    firmadas: number
    medicacionesActivas: number
    informesNuevos: number
    fotosNuevas: number
    recibosNuevos: number
  }
  /** Por hijo, cuántos documentos del centro debe; `n: null` si no se pudo leer. */
  documentosPorFirmar: { ninoId: string; nombre: string; n: number | null }[]
  hijos: { id: string; nombre: string; apellidos: string | null; enAlta: boolean }[]
}

export interface MediaFamilia {
  id: string
  ancho: number | null
  alto: number | null
  url: string | null
  urlMiniatura: string | null
}

export interface PublicacionFamilia {
  id: string
  texto: string | null
  autorNombre: string | null
  createdAt: string
  media: MediaFamilia[]
}

export interface ConversacionDeHijo {
  nino_id: string
  nombre: string
  apellidos: string
  aula_nombre: string | null
  conversacion_id: string | null
  last_message_at: string | null
  last_message_preview: string | null
  unread_count: number
}

export interface ConversacionDeDireccion {
  id: string
  contraparte_nombre: string
  expires_at: string
  last_message_at: string | null
  last_message_preview: string | null
  unread_count: number
}

export interface AnuncioDeLaLista {
  id: string
  titulo: string
  contenido: string
  aula_nombre: string | null
  autor_nombre: string
  erroneo: boolean
  created_at: string
  leido: boolean
}

/** Cada lista, `null` si no se pudo leer (y las demás siguen); vacía es «no hay». */
export interface ListasDeMensajes {
  ninos: ConversacionDeHijo[] | null
  direccion: ConversacionDeDireccion[] | null
  anuncios: AnuncioDeLaLista[] | null
}

export interface Mensaje {
  id: string
  autor_nombre: string
  autor_rol_label: 'profe' | 'tutor' | 'admin' | 'autor'
  contenido: string
  erroneo: boolean
  created_at: string
  es_propio: boolean
}

export type DetalleDeConversacion =
  | {
      tipo: 'profe'
      header: { nino_nombre: string; nino_apellidos: string; aula_nombre: string | null }
      mensajes: Mensaje[]
    }
  | {
      tipo: 'direccion'
      header: { admin_nombre: string; expires_at: string }
      mensajes: Mensaje[]
    }

export interface AnuncioDetalle {
  id: string
  ambito: 'centro' | 'aula'
  aula_nombre: string | null
  titulo: string
  contenido: string
  erroneo: boolean
  created_at: string
  autor_nombre: string
}

/** Estado de firma de un niño en una autorización (`EstadoFirmaNino` de la web). */
export type EstadoFirma = 'firmado' | 'pendiente' | 'rechazado' | 'revocado' | 'parcial'
export type DecisionFirma = 'firmado' | 'rechazado' | 'revocado'
export type TipoAutorizacion =
  | 'salida'
  | 'medicacion'
  | 'recogida'
  | 'autorizacion_imagenes'
  | 'excursion'

/** Una fila de la lista de `/family/autorizaciones` (`AutorizacionItem`). */
export interface AutorizacionDeLaLista {
  id: string
  tipo: TipoAutorizacion
  titulo: string
  vigencia_desde: string | null
  vigencia_hasta: string | null
  created_at: string
  estado_firma?: EstadoFirma
}

/** Un hijo que se puede elegir al crear una recogida o una medicación. */
export interface NinoParaElegir {
  id: string
  nombre: string
  apellidos: string
}

export interface ListaDeAutorizaciones {
  autorizaciones: AutorizacionDeLaLista[]
  /** Para crear una recogida (`RecogidaContextoFamilia` de la web). */
  recogida: {
    plantillaDisponible: boolean
    ninos: NinoParaElegir[]
    prefillPorNino: Record<string, PersonaAutorizada[]>
  }
  /** Para crear una medicación (`MedicacionContextoFamilia` de la web). */
  medicacion: { plantillaDisponible: boolean; ninos: NinoParaElegir[] }
}

export interface PersonaAutorizada {
  nombre: string
  dni: string
  parentesco?: string
}

/** La foto del DNI recién subida (`familia/autorizaciones/recogida/dni`), antes de firmar: el `adjunto` de la web. */
export interface DniSubido {
  bucket: string
  path: string
  hash: string
  url: string | null
  urlMiniatura: string | null
}

/** Una persona en el editor de la recogida: lo que se firma y, si la hay, la foto de su DNI ya subida. */
export interface PersonaEnEdicion extends PersonaAutorizada {
  dni_foto?: DniSubido
}

export interface MedicacionDatos {
  medicamento: string
  dosis: string
  via?: string
  pauta: string
  fecha_inicio: string
  fecha_fin: string
}

export interface FirmanteRequerido {
  firmante_id: string
  firmante_nombre: string
  decision: DecisionFirma | null
  firmado_at: string | null
}

export interface FilaDelRoster {
  nino_id: string
  nino_nombre: string
  estado: EstadoFirma
  firmantes: FirmanteRequerido[]
}

/** La foto del DNI de una persona autorizada (`AdjuntoDniFirmado` de la web). */
export interface AdjuntoDniFirmado {
  dni?: string
  url: string | null
  urlMiniatura: string | null
}

/** Lo que usa la app del detalle (`AutorizacionDetalle` de la web). */
export interface AutorizacionDetalle {
  id: string
  tipo: TipoAutorizacion
  titulo: string
  texto: string
  texto_version: string
  firmable: boolean
  roster: FilaDelRoster[]
  personas_vigentes?: PersonaAutorizada[]
  /** Recogida: la foto del DNI de cada persona, con enlaces firmados que caducan. */
  adjuntos_recogida?: AdjuntoDniFirmado[]
  medicacion_vigente?: MedicacionDatos | null
  integridad_ok?: boolean | null
  estado_firma_nino?: EstadoFirma
}

export interface AdministracionDeMedicacion {
  id: string
  administrado_por_nombre: string
  administrado_en: string
  medicamento: string
  dosis: string
  notas: string | null
  confirmado_por: string | null
  confirmado_por_nombre: string | null
  confirmado_at: string | null
}

export interface DetalleDeAutorizacion {
  autorizacion: AutorizacionDetalle
  administraciones: AdministracionDeMedicacion[]
  usuarioId: string
  nombre: string
}

/** La ficha médica, los seis campos (vacío = `null`). */
export interface FichaMedica {
  alergias_graves: string | null
  notas_emergencia: string | null
  medicacion_habitual: string | null
  alergias_leves: string | null
  medico_familia: string | null
  telefono_emergencia: string | null
}

export interface DatosPedagogicos {
  lactancia_estado: 'materna' | 'biberon' | 'mixta' | 'finalizada' | 'no_aplica' | null
  lactancia_observaciones: string | null
  control_esfinteres:
    | 'panal_completo'
    | 'transicion'
    | 'sin_panal_diurno'
    | 'sin_panal_total'
    | null
  control_esfinteres_observaciones: string | null
  siesta_horario_habitual: string | null
  siesta_numero_diario: number | null
  siesta_observaciones: string | null
  tipo_alimentacion:
    | 'omnivora'
    | 'vegetariana'
    | 'vegana'
    | 'sin_lactosa'
    | 'sin_gluten'
    | 'otra'
    | null
  alimentacion_observaciones: string | null
  /** Ya sin el centinela de la purga (lo quita el servidor). */
  idiomas_casa: string[]
  tiene_hermanos_en_centro: boolean
}

/** El permiso de imagen visto por quien mira (`EstadoImagenNino` de la web). */
export interface EstadoImagen {
  visible: boolean
  hayVigente: boolean
  miVigente: boolean
  miNo: boolean
  hayOposicion: boolean
}

export interface AgendaDelDia {
  cabecera: {
    estado_general: 'bien' | 'regular' | 'mal' | 'mixto' | null
    humor: 'feliz' | 'tranquilo' | 'inquieto' | 'triste' | 'cansado' | null
    observaciones_generales: string | null
  } | null
  comidas: {
    id: string
    momento: 'desayuno' | 'media_manana' | 'comida' | 'merienda'
    cantidad: 'todo' | 'mayoria' | 'mitad' | 'poco' | 'nada'
    descripcion: string | null
  }[]
  biberones: {
    id: string
    hora: string
    cantidad_ml: number
    tipo: 'materna' | 'formula' | 'agua' | 'infusion' | 'zumo'
    observaciones: string | null
  }[]
  suenos: {
    id: string
    cantidad: 'nada' | 'poco' | 'media_siesta' | 'casi_toda' | 'toda'
    hora_inicio: string | null
    hora_fin: string | null
    observaciones: string | null
  }[]
  deposiciones: {
    id: string
    hora: string | null
    tipo: 'pipi' | 'caca' | 'mixto'
    consistencia: 'normal' | 'dura' | 'blanda' | 'diarrea' | null
    cantidad: 'mucha' | 'normal' | 'poca'
    observaciones: string | null
  }[]
}

export type MenuDelDia =
  | { kind: 'sin_plantilla_publicada' }
  | { kind: 'dia_sin_menu' }
  | {
      kind: 'menu'
      menu: {
        desayuno: string | null
        media_manana: string | null
        comida_primero: string | null
        comida_segundo: string | null
        comida_postre: string | null
        merienda: string | null
      }
    }

export type MotivoAusencia = 'enfermedad' | 'cita_medica' | 'vacaciones' | 'familiar' | 'otro'

export interface Ausencia {
  id: string
  fecha_inicio: string
  fecha_fin: string
  motivo: MotivoAusencia
  descripcion: string | null
}

export type CampoFichaMedica = keyof FichaMedica

export interface LecturaDeLaFicha {
  leidaEn: string
  lector: { tipo: 'nombre'; nombre: string } | { tipo: 'oculto' } | { tipo: 'cuenta_borrada' }
  rol: string
  origen: string
  campos: CampoFichaMedica[]
}

export type RegistroDeLecturas =
  | { tipo: 'ok'; lecturas: LecturaDeLaFicha[] }
  | { tipo: 'no_autorizado' }
  | { tipo: 'bloqueado'; desde: string }
  | { tipo: 'error' }

/**
 * La ficha de un hijo (`GET familia/nino/[id]`, como `/family/nino/[id]`). Cada sección lleva su «no se pudo leer»:
 * `null` en la foto, los campos del alta, la agenda, el menú y las ausencias; `leida: false` en la ficha médica (con
 * la fecha si está bloqueada) y `leidos: false` en los pedagógicos. Lo que solo ve el tutor legal (la imagen, el
 * recorrido y quién ha leído la ficha médica) llega `null` al autorizado.
 */
export type FichaDelNino =
  | { estado: 'en_alta'; nino: { id: string; nombre: string } }
  | {
      estado: 'ficha'
      fecha: string
      nino: {
        id: string
        nombre: string
        apellidos: string | null
        fecha_nacimiento: string | null
        nacionalidad: string | null
        /** Ya como se enseña (el endónimo, o «—»). */
        idioma_principal: string
        puede_aparecer_en_fotos: boolean | null
      }
      permisos: Record<string, boolean>
      esTutorLegal: boolean
      /** Con la ficha del alta firmada y vigente, editar la ficha médica la deja sin valor: se avisa antes. */
      avisoFirma: boolean
      foto: { url: string | null; urlMiniatura: string | null } | null
      camposAlta: {
        lugar_nacimiento: string | null
        dni?: string | null
        hermanos_total?: number | null
        hermanos_lugar?: number | null
        direccion_provincia?: string | null
        observaciones_familia?: string | null
        como_nos_conocio?: string | null
        como_nos_conocio_otro?: string | null
      } | null
      medica:
        | { leida: true; ficha: FichaMedica | null }
        | { leida: false; bloqueadaDesde: string | null }
      pedagogicos: { leidos: true; datos: DatosPedagogicos | null } | { leidos: false }
      estadoImagen: EstadoImagen | null
      agenda: AgendaDelDia | null
      menu: MenuDelDia | null
      ausencias: Ausencia[] | null
      recorrido:
        | {
            curso_id: string
            curso_nombre: string
            tramos: {
              id: string
              aula_nombre: string
              fecha_alta: string
              fecha_baja: string | null
              etiqueta: 'en_curso' | 'terminado'
            }[]
          }[]
        | null
      lecturas: RegistroDeLecturas | null
    }

/** Los tipos de día del calendario del centro (`TipoDiaCentro` de la web). */
export type TipoDia =
  | 'lectivo'
  | 'festivo'
  | 'vacaciones'
  | 'escuela_verano'
  | 'escuela_navidad'
  | 'jornada_reducida'
  | 'cerrado'

/** Un evento del calendario (`EventoCalendario` de la web). */
export interface EventoDelCalendario {
  id: string
  ambito: 'centro' | 'aula' | 'nino'
  tipo: 'excursion' | 'reunion' | 'fiesta' | 'vacaciones' | 'otro'
  titulo: string
  descripcion: string | null
  lugar: string | null
  fecha: string
  fecha_fin: string | null
  hora_inicio: string | null
  hora_fin: string | null
  requiere_confirmacion: boolean
  estado: 'programado' | 'cancelado'
  aula_id: string | null
  nino_id: string | null
}

/** `GET familia/calendario`: un mes, con cada día y su tipo ya resuelto por el servidor. */
export interface CalendarioMes {
  anio: number
  mes: number
  dias: { fecha: string; tipo: TipoDia; observaciones: string | null }[]
  eventos: EventoDelCalendario[]
}

/** `GET familia/calendario/evento/[id]`: el evento, y los niños por los que confirma quien mira. */
export interface EventoFamilia {
  evento: EventoDelCalendario
  roster: {
    nino_id: string
    nino_nombre: string
    estado: 'pendiente' | 'confirmado' | 'rechazado'
  }[]
  confirmacionesLeidas: boolean
  ventanaAbierta: boolean
}

export type PeriodoInforme = 'trimestre_1' | 'trimestre_2' | 'trimestre_3' | 'fin_curso'
export type ValoracionItem = 'conseguido' | 'en_proceso' | 'no_iniciado'

/** Los informes publicados de cada hijo, por curso y período (`getInformesPublicadosFamilia`). */
export interface ListaDeInformes {
  ninos: {
    ninoId: string
    nombre: string
    apellidos: string | null
    cursos: {
      cursoId: string
      /** null si la familia no puede leer el nombre del curso. */
      cursoNombre: string | null
      items: { id: string; periodo: PeriodoInforme; publicado_at: string | null }[]
    }[]
  }[]
}

/** Un informe publicado: la estructura congelada, con la valoración y el comentario de cada ítem. */
export interface InformeDetalle {
  id: string
  nino_nombre: string
  periodo: PeriodoInforme
  publicado_at: string | null
  estructura: { titulo: string; items: { id: string; texto: string }[] }[]
  respuestas: Record<string, { valoracion: ValoracionItem; comentario?: string }>
  observaciones_generales: string | null
}

export type EstadoRecibo =
  | 'borrador'
  | 'pendiente_procesar'
  | 'enviado_banco'
  | 'devuelto'
  | 'cobrado_manual'
export type MetodoPago = 'sepa' | 'efectivo' | 'transferencia' | 'cheque_guarderia'

/** Una fila de `/family/recibos` (`ReciboFamiliaItem`). */
export interface ReciboDeLaLista {
  id: string
  anio: number
  mes: number
  estado: EstadoRecibo
  metodo: MetodoPago | null
  totalCentimos: number
  esEsporadico: boolean
  conceptoEsporadico: string | null
  esRegiro: boolean
  ninoId: string | null
  ninoNombre: string | null
}

/** La domiciliación de la familia (`domiciliacionDeLaFamilia`): el mandato enmascarado, nunca el IBAN. */
export interface Domiciliacion {
  centroId: string
  centroNombre: string
  centroDireccion: string
  /** Sin CID del centro no se firma ningún mandato: no se ofrece domiciliar. */
  centroCid: string | null
  /** El mandato saldrá en castellano (el fondo del centro): se dice antes de firmar. */
  enCastellano: boolean
  mandato: {
    ultimos4: string | null
    titular: string | null
    identificador_mandato: string
    fecha_firma: string | null
  } | null
}

export interface ListaDeRecibos {
  recibos: ReciboDeLaLista[]
  /** `null` si no tiene familia en el centro (entonces la web no enseña la sección). */
  domiciliacion: Domiciliacion | null
}

export interface LineaDeRecibo {
  id: string
  descripcion: string
  cantidad: number
  precioUnitarioCentimos: number
  importeCentimos: number
}

/** Un recibo con su desglose por hijo y el bloque de la familia (`ReciboFamiliaDetalle`). */
export interface ReciboDetalle {
  id: string
  anio: number
  mes: number
  estado: EstadoRecibo
  metodo: MetodoPago | null
  totalCentimos: number
  esEsporadico: boolean
  conceptoEsporadico: string | null
  esRegiro: boolean
  fechaEnvioBanco: string | null
  fechaDevolucion: string | null
  desglose: {
    gruposHijo: {
      ninoId: string
      ninoNombre: string
      lineas: LineaDeRecibo[]
      subtotalCentimos: number
    }[]
    lineasFamiliares: LineaDeRecibo[]
    subtotalFamiliarCentimos: number
  }
}
