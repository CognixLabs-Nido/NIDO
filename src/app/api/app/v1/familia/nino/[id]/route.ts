import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'
import { getMenuDelDia } from '@/features/menus/queries/get-menu-del-dia'
import {
  accesoFamiliaNino,
  firmaFichaFamilia,
  matriculaEnListaFamilia,
  seccionesFamiliaNino,
} from '@/features/ninos/lib/lectura-familia-nino'
import { agruparRecorridoFamilia, etiquetaRecorrido } from '@/features/ninos/lib/recorrido-familia'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar, error } from '@/lib/app-movil/ruta'
import { oNoLeido } from '@/shared/lib/en-seccion'
import { etiquetaIdiomaPrincipal, idiomasVisibles } from '@/shared/lib/idioma-centinela'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * La ficha de un hijo, como `/family/nino/[id]`: el mismo cierre (`accesoFamiliaNino`) y las mismas secciones
 * (`seccionesFamiliaNino`), con su `?fecha=AAAA-MM-DD` para la agenda (sin ella, o mal formada, hoy en Madrid).
 *
 * - Lo que la web no abre (no existe, otro centro, o un alumno con el perfil de familia del personal) es 404
 *   `app.no_encontrado`.
 * - Con el alta de ESTE hijo en curso, `estado: 'en_alta'` y su nombre: la web enseña la tarjeta del asistente.
 * - Cada sección lleva su «no se pudo leer» como la página: `null` en la foto, la agenda, las ausencias y el menú;
 *   `leida: false` en la ficha médica; `leidos: false` en los pedagógicos. Sin `puede_ver_agenda`, la agenda y el
 *   menú no se leen y van `null`: la app mira el permiso antes, como la página.
 *
 * - `avisoFirma`: con la matrícula en `lista` y la ficha firmada vigente, editar la ficha médica la deja sin valor, y
 *   se avisa antes (`firmaFichaFamilia`, el de la página).
 *
 * Lo que la web decide al pintar lo decide aquí el servidor, con las mismas funciones, para no copiar reglas en la
 * app: la etiqueta del idioma principal (`etiquetaIdiomaPrincipal`, nunca el centinela de la purga), los idiomas de
 * casa sin ese centinela (`idiomasVisibles`) y el recorrido agrupado por curso con su etiqueta
 * (`agruparRecorridoFamilia`, `etiquetaRecorrido`).
 *
 * Fuera de este tramo (spec app-movil-familia.md, «Orden de los tramos»): los documentos del centro, los gastos de
 * gestión y «escribir a la profe» (tramo 3); la tarjeta sanitaria, la copia y la refirma de la ficha firmada y
 * «editar datos» (tramo 4, el alta). No se leen aquí.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  const fechaQuery = new URL(request.url).searchParams.get('fecha')
  const fecha = fechaQuery && /^\d{4}-\d{2}-\d{2}$/.test(fechaQuery) ? fechaQuery : hoyMadrid()
  return rutaDeFamilia(request, async ({ centroId }) => {
    const acceso = await accesoFamiliaNino(id, centroId)
    if (acceso.tipo === 'sin_acceso') return error('app.no_encontrado', 404)
    if (acceso.tipo === 'en_alta')
      return contestar({
        success: true,
        data: { estado: 'en_alta', nino: { id, nombre: acceso.nino.nombre } },
      })
    const { nino, permisos, esTutorLegal } = acceso
    // La matrícula del aviso de la ficha firmada ANTES de las secciones: estas leen la ficha médica, que deja su
    // lectura, y la matrícula puede parar. El estado de la firma, DESPUÉS: no para (ver `firmaFichaFamilia`).
    const enLista = await matriculaEnListaFamilia(acceso)
    const s = await seccionesFamiliaNino(acceso, fecha)
    const { avisoFirma } = await firmaFichaFamilia(acceso, enLista)
    const menu = permisos.puede_ver_agenda
      ? await oNoLeido(getMenuDelDia(nino.centro_id, fecha), 'app ficha del niño: menú')
      : null
    return contestar({
      success: true,
      data: {
        estado: 'ficha',
        fecha,
        nino: {
          id: nino.id,
          nombre: nino.nombre,
          apellidos: nino.apellidos,
          fecha_nacimiento: nino.fecha_nacimiento,
          nacionalidad: nino.nacionalidad,
          idioma_principal: etiquetaIdiomaPrincipal(nino.idioma_principal),
          puede_aparecer_en_fotos: nino.puede_aparecer_en_fotos,
        },
        permisos,
        esTutorLegal,
        avisoFirma,
        foto: s.foto,
        camposAlta: s.camposAlta,
        medica: s.medica,
        pedagogicos:
          s.pedagogicos.leidos && s.pedagogicos.datos
            ? {
                leidos: true,
                datos: {
                  ...s.pedagogicos.datos,
                  idiomas_casa: idiomasVisibles(s.pedagogicos.datos.idiomas_casa),
                },
              }
            : s.pedagogicos,
        estadoImagen: s.estadoImagen,
        agenda: s.agenda,
        menu,
        ausencias: s.ausencias,
        recorrido:
          s.recorrido &&
          agruparRecorridoFamilia(s.recorrido).map((c) => ({
            curso_id: c.curso_id,
            curso_nombre: c.curso_nombre,
            tramos: c.tramos.map((tramo) => ({
              id: tramo.id,
              aula_nombre: tramo.aula_nombre,
              fecha_alta: tramo.fecha_alta,
              fecha_baja: tramo.fecha_baja,
              etiqueta: etiquetaRecorrido(tramo),
            })),
          })),
        lecturas: s.lecturas,
      },
    })
  })
}
