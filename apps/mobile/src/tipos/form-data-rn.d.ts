/**
 * El `FormData` de React Native acepta un fichero del móvil como `{ uri, name, type }` (lo lee él de disco al
 * mandarlo: `react-native/Libraries/Network/FormData`), pero el tipo que ve TypeScript es el del DOM (`lib: DOM` de
 * `expo/tsconfig.base`), que solo admite `string | Blob`. Esto añade esa forma, sin casts en cada subida.
 */
interface ArchivoDelMovil {
  uri: string
  name: string
  type: string
}

interface FormData {
  append(name: string, value: ArchivoDelMovil): void
}
