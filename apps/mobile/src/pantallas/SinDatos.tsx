import * as WebBrowser from 'expo-web-browser'

import { Aviso, Cargando } from '../componentes/Aviso'
import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'

import type { Lectura } from './useLectura'

/**
 * Lo que enseña una pantalla mientras no tiene datos: cargando, o el error con su botón. El alta pendiente abre la
 * web, que lleva al asistente (el alta en la app llega en el tramo 4 del PR 2); lo demás, reintentar.
 */
export function SinDatos({ lectura }: { lectura: Lectura<unknown> }) {
  const { t, idioma } = useIdioma()
  const { base } = useSesion()
  if (!lectura.error) return <Cargando />
  if (lectura.error === 'app.alta_pendiente')
    return (
      <Aviso
        texto={t('app.alta_pendiente')}
        boton={t('app.abrir_en_la_web')}
        onPress={() => {
          if (base) void WebBrowser.openBrowserAsync(`${base}/${idioma}/family`)
        }}
      />
    )
  return (
    <Aviso
      texto={t(lectura.error)}
      boton={t('app.reintentar')}
      onPress={() => void lectura.recargar()}
    />
  )
}
