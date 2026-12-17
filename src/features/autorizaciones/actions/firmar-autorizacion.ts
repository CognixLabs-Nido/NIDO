'use server'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { SupabaseClient } from '@supabase/supabase-js'

import { esAdminDeCentroDeNino } from '@/features/alta/lib/authz-tutor'
import { esSuperusuario } from '@/features/centros/contexto/roles-del-usuario'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import { avisarRecogidaFirmada } from '../lib/avisar-recogida'
import { adjuntosDelNino, datosRecogida } from '../lib/datos-firma'
import { hashFirma } from '../lib/hash'
import { getRequestContext } from '../lib/request-context'
import { hoyMadridYmd, revalidarAutorizaciones } from '../lib/server-helpers'
import {
  firmarAutorizacionSchema,
  rechazarAutorizacionSchema,
  revocarFirmaSchema,
  type FirmarAutorizacionInput,
  type RechazarAutorizacionInput,
  type RevocarFirmaInput,
} from '../schemas/autorizaciones'
import {
  fail,
  ok,
  type ActionResult,
  type AdjuntoFirma,
  type FirmaDecision,
  type MedicacionDatos,
  type PersonaAutorizada,
} from '../types'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/** Compara nombres de forma laxa: minúsculas, sin acentos, espacios colapsados. */
function normalizarNombre(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

interface DatosDecision {
  autorizacion_id: string
  nino_id: string
  decision: FirmaDecision
  /** Nombre tecleado (firmado) o autorrellenado del perfil (rechazo/revocación). */
  nombre_tecleado: string
  /** Trazo del canvas; obligatorio solo en `firmado` (CHECK de BD). */
  firma_imagen: string | null
  comentario: string | null
  /** Recogida: lista de personas autorizadas que se firma (atada al hash). */
  personas?: PersonaAutorizada[]
  /** Recogida: fotos de DNI ya subidas (se pliegan a datos.adjuntos + hash, F10-3). */
  adjuntos?: AdjuntoFirma[]
  /** Medicación: campos estructurados que se firman (atados al hash). */
  medicacion?: MedicacionDatos
}

/**
 * Núcleo común de las tres decisiones (firmar/rechazar/revocar). Lee el documento
 * vigente, **computa el hash SHA-256 del texto server-side**, snapshot de la
 * versión, resuelve el `rol_firmante` desde el vínculo, captura IP/UA e inserta
 * una fila **append-only** en `firmas_autorizacion`. La RLS `firmas_insert`
 * enforza que sea un tutor del niño, sobre una autorización firmable (publicada +
 * texto_definitivo + dentro de vigencia) — un texto `PENDIENTE` nunca llega aquí.
 */
async function registrarDecision(
  supabase: SupabaseClient<Database>,
  userId: string,
  d: DatosDecision
): Promise<ActionResult<{ firma_id: string }>> {
  // 1. Documento vigente (el tutor lo ve por RLS de audiencia).
  const { data: aut, error: autErr } = await supabase
    .from('autorizaciones')
    .select(
      'id, centro_id, tipo, texto, texto_version, estado, texto_definitivo, vigencia_desde, vigencia_hasta'
    )
    .eq('id', d.autorizacion_id)
    .maybeSingle()
  if (autErr) throw new LecturaFallida('registrarDecision: autorización', autErr)
  if (!aut) return fail('autorizaciones.errors.no_encontrada')

  // Recogida: al firmar es obligatoria la lista de personas autorizadas.
  if (
    aut.tipo === 'recogida' &&
    d.decision === 'firmado' &&
    (!d.personas || d.personas.length === 0)
  ) {
    return fail('autorizaciones.errors.personas_requeridas')
  }
  // Medicación: al firmar son obligatorios los campos estructurados (para que el
  // hash compuesto cuadre con lo consentido — p.ej. el 2.º tutor de doble firma).
  if (aut.tipo === 'medicacion' && d.decision === 'firmado' && !d.medicacion) {
    return fail('autorizaciones.errors.medicacion_requerida')
  }

  // 2. Firmable (pre-chequeo para error claro; la RLS lo vuelve a enforzar).
  const hoy = hoyMadridYmd()
  const dentroVigencia =
    (!aut.vigencia_desde || hoy >= aut.vigencia_desde) &&
    (!aut.vigencia_hasta || hoy <= aut.vigencia_hasta)
  if (aut.estado !== 'publicada' || !aut.texto_definitivo || !dentroVigencia) {
    return fail('autorizaciones.errors.no_firmable')
  }

  // 3. rol_firmante + metodo_firma. Tutor con vínculo => snapshot del vínculo, firma
  //    DIGITAL (trazo). Sin vínculo pero ADMIN del centro del niño (modo Dirección, B2)
  //    => rol_firmante='admin', firma PRESENCIAL (respaldo en papel, sin trazo). Se
  //    RE-DERIVA server-side con `esAdminDeCentroDeNino` (nunca del cliente). La RLS
  //    `firmas_insert` (#180) ya acepta `es_admin(centro_de_nino(...))` además del tutor.
  const { data: vinculo, error: vinculoErr } = await supabase
    .from('vinculos_familiares')
    .select('tipo_vinculo')
    .eq('nino_id', d.nino_id)
    .eq('usuario_id', userId)
    .is('deleted_at', null)
    .maybeSingle()
  if (vinculoErr) throw new LecturaFallida('registrarDecision: vínculo', vinculoErr)

  let rolFirmante: Database['public']['Enums']['tipo_vinculo']
  let metodoFirma: Database['public']['Enums']['firma_metodo']
  if (vinculo) {
    rolFirmante = vinculo.tipo_vinculo
    metodoFirma = 'digital'
  } else if (await esAdminDeCentroDeNino(supabase, d.nino_id, userId)) {
    // La firma presencial la registra la directora, que tiene a la familia delante; el
    // superusuario no (ADR-0061). `firmas_insert` también se lo cierra: esto da el motivo.
    if (await esSuperusuario(supabase))
      return fail('autorizaciones.errors.presencial_solo_direccion')
    rolFirmante = 'admin'
    metodoFirma = 'presencial'
    // La autorización de imagen en papel no se firma aquí: la firma no dice de qué tutor es, y el «sí»
    // quedaría a nombre de Dirección. Se anota en el alta en papel a nombre del tutor legal que firmó el
    // papel; la base también la rechaza (`firma_imagen_sync`, 10b-3: por su
    // TITULAR, no por quién la registra).
    if (aut.tipo === 'autorizacion_imagenes' && d.decision === 'firmado')
      return fail('autorizaciones.errors.imagen_presencial')
  } else {
    return fail('autorizaciones.errors.no_es_tutor')
  }

  // Guard: la firma DIGITAL firmada exige trazo (espejo del CHECK de BD; error claro).
  // En presencial (admin) el trazo es NULL por diseño (decisión A).
  if (metodoFirma === 'digital' && d.decision === 'firmado' && !d.firma_imagen) {
    return fail('autorizaciones.validation.firma_requerida')
  }

  // 4. Hash **compuesto** texto + datos (recogida: lista; medicación: campos) +
  //    contexto probatorio. Sin datos, hashFirma == sha256(texto) (compat F8-1/2b).
  const tienePersonas = !!d.personas && d.personas.length > 0
  const payload = tienePersonas
    ? datosRecogida(d.personas!, adjuntosDelNino(d.adjuntos, d.nino_id))
    : d.medicacion
      ? { medicacion: d.medicacion }
      : undefined
  const datos = (payload ??
    {}) as unknown as Database['public']['Tables']['firmas_autorizacion']['Insert']['datos']
  const texto_hash = hashFirma(aut.texto, payload)
  const { ip, userAgent } = await getRequestContext()

  // 5. Inserción append-only.
  const { data: firma, error: insErr } = await supabase
    .from('firmas_autorizacion')
    .insert({
      autorizacion_id: aut.id,
      nino_id: d.nino_id,
      firmante_id: userId,
      rol_firmante: rolFirmante,
      metodo_firma: metodoFirma,
      decision: d.decision,
      texto_hash,
      texto_version: aut.texto_version,
      nombre_tecleado: d.nombre_tecleado,
      firma_imagen: d.firma_imagen,
      comentario: d.comentario,
      datos,
      ip_address: ip,
      user_agent: userAgent,
    })
    .select('id')
    .maybeSingle()

  if (insErr || !firma) {
    logger.warn('registrarDecision: insert', insErr?.message)
    if (insErr?.code === '42501') return fail('autorizaciones.errors.no_firmable')
    if (insErr?.hint === 'no_es_tutor_legal') return fail('autorizaciones.errors.imagen_presencial')
    return fail('autorizaciones.errors.firma_fallo')
  }

  revalidarAutorizaciones()
  // Una recogida firmada (nueva, o con una persona más: volver a firmar la lista es una firma
  // nueva) avisa al móvil a la profe del aula y a Dirección (opción B, 2026-11-20). Rechazar o
  // revocar no: el aviso de dentro de la app ya cuenta las revocaciones.
  if (aut.tipo === 'recogida' && d.decision === 'firmado') {
    await avisarRecogidaFirmada({
      autorizacionId: aut.id,
      ninoId: d.nino_id,
      centroId: aut.centro_id,
      autorId: userId,
    })
  }
  return ok({ firma_id: firma.id })
}

/**
 * Firma (acto afirmativo) de un tutor por su niño. Exige `nombre_tecleado` que
 * coincida con el del perfil y `firma_imagen` (trazo del canvas, obligatorio al
 * firmar por CHECK de BD).
 */
export async function firmarAutorizacion(
  input: FirmarAutorizacionInput
): Promise<ActionResult<{ firma_id: string }>> {
  try {
    const supabase = await createClient()
    const user = await usuarioOLanza(supabase, 'autorizaciones/actions/firmar-autorizacion')
    if (!user) return fail('autorizaciones.errors.no_autorizado')

    const parsed = firmarAutorizacionSchema.safeParse(input)
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? 'autorizaciones.errors.firma_fallo')
    }
    const d = parsed.data

    // El nombre tecleado debe coincidir con el del perfil (acto afirmativo explícito).
    const { data: perfil, error: perfilErr } = await supabase
      .from('usuarios')
      .select('nombre_completo')
      .eq('id', user.id)
      .maybeSingle()
    if (perfilErr) throw new LecturaFallida('firmarAutorizacion: perfil', perfilErr)
    if (
      !perfil ||
      normalizarNombre(perfil.nombre_completo) !== normalizarNombre(d.nombre_tecleado)
    ) {
      return fail('autorizaciones.errors.nombre_no_coincide')
    }

    // `await`: sin él, una LecturaFallida de dentro rechaza la promesa fuera del `try` y no la recoge el catch.
    return await registrarDecision(supabase, user.id, {
      autorizacion_id: d.autorizacion_id,
      nino_id: d.nino_id,
      decision: 'firmado',
      nombre_tecleado: d.nombre_tecleado.trim(),
      firma_imagen: d.firma_imagen,
      comentario: d.comentario ?? null,
      personas: d.personas?.map((p) => ({
        nombre: p.nombre.trim(),
        dni: p.dni.trim(),
        ...(p.parentesco?.trim() ? { parentesco: p.parentesco.trim() } : {}),
      })),
      adjuntos: d.adjuntos,
      medicacion: d.medicacion
        ? {
            medicamento: d.medicacion.medicamento.trim(),
            dosis: d.medicacion.dosis.trim(),
            ...(d.medicacion.via?.trim() ? { via: d.medicacion.via.trim() } : {}),
            pauta: d.medicacion.pauta.trim(),
            fecha_inicio: d.medicacion.fecha_inicio,
            fecha_fin: d.medicacion.fecha_fin,
          }
        : undefined,
    })
  } catch (e) {
    return falloDeLectura(e)
  }
}

