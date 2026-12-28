import { Redirect } from 'expo-router'

import { Aviso, Cargando } from '../src/componentes/Aviso'
import { Acuses } from '../src/componentes/Acuses'
import { useIdioma } from '../src/i18n/Idioma'
import { useSesion } from '../src/sesion/Sesion'

/** La puerta de la app: según la sesión, al login, a los acuses, a elegir perfil o al Inicio del perfil. */
export default function Puerta() {
  const { estado, recargar } = useSesion()
  const { t } = useIdioma()
  switch (estado.tipo) {
    case 'cargando':
      return <Cargando />
    case 'sin_config':
      return <Aviso texto={t('app.sin_config')} />
    case 'fuera':
      return <Redirect href="/entrar" />
    case 'acuses':
      return <Acuses />
    case 'error':
      return (
        <Aviso
          texto={t(estado.error)}
          boton={t('app.reintentar')}
          onPress={() => void recargar()}
        />
      )
    case 'dentro':
      return estado.perfil ? <Redirect href="/inicio" /> : <Redirect href="/perfiles" />
  }
}
