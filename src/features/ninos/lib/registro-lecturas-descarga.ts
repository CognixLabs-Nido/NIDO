import 'server-only'

import { getTranslations } from 'next-intl/server'

import { getLecturasFichaMedica } from '../queries/get-lecturas-ficha-medica'
import { getNinoById } from '../queries/get-ninos'

import { renderRegistroLecturasHtml } from './registro-lecturas-html'

export type RegistroDescargable =
  | { tipo: 'ok'; html: string; nombreFichero: string }
  | { tipo: 'no_autorizado' }
  | { tipo: 'bloqueado' }
  | { tipo: 'error' }

/**
 * El registro de quién ha leído la ficha médica de un niño, en el HTML imprimible que descargan la web
 * (`/[locale]/export/lecturas-ficha-medica/[id]`) y la app (`/api/app/v1/familia/nino/[id]/lecturas`). La autorización
 * es la de `lecturas_ficha_medica` en la BD, con la sesión de quien descarga (tutor legal con vínculo vivo o
 * Dirección del centro): quien no puede leerlo recibe `no_autorizado`. `bloqueado`: el niño está purgado y el
 * registro no se entrega en la app (art. 32). `error`: la lectura cayó.
 */
export async function registroLecturasDescargable(
  ninoId: string,
  locale: string
): Promise<RegistroDescargable> {
  const registro = await getLecturasFichaMedica(ninoId)
  if (registro.tipo !== 'ok') return { tipo: registro.tipo }
  const nino = await getNinoById(ninoId, { incluirArchivado: true })
  if (!nino) return { tipo: 'no_autorizado' }
  const t = await getTranslations({ locale, namespace: 'ficha_medica_lecturas' })
  const generadoEn = new Date()
  const html = renderRegistroLecturasHtml(
    {
      nino: [nino.nombre, nino.apellidos].filter(Boolean).join(' '),
      generadoEn,
      lecturas: registro.lecturas,
    },
    t,
    locale
  )
  const fecha = generadoEn.toISOString().slice(0, 10)
  return { tipo: 'ok', html, nombreFichero: `nido-registro-ficha-medica-${fecha}.html` }
}