/**
 * Rechazo de un tutor: no autoriza. Sin trazo (no hay firma que dibujar); el
 * `nombre_tecleado` se autorrellena del perfil para cumplir el NOT NULL.
 */
export async function rechazarAutorizacion(
  input: RechazarAutorizacionInput
): Promise<ActionResult<{ firma_id: string }>> {
  try {
    const supabase = await createClient()
    const user = await usuarioOLanza(supabase, 'autorizaciones/actions/firmar-autorizacion')
    if (!user) return fail('autorizaciones.errors.no_autorizado')

    const parsed = rechazarAutorizacionSchema.safeParse(input)
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? 'autorizaciones.errors.firma_fallo')
    }
    const d = parsed.data

    const { data: perfil, error: errPerfilRechazo } = await supabase
      .from('usuarios')
      .select('nombre_completo')
      .eq('id', user.id)
      .maybeSingle()
    if (errPerfilRechazo) throw new LecturaFallida('rechazarAutorizacion: perfil', errPerfilRechazo)
    if (!perfil) return fail('autorizaciones.errors.no_autorizado')

    return await registrarDecision(supabase, user.id, {
      autorizacion_id: d.autorizacion_id,
      nino_id: d.nino_id,
      decision: 'rechazado',
      nombre_tecleado: perfil.nombre_completo,
      firma_imagen: null,
      comentario: d.comentario ?? null,
    })
  } catch (e) {
    return falloDeLectura(e)
  }
}

