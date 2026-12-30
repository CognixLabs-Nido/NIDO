import 'server-only'

import { destinoGateFamilia, estadoAltaFamilia } from '@/features/alta/lib/gate-familia'
import {
  getEstadoCentro,
  type ContextoCentro,
} from '@/features/centros/contexto/get-contexto-centro'
import { rolDeFamilia } from '@/features/centros/contexto/puertas-de-area'

import { areaDeLaApp } from './perfiles'
import { error, rutaDeLaApp } from './ruta'

/**
 * Una ruta de familia de la app (`/api/app/v1/familia/…`, spec `app-movil-familia.md`): lo que hace el layout de
 * `/family` en la web antes de servir una página, sin redirigir.
 *
 *  - sin centro activo → 409 `app.elegir_centro`;
 *  - con otro perfil puesto (la profesora-madre con el de profesora, Dirección) → 403 `app.otra_area`. El perfil
 *    activo manda también por la API (decisión del 2026-12-30);
 *  - el tutor legal sin ningún hijo activo y con uno en alta → 409 `app.alta_pendiente`, donde la web le manda al
 *    asistente (`destinoGateFamilia`). Solo en lo que en la web vive bajo `/family`: las comunicaciones
 *    (`/messages`, `/citas`, `/reminders`) no pasan por ese layout, y sus rutas llevan `{ gateDelAlta: false }`.
 *
 * Lo que se lee después lo cierra cada consulta, la misma que usa la página, y lo autoriza la RLS.
 */
export async function rutaDeFamilia(
  request: Request,
  fn: (contexto: ContextoCentro) => Promise<Response>,
  { gateDelAlta = true }: { gateDelAlta?: boolean } = {}
): Promise<Response> {
  return rutaDeLaApp(request, async () => {
    const estado = await getEstadoCentro()
    if (estado.tipo === 'sin_sesion') return error('app.sin_sesion', 401)
    if (estado.tipo !== 'activo') return error('app.elegir_centro', 409)
    const contexto = estado.contexto
    if (areaDeLaApp(contexto) !== 'familia' || !rolDeFamilia(contexto))
      return error('app.otra_area', 403)
    if (gateDelAlta && destinoGateFamilia(await estadoAltaFamilia(contexto.centroId)))
      return error('app.alta_pendiente', 409)
    return fn(contexto)
  })
}
