import * as SecureStore from 'expo-secure-store'

/**
 * Lo que la app guarda en el dispositivo, cifrado (Keychain en iOS, Keystore en Android): solo el refresh token y el
 * centro elegido. El token de acceso vive en memoria y se renueva al abrir. El centro del superusuario NO se guarda:
 * su entrada caduca al cerrar la app (decisión del 2026-12-27 sobre Plataforma).
 */
const REFRESH = 'nido.refresh'
const CENTRO = 'nido.centro'
const IDIOMA = 'nido.idioma'

export const guardado = {
  refresh: () => SecureStore.getItemAsync(REFRESH),
  guardarRefresh: (t: string) => SecureStore.setItemAsync(REFRESH, t),
  centro: () => SecureStore.getItemAsync(CENTRO),
  guardarCentro: (c: string) => SecureStore.setItemAsync(CENTRO, c),
  idioma: () => SecureStore.getItemAsync(IDIOMA),
  guardarIdioma: (i: string) => SecureStore.setItemAsync(IDIOMA, i),
  async olvidar() {
    await Promise.all([SecureStore.deleteItemAsync(REFRESH), SecureStore.deleteItemAsync(CENTRO)])
  },
}
