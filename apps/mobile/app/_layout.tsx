import { Stack } from 'expo-router'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { iniciarSentry } from '../src/sentry'
import { IdiomaProvider } from '../src/i18n/Idioma'
import { SesionProvider } from '../src/sesion/Sesion'

iniciarSentry()

export default function Raiz() {
  return (
    <SafeAreaProvider>
      <IdiomaProvider>
        <SesionProvider>
          <Stack screenOptions={{ headerShown: false }} />
        </SesionProvider>
      </IdiomaProvider>
    </SafeAreaProvider>
  )
}
