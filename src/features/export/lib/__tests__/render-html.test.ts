import { describe, expect, it } from 'vitest'

import { datosBloqueadosEnExport, fichaMedicaBloqueadaEnExport } from '../recolectar'
import { renderExportHtml, type Etiquetador } from '../render-html'
import type { DocumentoExport } from '../../types'

// Traductor falso: devuelve la clave (suficiente para asserts estructurales).
const t: Etiquetador = (k: string) => k

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0 L10 10"/></svg>'

function docDeNino(extra: Record<string, unknown> = {}): DocumentoExport {
  return {
    _meta: {
      generado_en: '2026-06-15T08:30:45.123456Z',
      derecho: 'acceso (art. 15) + portabilidad (art. 20)',
      formato: 'JSON estructurado + copia HTML legible',
      nota: 'x',
      solicitado_por: 'u1',
    },
    nino: {
      ficha: {
        id: '11111111-1111-1111-1111-111111111111',
        centro_id: '22222222-2222-2222-2222-222222222222',
        nombre: 'Lía',
        apellidos: 'Pérez',
        fecha_nacimiento: '2024-03-15',
        sexo: 'F',
        foto_url: 'centro/lia.jpg',
        created_at: '2026-01-01T00:00:00Z',
      },
      info_medica_emergencia: { medico_familia: 'Dra. García' },
      datos_pedagogicos: [],
      vinculos_familiares: [],
      agendas_diarias: [],
      asistencias: [],
      ausencias: [],
      informes_evolucion: [],
      autorizaciones: [],
      firmas: [
        {
          id: '33333333-3333-3333-3333-333333333333',
          texto_hash: 'abc123def456',
          texto_version: 'v1',
          decision: 'firmado',
          nombre_tecleado: 'Madre Pérez',
          firma_imagen: SVG,
          firmado_at: '2026-05-02T10:11:12Z',
        },
      ],
      administraciones_medicacion: [],
      adjuntos: [],
      fotos_compartidas: [],
      ...extra,
    },
  }
}

describe('fichaMedicaBloqueadaEnExport', () => {
  it('con el niño purgado dice que se borró, no que se conserva ni por qué curso', () => {
    const nota = fichaMedicaBloqueadaEnExport('2026-06-15', true)._nota
    expect(nota).toContain('se borró el 15/06/2026')
    expect(nota).not.toContain('terminó el curso')
    expect(nota).not.toContain('Se conserva')
  })
})