/**
 * Revoca una firma previa añadiendo una fila nueva `decision='revocado'`
 * (append-only, conserva la traza — D4). **Self-service en recogida, medicación e
 * imágenes** (info reversible: cambió quién recoge / se paró una medicina /
 * se retira el consentimiento de imagen del menor — derecho RGPD del tutor, F11-A3);
 * reglas/salida NO se revocan (la familia contacta con el centro, que «anula»). En
 * imágenes, el trigger `firma_imagen_sync` revoca el `consentimientos('imagen')` del
 * firmante para ese niño, atómico con la fila; el flag `puede_aparecer_en_fotos` lo
 * deriva el trigger consent-based (IU-0, fuente única). La revocación aparece
 * como ALERTA en el feed de notificaciones de admin + profes del aula del niño
 * (deriva del row `revocado`; sin envío activo).
 */
export async function revocarFirma(
  input: RevocarFirmaInput
): Promise<ActionResult<{ firma_id: string }>> {
  try {
    const supabase = await createClient()
    const user = await usuarioOLanza(supabase, 'autorizaciones/actions/firmar-autorizacion')
    if (!user) return fail('autorizaciones.errors.no_autorizado')

    const parsed = revocarFirmaSchema.safeParse(input)
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? 'autorizaciones.errors.firma_fallo')
    }
    const d = parsed.data

    // Solo recogida/medicación/imágenes admiten revocación self-service (F11-A3).
    const { data: aut, error: errAutRevocar } = await supabase
      .from('autorizaciones')
      .select('tipo')
      .eq('id', d.autorizacion_id)
      .maybeSingle()
    if (errAutRevocar) throw new LecturaFallida('revocarFirma: autorización', errAutRevocar)
    if (
      !aut ||
      (aut.tipo !== 'recogida' && aut.tipo !== 'medicacion' && aut.tipo !== 'autorizacion_imagenes')
    ) {
      return fail('autorizaciones.errors.revocar_no_permitido')
    }

    const { data: perfil, error: errPerfilRevocar } = await supabase
      .from('usuarios')
      .select('nombre_completo')
      .eq('id', user.id)
      .maybeSingle()
    if (errPerfilRevocar) throw new LecturaFallida('revocarFirma: perfil', errPerfilRevocar)
    if (!perfil) return fail('autorizaciones.errors.no_autorizado')

    return await registrarDecision(supabase, user.id, {
      autorizacion_id: d.autorizacion_id,
      nino_id: d.nino_id,
      decision: 'revocado',
      nombre_tecleado: perfil.nombre_completo,
      firma_imagen: null,
      comentario: d.comentario ?? null,
    })
  } catch (e) {
    return falloDeLectura(e)
  }
}
