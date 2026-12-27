// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * «Agenda» pasa a llamarse «Citas» para todos (decisión del 2026-12-16): en la app, «Agenda» es la agenda
 * diaria del niño, y el calendario de citas se llamaba igual. Este censo recorre los textos de los tres
 * idiomas y lista cada valor que dice «agenda». Los que se quedan van aquí, por idioma y CLAVE exacta, con
 * su motivo: todos nombran la agenda diaria (o la app entera). Cualquier otro texto con «agenda» pone el
 * test rojo, y el recuento es exacto: uno que desaparece también.
 */

const RAIZ = path.resolve(__dirname, '../../..')
const IDIOMAS = ['es', 'en', 'va'] as const

const SE_QUEDAN: Record<string, string> = {
  'es:home.subtitle': 'describe la app entera («agenda digital»)',
  'en:home.subtitle': 'describe la app entera («digital agenda»)',
  'va:home.subtitle': 'describe la app entera («agenda digital»)',
  'es:agenda.title': 'el título de la agenda diaria',
  'en:agenda.title': 'el título de la agenda diaria',
  'va:agenda.title': 'el título de la agenda diaria',
  'es:teacher.nav.agenda_diaria': 'la entrada del menú de la profesora a la agenda diaria',
  'en:teacher.nav.agenda_diaria': 'la entrada del menú de la profesora a la agenda diaria',
  'va:teacher.nav.agenda_diaria': 'la entrada del menú de la profesora a la agenda diaria',
  'es:app.destinos.agenda_diaria': 'el sitio de la agenda diaria en el menú de la app móvil',
  'en:app.destinos.agenda_diaria': 'el sitio de la agenda diaria en el menú de la app móvil',
  'va:app.destinos.agenda_diaria': 'el sitio de la agenda diaria en el menú de la app móvil',
  'es:teacher.agenda_diaria.title': 'el título de la entrada «Agenda diaria» de la profesora',
  'en:teacher.agenda_diaria.title': 'el título de la entrada «Agenda diaria» de la profesora',
  'va:teacher.agenda_diaria.title': 'el título de la entrada «Agenda diaria» de la profesora',
  'es:teacher.agenda_diaria.ningun_aula_descripcion': 'la profesora sin aulas: su agenda diaria',
  'en:teacher.agenda_diaria.ningun_aula_descripcion': 'la profesora sin aulas: su agenda diaria',
  'va:teacher.agenda_diaria.ningun_aula_descripcion': 'la profesora sin aulas: su agenda diaria',
  'es:teacher.aula.tarjetas.agenda':
    'la tarjeta «Agenda diaria» del aula, que lleva a la agenda diaria',
  'en:teacher.aula.tarjetas.agenda':
    'la tarjeta «Agenda diaria» del aula, que lleva a la agenda diaria',
  'va:teacher.aula.tarjetas.agenda':
    'la tarjeta «Agenda diaria» del aula, que lleva a la agenda diaria',
  'es:family.nino.tabs.agenda': 'la sección de agenda diaria en la ficha del niño de la familia',
  'en:family.nino.tabs.agenda': 'la sección de agenda diaria en la ficha del niño de la familia',
  'va:family.nino.tabs.agenda': 'la sección de agenda diaria en la ficha del niño de la familia',
  'es:family.nino.agenda.sin_permiso.title': 'esa misma sección, sin permiso',
  'en:family.nino.agenda.sin_permiso.title': 'esa misma sección, sin permiso',
  'va:family.nino.agenda.sin_permiso.title': 'esa misma sección, sin permiso',
  'es:export.doc.secciones.agenda': 'la agenda diaria en la exportación de datos',
  'va:export.doc.secciones.agenda': 'la agenda diaria en la exportación de datos (en: «Daily log»)',
  'es:export.doc.campos.puede_ver_agenda': 'el permiso del autorizado a ver la agenda diaria',
  'va:export.doc.campos.puede_ver_agenda': 'el permiso del autorizado a ver la agenda diaria',
  'es:matricula.errors.alta_con_actividad': 'la actividad del niño: asistencia y agenda diaria',
  'va:matricula.errors.alta_con_actividad': 'la actividad del niño: asistencia y agenda diaria',
  'es:retencion_estado.operativa.etiqueta': 'los datos del día a día, con la agenda diaria',
  'va:retencion_estado.operativa.etiqueta': 'los datos del día a día, con la agenda diaria',
}

type Mensajes = { [clave: string]: string | Mensajes }

function textosConAgenda(idioma: string, mensajes: Mensajes, prefijo = ''): string[] {
  const res: string[] = []
  for (const [clave, valor] of Object.entries(mensajes)) {
    const ruta = prefijo ? `${prefijo}.${clave}` : clave
    if (typeof valor === 'string') {
      if (/agenda/i.test(valor)) res.push(`${idioma}:${ruta}`)
    } else {
      res.push(...textosConAgenda(idioma, valor, ruta))
    }
  }
  return res
}

function leer(idioma: string): Mensajes {
  return JSON.parse(readFileSync(path.join(RAIZ, 'messages', `${idioma}.json`), 'utf8')) as Mensajes
}

describe('ningún texto llama «Agenda» a las citas', () => {
  it('premisa: el detector caza «Agenda» en el menú de Dirección si vuelve', () => {
    const es = leer('es')
    // Premisa: hoy el menú de Dirección dice «Citas».
    expect((es.admin as Mensajes).nav).toMatchObject({ agenda: 'Citas' })
    const copia = structuredClone(es)
    ;((copia.admin as Mensajes).nav as Mensajes).agenda = 'Agenda'
    expect(textosConAgenda('es', copia)).toContain('es:admin.nav.agenda')
  })

  it('los textos con «agenda» son exactamente los de la agenda diaria', () => {
    const encontrados = IDIOMAS.flatMap((idioma) => textosConAgenda(idioma, leer(idioma)))
    expect(encontrados.sort()).toEqual(Object.keys(SE_QUEDAN).sort())
  })
})
