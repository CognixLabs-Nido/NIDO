import 'server-only'

import { createHash } from 'node:crypto'

import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { BUCKET_MANDATO_SEPA } from '@/shared/lib/adjuntos/storage'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import { bajarFondoDeFirma } from '@/features/plantillas-fondo/lib/bajar-fondo-de-firma'

import { normalizarIban } from './iban'
import { FirmaNoDecodifica, generarMandatoPdf } from './mandato-pdf'
import { generarMandatoPdfV4 } from './mandato-pdf-v4'
import {
  IDIOMAS_MANDATO,
  PLANTILLA_PDF_MANDATO_VIGENTE,
  type IdiomaMandato,
} from './mandato-pdf-plantillas'
import { generarIdentificadorMandato, textoCanonicoMandatoV3 } from './mandato-sepa'
import { motivoRechazoV2, type AcreedorMandato } from './mandato-v2-servidor'
import {
  motivoCola,
  proponerMandatoSepa,
  registrarOSustituirMandatoSepa,
  type MandatoSepaRpcArgs,
} from './registrar-mandato-sepa'
import { escrituraSecundariaFallida } from '@/shared/lib/tras-escritura'

const sha256 = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')

/** La plantilla del mandato sobre el fondo del centro (`plantillas_fondo.plantilla_version` del mandato). */
export const PLANTILLA_PDF_MANDATO_SOBRE_FONDO = 4

/** El fondo vigente del mandato no se pudo leer o bajar: la firma no entra (nunca cae a v3). */
export class FondoMandatoIlegible extends Error {}

/**
 * Lo que dice la base del fondo vigente del mandato del centro: su ruta y su sha256, o null si no hay
 * (`fondo_vigente_mandato`, solo para `service_role`). Lanza `FondoMandatoIlegible` si la lectura falla: un
 * fallo no es «no hay fondo» (decisión `2026-12-22-fondo-del-mandato-que-no-se-lee-no-firma.md`).
 */
export async function fondoVigenteDelMandato(
  centroId: string
): Promise<{ ruta: string; sha256: string } | null> {
  const { data, error } = await createServiceRoleClient().rpc('fondo_vigente_mandato', {
    p_centro_id: centroId,
  })
  if (error || !Array.isArray(data)) throw new FondoMandatoIlegible(error?.message ?? 'sin filas')
  const f = data[0]
  if (!f) return null
  if (!f.ruta || !f.sha256) throw new FondoMandatoIlegible('fila sin ruta o sin sha256')
  return { ruta: f.ruta, sha256: f.sha256 }
}

/**
 * Para la pantalla de firma: si el mandato se firmaría ahora sobre el fondo del centro y saldría, por tanto, en
 * castellano (decisión `2026-12-22-fondo-el-mandato-v4-esta-en-castellano.md`: no se firma a ciegas un documento en
 * otra lengua). Si no se puede leer, avisa: decir de más que el documento está en castellano no hace firmar a
 * ciegas, y la firma lo vuelve a leer y, si sigue sin poder, no entra.
 */
export async function mandatoSeFirmaSobreFondo(centroId: string): Promise<boolean> {
  try {
    return (await fondoVigenteDelMandato(centroId)) !== null
  } catch (e) {
    logger.warn('mandato: no se pudo leer si hay fondo; la pantalla avisa del castellano', e)
    return true
  }
}

/** El error de una firma que no entra porque el fondo no se pudo usar: el de guardado de siempre. */
function errorDeFondo(e: unknown, identificador: string): ResultadoFirmaMandato {
  logger.error('mandato: el fondo del centro no se pudo usar; la firma no entra', e)
  return {
    error: {
      name: 'PostgrestError',
      message: 'fondo del mandato ilegible',
      details: '',
      hint: 'fondo',
      code: '',
    } as PostgrestError,
    mandatoId: null,
    identificador,
  }
}

export interface FirmaMandatoDigital {
  familiaId: string
  centroId: string
  /** El niño del alta, o null desde Recibos. */
  ninoId: string | null
  /** Quien firma: entra en el identificador del mandato. */
  usuarioId: string
  acreedor: AcreedorMandato & { cid: string }
  iban: string
  titular: string
  titularDocumento: string
  titularDireccion: string
  nombreTecleado: string
  firmaImagen: string
  idioma: IdiomaMandato
  ipAddress: string | null
  userAgent: string | null
  /** `proponer` con el alta validada (la cola); si no, registrar o sustituir según haya activo. */
  via: 'proponer' | 'registrar' | 'sustituir'
}

export interface ResultadoFirmaMandato {
  error: PostgrestError | null
  mandatoId: string | null
  identificador: string
}

