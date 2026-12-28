import * as WebBrowser from 'expo-web-browser'

import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'

import { Aviso } from './Aviso'

/**
 * La cuenta tiene acuses pendientes (términos y privacidad): se aceptan en la web, en el navegador (decisión del
 * 2026-12-27: «Invitación, contraseña olvidada y términos: en el navegador al principio»). Al volver, se reintenta.
 */
export function Acuses() {
  const { base, recargar } = useSesion()
  const { t, idioma } = useIdioma()
  return (
    <Aviso
      texto={t('app.acuses_pendientes')}
      boton={t('app.abrir_en_la_web')}
      onPress={async () => {
        if (base) await WebBrowser.openBrowserAsync(`${base}/${idioma}/aceptar-terminos`)
        await recargar()
      }}
    />
  )
}