describe('renderExportHtml', () => {
  it('la ficha médica bloqueada: dice que existe, que está bloqueada, desde cuándo, por qué y cómo pedirla, sin sus datos', () => {
    const html = renderExportHtml(
      docDeNino({ info_medica_emergencia: fichaMedicaBloqueadaEnExport('2026-08-01') }),
      t,
      'es'
    )
    // Premisa: la sección de salud sale, y sin la ficha del documento de prueba.
    expect(html).toContain('doc.secciones.salud')
    expect(html).not.toContain('Dra. García')
    expect(html).toContain(
      'Existe información médica del niño y está BLOQUEADA desde el 01/08/2026'
    )
    expect(html).toContain('terminó el curso en que causó baja')
    expect(html).toContain('art. 32 LOPDGDD')
    expect(html).toContain('pídela por escrito a la dirección del centro')
    // El campo con la fecha, con su etiqueta traducida.
    expect(html).toContain('doc.campos.bloqueada_desde')
    expect(html).toContain('01/08/2026</dd>')
  })

  it('lo bloqueado tras la purga: dice qué hay, cuánto, desde cuándo, por qué y cómo pedirlo', () => {
    const html = renderExportHtml(
      docDeNino({
        datos_bloqueados: datosBloqueadosEnExport([
          { codigo: 'firmas', n: 2, desde: '2027-03-01' },
          { codigo: 'lecturas_ficha_medica', n: 5, desde: '2027-02-10' },
        ]),
      }),
      t,
      'es'
    )
    expect(html).toContain('doc.secciones.datos_bloqueados')
    expect(html).toContain(
      'firmas de autorizaciones (2, desde el 01/03/2027); registro de consultas de la ficha médica (5, desde el 10/02/2027)'
    )
    expect(html).toContain('la ley obliga a guardar estos durante un plazo')
    expect(html).toContain('art. 32 LOPDGDD')
    expect(html).toContain('pídelos por escrito a la dirección del centro')
    // La fecha más antigua, con su etiqueta traducida.
    expect(html).toContain('doc.campos.bloqueados_desde')
    expect(html).toContain('10/02/2027</dd>')
  })

  it('sin nada bloqueado no sale la sección', () => {
    expect(renderExportHtml(docDeNino(), t, 'es')).not.toContain('doc.secciones.datos_bloqueados')
  })

  it('10b y 10c: con firmas de la ficha, dice que la copia firmada existe, la fecha de cada una y que se pide a Dirección; sin firmas, nada', () => {
    const firma = (firmado_at: string) => ({
      firmado_at,
      metodo_firma: 'digital',
      rol_firmante: 'tutor_legal_principal',
      contenido_sha256: 'a'.repeat(64),
      ficha_version: 1,
      plantilla_pdf_version: 1,
    })
    const html = renderExportHtml(
      docDeNino({ firmas_ficha: [firma('2026-11-18T10:00:00Z'), firma('2026-11-20T09:00:00Z')] }),
      t,
      'es'
    )
    // Premisa: la sección sale.
    expect(html).toContain('doc.secciones.firmas_ficha')
    expect(html).toContain(
      '<h3>doc.secciones.firmas_ficha</h3><p class="nota">doc.copia_ficha_firmada 18/11/2026, 20/11/2026. doc.copia_ficha_firmada_como</p>'
    )
    // El sello se enseña: es con lo que se comprueba la copia.
    expect(html).toContain('doc.campos.contenido_sha256')
    // Sin firmas no se dice que exista ninguna copia.
    const vacio = renderExportHtml(docDeNino({ firmas_ficha: [] }), t, 'es')
    expect(vacio).toContain('doc.secciones.firmas_ficha')
    expect(vacio).not.toContain('doc.copia_ficha_firmada')
    expect(vacio).not.toContain('doc.copia_ficha_firmada_como')
  })

  it('oculta identificadores, hashes, versiones y timestamps técnicos', () => {
    const html = renderExportHtml(docDeNino(), t, 'es')
    expect(html).not.toContain('11111111-1111-1111-1111-111111111111') // ficha.id
    expect(html).not.toContain('22222222-2222-2222-2222-222222222222') // centro_id
    expect(html).not.toContain('33333333') // firma.id
    expect(html).not.toContain('texto_hash')
    expect(html).not.toContain('abc123def456')
    expect(html).not.toContain('texto_version')
    expect(html).not.toContain('centro/lia.jpg') // foto_url técnico
    expect(html).not.toContain('created_at')
  })

  it('formatea fechas como DD/MM/AAAA sin horas ni microsegundos', () => {
    const html = renderExportHtml(docDeNino(), t, 'es')
    expect(html).toContain('15/03/2024') // fecha_nacimiento
    expect(html).toContain('02/05/2026') // firmado_at (solo fecha)
    expect(html).not.toContain('2024-03-15')
    expect(html).not.toContain('.123456')
    expect(html).not.toContain('T08:30')
  })

  it('renderiza la firma como imagen y muestra el contenido legible', () => {
    const html = renderExportHtml(docDeNino(), t, 'es')
    expect(html).toContain('<img class="firma"')
    expect(html).toContain('data:image/svg+xml')
    expect(html).toContain('Madre Pérez')
    expect(html).toContain('Dra. García')
  })

  it('incluye títulos de sección', () => {
    const html = renderExportHtml(docDeNino(), t, 'es')
    expect(html).toContain('doc.secciones.salud')
    expect(html).toContain('doc.secciones.autorizaciones_firmas')
  })

  it('omite los campos vacíos en vez de pintar "—"', () => {
    const html = renderExportHtml(
      {
        _meta: docDeNino()._meta,
        nino: {
          ficha: { nombre: 'Lía', apellidos: '', nacionalidad: null, fecha_nacimiento: undefined },
        },
      } as never,
      t,
      'es'
    )
    expect(html).not.toContain('—')
    expect(html).not.toContain('doc.campos.apellidos') // vacío → omitido
    expect(html).not.toContain('doc.campos.nacionalidad') // null → omitido
    expect(html).toContain('Lía') // el que sí tiene valor se mantiene
  })

  it('el niño, el documento y la cita salen con su etiqueta, en lugar del id (2c)', () => {
    const html = renderExportHtml(
      {
        _meta: docDeNino()._meta,
        usuario: {
          ficha: { nombre_completo: 'Madre Pérez' },
          firmas_realizadas: [
            { nino: 'Lía Pérez', documento: { titulo: 'Salida al parque', tipo: 'excursion' } },
          ],
          invitaciones_a_citas: [
            { cita: { titulo: 'Tutoría de octubre', fecha: '2026-10-20' }, estado: 'aceptada' },
          ],
        },
      } as never,
      t,
      'es'
    )
    expect(html).toContain('<dt>doc.campos.nino</dt><dd>Lía Pérez</dd>')
    expect(html).toContain('<dt>doc.campos.documento</dt>')
    expect(html).toContain('Salida al parque')
    expect(html).toContain('<dt>doc.campos.cita</dt>')
    expect(html).toContain('Tutoría de octubre')
    expect(html).toContain('20/10/2026')
  })

  it('quién está vinculado al niño sale con su etiqueta (2d)', () => {
    const html = renderExportHtml(
      docDeNino({
        vinculos_familiares: [{ adulto: 'Madre Pérez', tipo_vinculo: 'tutor_legal_principal' }],
      }),
      t,
      'es'
    )
    expect(html).toContain('<dt>doc.campos.adulto</dt><dd>Madre Pérez</dd>')
  })

  it('no incluye la sección de Mensajes (solo van en datos.json)', () => {
    const html = renderExportHtml(
      {
        _meta: docDeNino()._meta,
        usuario: {
          ficha: { nombre_completo: 'Madre Pérez' },
          mensajes: [{ contenido: 'hola', fecha: '2026-05-01' }],
        },
      } as never,
      t,
      'es'
    )
    expect(html).not.toContain('doc.secciones.mensajes')
    expect(html).not.toContain('hola')
  })

  it('informes: muestra el texto de la pregunta y la etiqueta "Valoración"', () => {
    const html = renderExportHtml(
      {
        _meta: docDeNino()._meta,
        nino: {
          ficha: { nombre: 'Lía' },
          informes_evolucion: [
            {
              id: 'inf1',
              periodo: 'trimestre_2',
              estructura_snapshot: [
                { titulo: 'Autonomía', items: [{ id: 'i1', texto: '¿Come solo/a?' }] },
              ],
              respuestas: { i1: { valoracion: 'conseguido', comentario: 'Genial' } },
            },
          ],
        },
      } as never,
      t,
      'es'
    )
    expect(html).toContain('¿Come solo/a?') // texto de la pregunta
    expect(html).not.toContain('Item 1') // ya no el genérico
    expect(html).toContain('doc.campos.valoracion') // etiqueta "Valoración" (no "Valoracion")
    expect(html).toContain('doc.valores.conseguido') // valoración mapeada
    expect(html).toContain('Autonomía') // título del área
    expect(html).toContain('Genial') // comentario del ítem
  })

  it('la agenda: la siesta se traduce con la siesta y el estado del día con su campo (decisión 9, 2026-12-18)', () => {
    // Un traductor que dice de qué grupo sacó la palabra: así se ve que «nada» no sale igual en la comida que en la
    // siesta, ni «mixto» igual en el día que en el pañal.
    const html = renderExportHtml(
      docDeNino({
        // La forma que da PostgREST: con una siesta por día (`suenos_una_por_dia`), la siesta de la agenda viene
        // como OBJETO (o null), no como lista.
        agendas_diarias: [
          {
            fecha: '2026-12-18',
            estado_general: 'mixto',
            humor: 'cansado',
            comidas: [{ momento: 'comida', cantidad: 'nada' }],
            suenos: { cantidad: 'nada' },
            deposiciones: [{ tipo: 'mixto', cantidad: 'poca' }],
          },
          {
            fecha: '2026-12-17',
            comidas: [],
            suenos: { cantidad: 'media_siesta' },
            deposiciones: [],
          },
          { fecha: '2026-12-16', comidas: [], suenos: null, deposiciones: [] },
        ],
      }),
      (k: string) => `«${k}»`,
      'va'
    )
    expect(html).toContain('«doc.valores.nada»')
    expect(html).toContain('«doc.cantidad_sueno.nada»')
    expect(html).toContain('«doc.cantidad_sueno.media_siesta»')
    expect(html).toContain('«doc.estado_general.mixto»')
    expect(html).toContain('«doc.humor.cansado»')
    expect(html).toContain('«doc.valores.mixto»')
    expect(html).toContain('«doc.valores.poca»')
    // Ninguno sale humanizado en castellano.
    for (const crudo of ['Media siesta', 'Cansado', 'Poca', 'Mixto'])
      expect(html).not.toContain(crudo)
    // La siesta no se lleva su sección a las comidas: hay un «nada» de cada.
    expect(html.match(/doc\.valores\.nada/g)).toHaveLength(1)
    expect(html.match(/doc\.cantidad_sueno\.nada/g)).toHaveLength(1)
  })

  it('mapea valores de enum a su etiqueta i18n (no semi-crudos)', () => {
    const html = renderExportHtml(
      {
        _meta: docDeNino()._meta,
        usuario: {
          ficha: { nombre_completo: 'Madre Pérez', idioma_preferido: 'es' },
          consentimientos: [{ tipo: 'terminos', aceptado_en: '2025-09-01' }],
        },
      } as never,
      t,
      'es'
    )
    expect(html).toContain('doc.valores.es') // idioma "es" → etiqueta
    expect(html).toContain('doc.valores.terminos') // consentimiento "terminos" → etiqueta
    expect(html).not.toContain('>Terminos<') // ya no se humaniza el semi-crudo
  })

  it('export completo: los importes en euros con el idioma, sin rutas de Storage ni identificadores', () => {
    const html = renderExportHtml(
      {
        _meta: docDeNino()._meta,
        usuario: {
          ficha: { nombre_completo: 'Madre Pérez' },
          perfiles_familia: [
            {
              familia_id: '44444444-4444-4444-4444-444444444444',
              rol_familia: 'titular',
              direccion_ciudad: 'Valencia',
              dni_documento_path: 'centro/nino/dni.pdf',
            },
          ],
          cobros_familia: [
            {
              familia: 'Pérez',
              recibos: [
                {
                  anio: 2027,
                  mes: 1,
                  estado: 'borrador',
                  total_centimos: 12345,
                  lineas: [{ descripcion: 'Cuota', importe_centimos: 12345 }],
                },
              ],
            },
          ],
          lista_espera_contacto: [{ telefono_tutor: '600000015', email_tutor: 'a@b.test' }],
          adjuntos: [{ descripcion: 'DNI', url_firmada: 'https://firmado.test/dni' }],
        },
      } as never,
      t,
      'es'
    )
    expect(html).toContain('123,45') // céntimos → euros
    expect(html).toContain('€')
    expect(html).not.toContain('12345')
    expect(html).toContain('doc.secciones.perfil_familia')
    expect(html).toContain('doc.secciones.cobros_familia')
    expect(html).toContain('doc.secciones.lista_espera_contacto')
    expect(html).toContain('doc.secciones.documentos')
    expect(html).toContain('https://firmado.test/dni') // el DNI, como enlace firmado
    expect(html).not.toContain('centro/nino/dni.pdf') // nunca la ruta cruda
    expect(html).not.toContain('44444444')
    expect(html).toContain('doc.valores.titular')
  })

  it('censo C: un adjunto cuyo fichero no está dice por qué no tiene enlace, no «Sin datos»', () => {
    // La línea del adjunto, no la página: «Sin datos» sale también en las secciones vacías.
    const lineaDni = (adjunto: Record<string, unknown>) => {
      const html = renderExportHtml(
        {
          _meta: docDeNino()._meta,
          usuario: {
            ficha: { nombre_completo: 'X' },
            adjuntos: [{ descripcion: 'DNI', ...adjunto }],
          },
        } as never,
        t,
        'es'
      )
      return /<li>DNI — (.*?)<\/li>/.exec(html)?.[1] ?? 'SIN LÍNEA'
    }
    // Premisa: con enlace, el enlace; sin enlace y sin motivo, «Sin datos», como siempre.
    expect(lineaDni({ url_firmada: 'https://firmado.test/dni' })).toContain(
      'https://firmado.test/dni'
    )
    expect(lineaDni({ url_firmada: null })).toContain('doc.sin_datos')
    const linea = lineaDni({
      url_firmada: null,
      sin_enlace: 'fichero_no_encontrado',
      path: 'c/n/dni.pdf',
    })
    expect(linea).toContain('doc.fichero_no_encontrado')
    expect(linea).not.toContain('doc.sin_datos')
    expect(linea).not.toContain('c/n/dni.pdf')
  })

  it('export completo: las secciones nuevas del niño y la nota sin datos ampliados', () => {
    const html = renderExportHtml(
      docDeNino({
        lista_espera: [{ nombre_nino: 'Lía', estado: 'invitado' }],
        matriculas: [{ aula: 'Aula 1', estado: 'activa', motivo_baja: 'Interna' }],
        consentimientos: [{ tipo: 'imagen', otorgado_por: 'Padre Pérez' }],
        servicios_diarios: [{ fecha: '2027-01-15', servicio: 'comedor', presente: true }],
        datos_ampliados: { _nota: 'Solo los tutores legales y la Dirección.' },
      }),
      t,
      'en'
    )
    expect(html).toContain('doc.secciones.lista_espera')
    expect(html).toContain('doc.secciones.matriculas')
    expect(html).toContain('doc.secciones.consentimientos_nino')
    expect(html).toContain('doc.secciones.servicios_diarios')
    expect(html).toContain('doc.valores.comedor')
    expect(html).toContain('Padre Pérez')
    expect(html).toContain('Interna') // si el JSON lo trae (export de Dirección), se pinta
    expect(html).toContain('Solo los tutores legales y la Dirección.')
    expect(html).toContain('doc.secciones.datos_ampliados')
  })

  it('el centinela de la purga (zz) no sale como idioma', () => {
    const html = renderExportHtml(
      docDeNino({
        ficha: { nombre: '[borrado]', idioma_principal: 'zz' },
        datos_pedagogicos: [{ idiomas_casa: ['zz'], tipo_alimentacion: 'omnivora' }],
      }),
      t,
      'es'
    )
    expect(html).not.toContain('Zz')
    expect(html).not.toContain('>zz<')
    expect(html).not.toContain('doc.campos.idioma_principal')
    expect(html).not.toContain('doc.campos.idiomas_casa')
    expect(html).toContain('doc.valores.omnivora') // el resto de la fila sí sale
  })

  it('una sección que llega como objeto (una clave uno a uno) sale como una fila, null como ninguna, y lo demás para el export (2026-12-18)', () => {
    const MARCA = 'zz-aula-seccion-objeto'
    // Premisa: la misma fila, en lista, sale en el datos.html (si no, el aserto del objeto no diría nada).
    expect(renderExportHtml(docDeNino({ matriculas: [{ aula: MARCA }] }), t, 'es')).toContain(MARCA)
    // El objeto: hasta el 2026-12-18 `seccion()` lo convertía en «Sin datos» y la fila no salía.
    expect(renderExportHtml(docDeNino({ matriculas: { aula: MARCA } }), t, 'es')).toContain(MARCA)
    expect(renderExportHtml(docDeNino({ matriculas: null }), t, 'es')).not.toContain(MARCA)
    // Lo que no es una fila no sale «Sin datos»: el export no sale.
    expect(() => renderExportHtml(docDeNino({ matriculas: 'activa' }), t, 'es')).toThrow(
      /una sección esperaba filas y llegó un string/
    )
  })

  /**
   * Los nueve sitios de `render-html.ts` que leían filas con `Array.isArray(x) ? x : []` (2026-12-18): con un objeto
   * (una clave que pase a ser uno a uno), la fila desaparecía del datos.html sin avisar. Cada sitio, en tres formas:
   * en lista (la premisa: su marca sale), como objeto (tiene que salir igual) y como string (el export no sale).
   */
  it('los nueve sitios que leen filas: el objeto sale como una fila y lo que no es una fila para el export (2026-12-18)', () => {
    type Forma = (v: unknown) => DocumentoExport
    const conNino =
      (clave: string): Forma =>
      (v) =>
        docDeNino({ [clave]: v })
    const conUsuario =
      (clave: string): Forma =>
      (v) => ({ ...docDeNino(), usuario: { ficha: {}, [clave]: v } })
    const informe = (estructura: unknown, idItem: string) => [
      { estructura_snapshot: estructura, respuestas: { [idItem]: { valoracion: 'si' } } },
    ]
    const SITIOS: Array<{
      sitio: string
      fila: Record<string, unknown>
      marca: string
      doc: Forma
    }> = [
      { sitio: 'seccion', fila: { aula: 'zz-s1' }, marca: 'zz-s1', doc: conNino('matriculas') },
      {
        sitio: 'seccionFirmasFicha',
        fila: { firmado_at: '2026-05-02T10:11:12Z' },
        marca: 'doc.copia_ficha_firmada',
        doc: conUsuario('firmas_ficha_realizadas'),
      },
      {
        sitio: 'seccionDocumentos',
        fila: { descripcion: 'zz-s3', url_firmada: 'https://x.test/a.pdf' },
        marca: 'zz-s3',
        doc: conUsuario('adjuntos'),
      },
      {
        sitio: 'renderFotos.adjuntos',
        fila: { descripcion: 'zz-s4', url_firmada: 'https://x.test/b.jpg' },
        marca: 'zz-s4',
        doc: conNino('adjuntos'),
      },
      {
        sitio: 'renderFotos.fotos_compartidas',
        fila: { descripcion: 'zz-s5' },
        marca: 'zz-s5',
        doc: conNino('fotos_compartidas'),
      },
      {
        sitio: 'renderValoracionesInforme.estructura',
        fila: { titulo: 'a', items: [{ id: 'i6', texto: 'zz-s6' }] },
        marca: 'zz-s6',
        doc: (v) => docDeNino({ informes_evolucion: informe(v, 'i6') }),
      },
      {
        sitio: 'renderValoracionesInforme.items',
        fila: { id: 'i7', texto: 'zz-s7' },
        marca: 'zz-s7',
        doc: (v) => docDeNino({ informes_evolucion: informe([{ titulo: 'a', items: v }], 'i7') }),
      },
      {
        sitio: 'seccionInformes',
        fila: { observaciones: 'zz-s8' },
        marca: 'zz-s8',
        doc: conNino('informes_evolucion'),
      },
      {
        sitio: 'renderNino.firmas',
        fila: { nombre_tecleado: 'zz-s9' },
        marca: 'zz-s9',
        doc: conNino('firmas'),
      },
    ]
    const html = (d: DocumentoExport) => renderExportHtml(d, t, 'es')
    // Premisa: en lista, la marca de cada sitio sale (si no, que no salga como objeto no diría nada).
    expect(
      SITIOS.filter((s) => !html(s.doc([s.fila])).includes(s.marca)).map((s) => s.sitio)
    ).toEqual([])
    expect(SITIOS).toHaveLength(9)
    // El objeto: hasta el 2026-12-18 estos sitios lo convertían en nada.
    const perdidos = SITIOS.filter((s) => !html(s.doc(s.fila)).includes(s.marca)).map(
      (s) => s.sitio
    )
    // Lo que no es una fila: el export no sale.
    const noLanzan = SITIOS.filter((s) => {
      try {
        html(s.doc('zz-no-es-una-fila'))
        return true
      } catch (e) {
        return !/esperaba filas y llegó un string/.test(String(e))
      }
    }).map((s) => s.sitio)
    expect({ perdidos, noLanzan }).toEqual({ perdidos: [], noLanzan: [] })
  })
})