/**
 * Con fondo vigente del mandato en el centro, el PDF es la plantilla 4 sobre ese fondo, en castellano
 * (`documento_idioma = 'es'`, decisión `2026-12-22-fondo-el-mandato-v4-esta-en-castellano.md`); sin fondo, la
 * plantilla vigente en el idioma de la página, como hasta ahora (`2026-12-22-fondo-sin-subir-se-firma-con-v1-y-v3.md`).
 * Si hay fondo y no se puede leer, bajar o componer, la firma no entra: nada se sube ni se registra.
 *
 * Un mandato digital v3 (2026-11-22, cierre del mandato: `docs/specs/mandato-sepa-cierre.md`). El
 * servidor genera el identificador, compone el PDF (determinista, con la plantilla vigente), calcula
 * su sha256 y el sello del texto canónico v3, y sube el PDF con el NOMBRE DEL SELLO
 * (`{centro}/familia/{familia}/mandato-{sello}.pdf`), sin `upsert`: una firma nueva es un objeto
 * nuevo (decisión 1). Después registra la fila, y la base recalcula el sello, mira la ruta y que el
 * fichero esté (decisión 7). Storage no es transaccional: si el registro falla, el servidor borra el
 * fichero que acaba de subir y que ninguna fila nombra; si ni eso puede, queda un huérfano que solo
 * cuenta si una fila lo nombra, y el cron de retención lo cuenta y lo borra
 * (`mandatos_sepa_huerfanos`).
 *
 * Todo con la sesión de quien firma salvo ese borrado, que es del servidor.
 */
export async function firmarMandatoDigital(
  supabase: SupabaseClient<Database>,
  f: FirmaMandatoDigital
): Promise<ResultadoFirmaMandato> {
  const identificador = generarIdentificadorMandato(f.centroId, f.usuarioId, Date.now())
  const fechaFirmaIso = new Date().toISOString()
  const iban = normalizarIban(f.iban)
  const titular = f.titular.trim()
  const titularDocumento = f.titularDocumento.trim()
  const titularDireccion = f.titularDireccion.trim()

  let fondo: Uint8Array | null
  try {
    const vigente = await fondoVigenteDelMandato(f.centroId)
    fondo = vigente ? await bajarFondoDeFirma(vigente) : null
  } catch (e) {
    return errorDeFondo(e, identificador)
  }
  const plantilla = fondo ? PLANTILLA_PDF_MANDATO_SOBRE_FONDO : PLANTILLA_PDF_MANDATO_VIGENTE
  const idioma: IdiomaMandato = fondo ? 'es' : f.idioma

  let pdf: Uint8Array
  try {
    pdf = fondo
      ? await generarMandatoPdfV4(
          {
            identificadorMandato: identificador,
            iban,
            titular,
            titularDocumento,
            titularDireccion,
            acreedorDireccion: f.acreedor.direccion,
            acreedorCid: f.acreedor.cid,
            firmaDataUrl: f.firmaImagen,
            fechaFirmaIso,
            nombreTecleado: f.nombreTecleado.trim(),
          },
          fondo
        )
      : generarMandatoPdf({
          identificadorMandato: identificador,
          iban,
          titular,
          titularDocumento,
          titularDireccion,
          acreedorNombre: f.acreedor.nombre,
          acreedorDireccion: f.acreedor.direccion,
          acreedorCid: f.acreedor.cid,
          firmaDataUrl: f.firmaImagen,
          fechaFirmaIso,
          idioma,
          plantillaVersion: plantilla,
        })
  } catch (e) {
    // Un fondo que pdf-lib no sabe componer es un fondo que no se puede usar: la firma no entra.
    if (fondo && !(e instanceof FirmaNoDecodifica)) return errorDeFondo(e, identificador)
    // Solo el trazo que no se puede pintar (`FirmaNoDecodifica`): la familia vuelve a firmar. Nada se
    // ha subido ni registrado. Cualquier otro fallo sigue su camino.
    if (!(e instanceof FirmaNoDecodifica)) throw e
    return {
      error: {
        name: 'PostgrestError',
        message: e.message,
        details: '',
        hint: 'firma',
        code: '22023',
      } as PostgrestError,
      mandatoId: null,
      identificador,
    }
  }
  const documentoSha256 = sha256(pdf)
  const sello = sha256(
    textoCanonicoMandatoV3({
      identificadorMandato: identificador,
      iban,
      titular,
      titularDocumento,
      titularDireccion,
      acreedorNombre: f.acreedor.nombre,
      acreedorCid: f.acreedor.cid,
      acreedorDireccion: f.acreedor.direccion,
      fechaFirmaIso,
      documentoSha256,
      idioma,
      plantillaPdfVersion: plantilla,
    })
  )
  const path = `${f.centroId}/familia/${f.familiaId}/mandato-${sello}.pdf`

  const subida = await supabase.storage
    .from(BUCKET_MANDATO_SEPA)
    .upload(path, pdf, { contentType: 'application/pdf', upsert: false })
  if (subida.error) {
    return {
      error: {
        name: 'PostgrestError',
        message: subida.error.message,
        details: '',
        hint: 'subida',
        code: /row-level security|unauthorized|403/i.test(subida.error.message) ? '42501' : '',
      } as PostgrestError,
      mandatoId: null,
      identificador,
    }
  }

  const args: MandatoSepaRpcArgs = {
    p_familia_id: f.familiaId,
    p_nino_id: f.ninoId,
    p_iban: iban,
    p_titular: titular,
    p_identificador_mandato: identificador,
    p_documento_path: path,
    p_firma_imagen: f.firmaImagen,
    p_nombre_tecleado: f.nombreTecleado.trim(),
    p_texto_hash: sello,
    p_ip_address: f.ipAddress,
    p_user_agent: f.userAgent,
    p_fecha_firma: fechaFirmaIso,
    p_metodo: 'digital',
    p_titular_documento: titularDocumento,
    p_titular_direccion: titularDireccion,
    p_acreedor_cid: f.acreedor.cid,
    p_acreedor_nombre: f.acreedor.nombre,
    p_documento_sha256: documentoSha256,
    p_documento_idioma: idioma,
    p_plantilla_pdf_version: plantilla,
    p_acreedor_direccion: f.acreedor.direccion,
  }
  const { data, error } =
    f.via === 'proponer'
      ? await proponerMandatoSepa(supabase, args)
      : await registrarOSustituirMandatoSepa(supabase, f.via === 'sustituir', args)

  if (error) {
    // Ninguna fila lo nombra: no es una prueba. Se borra; si falla, lo recoge el cron.
    const { error: errBorrar } = await createServiceRoleClient()
      .storage.from(BUCKET_MANDATO_SEPA)
      .remove([path])
    // basta-sentry: el cron de retención borra cada noche los ficheros del mandato que ninguna fila nombra
    // (`barrerMandatosHuerfanos`, de más de un día). Medido el 2026-12-03 en producción: 33 pasadas en modo
    // `purgado` desde el 2026-11-01. Lo que no se ve es que el BARRIDO falle: eso es del PR 2 (avisos de
    // plataforma), no de aquí.
    if (errBorrar)
      escrituraSecundariaFallida(
        'mandato: el fichero sin registro se queda para el cron',
        errBorrar
      )
    return { error, mandatoId: null, identificador }
  }
  return { error: null, mandatoId: typeof data === 'string' ? data : null, identificador }
}

