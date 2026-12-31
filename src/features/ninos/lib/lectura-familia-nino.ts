import 'server-only'

import { leerEstadoFirmaFicha } from '@/features/alta/lib/ficha-firmada'
import { estadoAltaFamilia } from '@/features/alta/lib/gate-familia'
import { estadoMatriculaVigente } from '@/features/alta/lib/matricula-vigente'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'
import { getAgendaDelDia } from '@/features/agenda-diaria/queries/get-agenda-del-dia'
import { getAusenciasNino } from '@/features/ausencias/queries/get-ausencias-nino'
import { alcanceComoFamilia, esDeSusHijos } from '@/features/centros/contexto/alcance-como-familia'
import { ambitoFamiliar, esDelAmbito } from '@/features/centros/contexto/ambito-familiar'
import { getDatosPedagogicos } from '@/features/datos-pedagogicos/queries/get-datos-pedagogicos'
import { createClient } from '@/lib/supabase/server'
import { oNoLeido } from '@/shared/lib/en-seccion'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

import { firmarFotoNino } from '../queries/get-foto-nino'
import { getEstadoImagenNino } from '../queries/get-estado-imagen-nino'
import { getLecturasFichaMedica } from '../queries/get-lecturas-ficha-medica'
import { getNinoById, leerInfoMedicaParaEditar, type NinoDetalle } from '../queries/get-ninos'
import { getRecorridoNinoFamilia } from '../queries/get-recorrido-familia'

import { leerCamposAltaFicha } from './campos-ficha-familia'
import { esTutorLegalDe } from './es-tutor-legal'

/** Los permisos del vínculo (`vinculos_familiares.permisos`) de quien mira con este niño. */
export type PermisosVinculo = Record<string, boolean>

export type AccesoFamiliaNino =
  /** No existe (o la RLS no le deja verlo), es de otro centro o, con el perfil de familia del personal, no es su hijo. */
  | { tipo: 'sin_acceso' }
  /** Es suyo, pero su alta está en curso: la ficha (que asume la matrícula activa) no se abre, se ofrece el asistente. */
  | { tipo: 'en_alta'; nino: NinoDetalle }
  | {
      tipo: 'ok'
      nino: NinoDetalle
      userId: string | null
      permisos: PermisosVinculo
      /** Lo dice la base (`es_tutor_legal_de`), no la página (decisión del 2026-12-21). */
      esTutorLegal: boolean
    }

/**
 * La ficha de un niño como la ve la FAMILIA en el centro activo: el cierre que vivía en `/family/nino/[id]` (spec
 * app-movil-familia.md, comportamiento 2: «los cuatro que viven en una página salen a una función»). La usan la página
 * y la ruta de la app, y no queda una copia de cada uno.
 *
 * - Sin fila, o de otro centro aunque sea suyo (multicentro · Fase 2): sin acceso. La web contesta `notFound()` a los dos.
 * - Con el perfil de familia de alguien del personal, la ficha de un alumno no se abre: solo la de sus hijos (decisión
 *   del 2026-12-28). La RLS le deja leer al alumno como profe, no como familia.
 * - El alta es por hijo: el layout solo para si no hay ningún hijo activo; si ESTE la tiene en curso, `en_alta`.
 * - El vínculo da los permisos; si no se lee, lanza: sin él la ficha escondería lo que sí puede ver.
 */
export async function accesoFamiliaNino(id: string, centroId: string): Promise<AccesoFamiliaNino> {
  const nino = await getNinoById(id)
  if (!nino) return { tipo: 'sin_acceso' }
  if (!esDelAmbito(await ambitoFamiliar(centroId), nino.centro_id)) return { tipo: 'sin_acceso' }
  if (!esDeSusHijos(await alcanceComoFamilia(centroId), id)) return { tipo: 'sin_acceso' }

  const { ninosEnAlta } = await estadoAltaFamilia(centroId)
  if (ninosEnAlta.includes(id)) return { tipo: 'en_alta', nino }

  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'lectura-familia-nino')
  const userId = user?.id ?? null
  let permisos: PermisosVinculo = {}
  let esTutorLegal = false
  if (userId) {
    const { data: vinculo, error: errVinculo } = await supabase
      .from('vinculos_familiares')
      .select('permisos')
      .eq('usuario_id', userId)
      .eq('nino_id', id)
      .is('deleted_at', null)
      .maybeSingle()
    if (errVinculo) throw new LecturaFallida('ficha del niño: vínculo', errVinculo)
    permisos = (vinculo?.permisos as PermisosVinculo | null) ?? {}
    esTutorLegal = await esTutorLegalDe(supabase, id)
  }
  return { tipo: 'ok', nino, userId, permisos, esTutorLegal }
}

