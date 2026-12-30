import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'
import type { Perfil } from '../sesion/tipos'

import { color } from './estilo'
import { Tarjeta } from './Tarjeta'

/**
 * Una tarjeta por perfil, centro y área, con las mismas puertas que la web. Al elegir, la API lo registra (el
 * superusuario, en `audit_log`) y la app entra en su Inicio. La usan la pantalla de elegir perfil y la de Perfil.
 *
 * La clave es centro y área: la profesora que es madre en su centro tiene dos perfiles en el mismo centro (decisión
 * del 2026-12-28).
 */
export function ListaDePerfiles({ perfiles }: { perfiles: readonly Perfil[] }) {
  const { elegir } = useSesion()
  const { t } = useIdioma()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      {error && (
        <Text accessibilityRole="alert" style={estilos.error}>
          {t(error)}
        </Text>
      )}
      <View style={estilos.rejilla}>
        {perfiles.map((p) => (
          <Tarjeta
            key={`${p.centroId}:${p.area}`}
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
    </>
  )
}

const estilos = StyleSheet.create({
  error: { color: color.error },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
})
