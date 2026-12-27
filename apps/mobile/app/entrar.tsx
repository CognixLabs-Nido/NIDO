import * as WebBrowser from 'expo-web-browser'
import { Redirect } from 'expo-router'
import { useState } from 'react'
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { color } from '../src/componentes/estilo'
import { useIdioma } from '../src/i18n/Idioma'
import { useSesion } from '../src/sesion/Sesion'

/**
 * Entrar con email y contraseña: por la API de la web (`/api/app/v1/entrar`), con el mismo freno que el login de la
 * web. «¿Olvidaste la contraseña?» abre la web en el navegador (decisión del 2026-12-27).
 */
export default function Entrar() {
  const { estado, entrar, base } = useSesion()
  const { t, idioma } = useIdioma()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(
    estado.tipo === 'fuera' ? (estado.error ?? null) : null
  )
  const [enviando, setEnviando] = useState(false)

  if (estado.tipo === 'dentro' || estado.tipo === 'acuses') return <Redirect href="/" />

  async function enviar() {
    setEnviando(true)
    setError(null)
    try {
      setError(await entrar(email.trim(), password))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={estilos.pantalla}
    >
      <View style={estilos.caja}>
        <Text style={estilos.titulo}>{t('auth.login.title')}</Text>
        <Text style={estilos.etiqueta}>{t('auth.login.email')}</Text>
        <TextInput
          accessibilityLabel={t('auth.login.email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          style={estilos.campo}
        />
        <Text style={estilos.etiqueta}>{t('auth.login.password')}</Text>
        <TextInput
          accessibilityLabel={t('auth.login.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
          style={estilos.campo}
        />
        {error && (
          <Text accessibilityRole="alert" style={estilos.error}>
            {t(error)}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          disabled={enviando || !email || !password}
          onPress={() => void enviar()}
          style={[estilos.boton, (enviando || !email || !password) && estilos.apagado]}
        >
          <Text style={estilos.textoBoton}>{t('auth.login.submit')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          onPress={() =>
            base && void WebBrowser.openBrowserAsync(`${base}/${idioma}/forgot-password`)
          }
        >
          <Text style={estilos.enlace}>{t('auth.login.forgot')}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  )
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, justifyContent: 'center', backgroundColor: color.fondo },
  caja: { padding: 24, gap: 8 },
  titulo: { fontSize: 26, fontWeight: '700', color: color.texto, marginBottom: 16 },
  etiqueta: { fontSize: 14, color: color.suave },
  campo: {
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    backgroundColor: color.tarjeta,
    color: color.texto,
  },
  error: { color: color.error, marginTop: 8 },
  boton: {
    marginTop: 16,
    backgroundColor: color.primario,
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
  },
  apagado: { opacity: 0.5 },
  textoBoton: { color: color.sobrePrimario, fontSize: 16, fontWeight: '600' },
  enlace: { marginTop: 16, color: color.primario, textAlign: 'center' },
})