/** Lo que contesta una firma que no entra, como clave de mensaje y estado HTTP. Lo usan las rutas. */
export function errorDeFirmaMandato(
  error: Pick<PostgrestError, 'message' | 'hint' | 'code'>,
  claves: { noAutorizado: string; otroIban: string; guardado: string; subida: string }
): { clave: string; status: number } {
  if (error.hint === 'firma') return { clave: 'alta.sepa.errors.firma', status: 400 }
  // El fondo no se pudo usar: el error de guardado de siempre, sin clave nueva (el aviso ya fue a Sentry).
  if (error.hint === 'fondo') return { clave: claves.guardado, status: 500 }
  if (error.hint === 'subida')
    return error.code === '42501'
      ? { clave: claves.noAutorizado, status: 403 }
      : { clave: claves.subida, status: 500 }
  const cola = motivoCola(error.hint ?? undefined)
  if (cola) return { clave: cola, status: 409 }
  if (/no autorizado|42501/i.test(error.message) || error.code === '42501')
    return { clave: claves.noAutorizado, status: 403 }
  const motivo = motivoRechazoV2(error.hint)
  if (motivo) return { clave: `alta.sepa.errors.${motivo}`, status: 409 }
  if (/mandato_activo_otro_iban/i.test(error.message))
    return { clave: claves.otroIban, status: 409 }
  logger.warn('mandato: la firma no entró', error.hint ?? error.code ?? 'sin_codigo')
  return { clave: claves.guardado, status: 500 }
}

/** El idioma del PDF: el de la página desde la que se firma, si es uno de los tres. */
export function idiomaDelMandato(locale: string): IdiomaMandato {
  return IDIOMAS_MANDATO.includes(locale as IdiomaMandato) ? (locale as IdiomaMandato) : 'es'
}
