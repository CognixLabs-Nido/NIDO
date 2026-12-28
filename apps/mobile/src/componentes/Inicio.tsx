import { useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'

import type { Respuesta } from '../api/cliente'
import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'

import { Aviso, Cargando } from './Aviso'
import { Tarjeta } from './Tarjeta'

interface DatosInicio {
  area: string
  contadores: {
    mensajes: number | null
    recordatorios: number | null
    citas: number | null
    pendientes?: number | null
  }
}

/**
 * El Inicio del perfil: tarjetas cuadradas con los contadores que la web enseña en su menú (no leídos, citas,
 * recordatorios y, en Dirección, pendientes). Un contador que no se pudo leer es «?».
 */
export function Inicio() {
  const { pedirConSesion } = useSesion()
  const { t } = useIdioma()
  const router = useRouter()
  const [datos, setDatos] = useState<DatosInicio | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [recargando, setRecargando] = useState(false)

  const aplicar = useCallback((r: Respuesta<DatosInicio>) => {
    if (r.ok) {
      setDatos(r.data)
      setError(null)
    } else setError(r.error)
  }, [])
  const cargar = useCallback(
    async () => aplicar(await pedirConSesion<DatosInicio>('inicio')),
    [aplicar, pedirConSesion]
  )

  useEffect(() => {
    let vivo = true
    void pedirConSesion<DatosInicio>('inicio').then((r) => {
      if (vivo) aplicar(r)
    })
    return () => {
      vivo = false
    }
  }, [aplicar, pedirConSesion])

  if (error && !datos)
    return <Aviso texto={t(error)} boton={t('app.reintentar')} onPress={() => void cargar()} />
  if (!datos) return <Cargando />
  const c = datos.contadores
  const tarjetas: { d: string; n: number | null | undefined }[] = [
    ...(c.pendientes !== undefined ? [{ d: 'pendientes', n: c.pendientes }] : []),
    { d: 'mensajes', n: c.mensajes },
    { d: 'citas', n: c.citas },
    { d: 'recordatorios', n: c.recordatorios },
  ]
  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      refreshControl={
        <RefreshControl
          refreshing={recargando}
          onRefresh={async () => {
            setRecargando(true)
            try {
              await cargar()
            } finally {
              setRecargando(false)
            }
          }}
        />
      }
    >
      <View style={estilos.rejilla}>
        {tarjetas.map(({ d, n }) => (
          <Tarjeta
            key={d}
            titulo={t(`app.destinos.${d}`)}
            contador={n}
            textoNoLeido={t('app.contadores.no_leido')}
            onPress={() => router.replace(`/${d}`)}
          />
        ))}
      </View>
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16 },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
})