/**
 * La ficha firmada del alta, al tutor legal (fase 10b-2), y el aviso que se da ANTES de editar un dato firmado: con
 * la matrícula en `lista` y la firma vigente, cambiarlo la deja sin valor (decisión del 2026-11-17). Lo usan la
 * página y la ruta de la app, que edita la ficha médica.
 *
 * Va en dos porque una puede parar y la otra no:
 *
 * - `matriculaEnListaFamilia`: sin leer la matrícula no se sabe si está en `lista`, y sin eso no se avisa: lanza
 *   (censo C, 2026-12-03). Quien llama la pone ANTES de leer la ficha médica, que deja su lectura registrada.
 * - `firmaFichaFamilia`: si el estado de la firma no se lee, no hay estado: ni aviso ni firma (como la página). No
 *   para, y puede ir después. `estado_firma_ficha` solo lee, pero no está marcada STABLE y el escáner de cadena la
 *   cuenta como escritura: delante de las secciones daría «se guardó y te digo que no».
 * - Al autorizado no se le pregunta nada: ni matrícula ni firma, `estadoFirma` `null` y sin aviso.
 */
export async function matriculaEnListaFamilia(
  acceso: Extract<AccesoFamiliaNino, { tipo: 'ok' }>
): Promise<boolean> {
  if (!acceso.esTutorLegal) return false
  const supabase = await createClient()
  const { data: matriculasNino, error: errMatriculas } = await supabase
    .from('matriculas')
    .select('estado')
    .eq('nino_id', acceso.nino.id)
    .is('fecha_baja', null)
    .is('deleted_at', null)
  if (errMatriculas) throw new LecturaFallida('ficha del niño: matrícula', errMatriculas)
  return estadoMatriculaVigente(matriculasNino ?? []) === 'lista'
}

export async function firmaFichaFamilia(
  acceso: Extract<AccesoFamiliaNino, { tipo: 'ok' }>,
  enLista: boolean
) {
  if (!acceso.esTutorLegal) return { estadoFirma: null, avisoFirma: false }
  const supabase = await createClient()
  const firmaFicha = await leerEstadoFirmaFicha(supabase, acceso.nino.id)
  const estadoFirma = firmaFicha.ok ? firmaFicha.data : null
  return { estadoFirma, avisoFirma: enLista && estadoFirma?.vigente === true }
}

/**
 * Las secciones de la ficha que comparten la página y la app, cada una con su puerta (la misma que tenía la página):
 *
 * - La ficha médica: una sola lectura, que queda registrada y distingue «no hay» de «no se leyó» y de «bloqueada».
 *   Va la última de lo que puede parar (ver abajo): quien llama no lee después nada que pare.
 * - El permiso de imagen, el recorrido y quién ha leído la ficha médica: solo el tutor legal.
 * - La agenda y las ausencias: con `puede_ver_agenda`. `null` en las dos es «no se pudo leer» (censo C: pantalla
 *   diaria, por sección); sin el permiso, la agenda es `null` y las ausencias `[]`, y quien pinta mira el permiso.
 * - La foto: `null` es «no se pudo leer».
 * - Los campos del alta: el lugar de nacimiento, todos; el resto, el tutor legal (fase 5).
 */
export async function seccionesFamiliaNino(
  acceso: Extract<AccesoFamiliaNino, { tipo: 'ok' }>,
  fecha: string
) {
  const { nino, userId, permisos, esTutorLegal } = acceso
  const id = nino.id
  const supabase = await createClient()

  const pedagogicos = await getDatosPedagogicos(id)
  const estadoImagen =
    esTutorLegal && userId
      ? await getEstadoImagenNino(id, nino.puede_aparecer_en_fotos === true, userId)
      : null
  const agenda = permisos.puede_ver_agenda
    ? await oNoLeido(getAgendaDelDia(id, fecha), 'ficha del niño: agenda del día')
    : null
  const ausencias = permisos.puede_ver_agenda
    ? await oNoLeido(getAusenciasNino(id), 'ficha del niño: ausencias')
    : []
  const recorrido = esTutorLegal ? await getRecorridoNinoFamilia(id) : null
  const foto = await oNoLeido(firmarFotoNino(nino.foto_url), 'ficha del niño: foto')
  const camposAlta = await leerCamposAltaFicha(supabase, id, esTutorLegal)
  // La ficha médica, la ÚLTIMA de lo que puede parar: leerla deja su fila en `lecturas_ficha_medica`, y una lectura
  // caída después contestaría «no se pudo leer» con la lectura ya registrada (escáner «se guardó y te digo que no»).
  // Quién la ha leído va detrás, para que salga también esta lectura (como antes); no para, dice `error`.
  const medica = await leerInfoMedicaParaEditar(id, 'ficha')
  const lecturas = esTutorLegal ? await getLecturasFichaMedica(id) : null

  return {
    medica,
    pedagogicos,
    estadoImagen,
    agenda,
    ausencias,
    recorrido,
    lecturas,
    foto,
    camposAlta,
  }
}

export type SeccionesFamiliaNino = Awaited<ReturnType<typeof seccionesFamiliaNino>>
