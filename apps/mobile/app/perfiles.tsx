import { Redirect, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { Aviso } from '../src/componentes/Aviso'
import { color } from '../src/componentes/estilo'
import { Tarjeta } from '../src/componentes/Tarjeta'
import { useIdioma } from '../src/i18n/Idioma'
import { useSesion } from '../src/sesion/Sesion'

/**
 * El cambio de perfil (decisión del 2026-12-27): una tarjeta por perfil, centro y área, con las mismas puertas que
 * la web. Al elegir, la API lo registra (el superusuario, en `audit_log`) y la app entra en su Inicio.
 */
export default function Perfiles() {
  const { estado, elegir, salir } = useSesion()
  const { t } = useIdioma()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)

  if (estado.tipo !== 'dentro') return <Redirect href="/" />
  const { perfiles } = estado.yo
  if (perfiles.length === 0)
    return (
      <Aviso
        texto={t('app.perfiles.ninguno')}
        boton={t('app.menu.salir')}
        onPress={() => void salir()}
      />
    )

  return (
    <SafeAreaView style={estilos.pantalla}>
      <ScrollView contentContainerStyle={estilos.contenido}>
        <Text style={estilos.titulo}>{t('app.perfiles.titulo')}</Text>
        {error && (
          <Text accessibilityRole="alert" style={estilos.error}>
            {t(error)}
          </Text>
        )}
        <View style={estilos.rejilla}>
          {perfiles.map((p) => (
            <Tarjeta
              key={p.centroId}
              titulo={`${t(`app.perfiles.${p.area}`)}\n${p.centro ?? t('app.perfiles.centro_sin_nombre')}`}
              textoNoLeido={t('app.contadores.no_leido')}
              onPress={async () => {
                const e = await elegir(p)
                setError(e)
                if (!e) router.replace('/inicio')
              }}
            />
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: color.fondo },
  contenido: { padding: 16, gap: 16 },
  titulo: { fontSize: 22, fontWeight: '700', color: color.texto },
  error: { color: color.error },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
})
