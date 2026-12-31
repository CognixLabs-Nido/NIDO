import { useState } from 'react'
import { Text, View } from 'react-native'

import { useIdioma } from '../../i18n/Idioma'
import { useSesion } from '../../sesion/Sesion'
import { Boton, estilos } from '../Autorizacion'

/** Una fila «etiqueta: valor» de la ficha (el `Row` de la página de la web). */
export function Fila({ k, v }: { k: string; v: string }) {
  return (
    <View style={estilos.bloque}>
      <Text style={estilos.etiqueta}>{k}</Text>
      <Text style={estilos.texto}>{v}</Text>
    </View>
  )
}

/** Una sección que no se pudo leer: lo dice, y el resto de la ficha sigue (`NoSePudoLeer alcance="seccion"`). */
export function NoSeLeyo({ testID }: { testID?: string }) {
  const { t } = useIdioma()
  return (
    <Text style={estilos.error} accessibilityRole="alert" testID={testID}>
      {t('common.lectura.seccion')}
    </Text>
  )
}

/**
 * La confirmación de una acción (los diálogos de la web), en su sitio: título, aviso y los dos botones. `textos` es
 * el espacio de la web (`family.nino.imagen.autorizar`…) con `titulo`, `cancelar`, `confirmar` y `procesando`, salvo
 * que se den otras claves.
 */
export function Confirmar({
  titulo,
  aviso,
  cancelar,
  confirmar,
  procesando,
  enviando,
  onCancelar,
  onConfirmar,
  testID,
}: {
  titulo: string
  aviso: string
  cancelar: string
  confirmar: string
  procesando: string
  enviando: boolean
  onCancelar(): void
  onConfirmar(): void
  testID?: string
}) {
  return (
    <View style={estilos.caja} testID={testID}>
      <Text style={estilos.etiqueta}>{titulo}</Text>
      <Text style={estilos.texto}>{aviso}</Text>
      <View style={estilos.botones}>
        <Boton texto={cancelar} secundario disabled={enviando} onPress={onCancelar} />
        <Boton
          texto={enviando ? procesando : confirmar}
          disabled={enviando}
          onPress={onConfirmar}
        />
      </View>
    </View>
  )
}

export type Resultado = { tipo: 'bien' | 'error'; texto: string } | null

export function TextoDelResultado({ resultado }: { resultado: Resultado }) {
  if (!resultado) return null
  return (
    <Text
      style={resultado.tipo === 'bien' ? estilos.bien : estilos.error}
      accessibilityRole="alert"
    >
      {resultado.texto}
    </Text>
  )
}

/**
 * Mandar una escritura de la ficha y, si sale bien, volver a leerla (el `router.refresh()` de la web). El «no» es la
 * clave del servidor, traducida; nunca se da por hecho lo que no contestó que sí.
 */
export function useAccion(onHecho: () => Promise<void>) {
  const { t } = useIdioma()
  const { pedirConSesion } = useSesion()
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<Resultado>(null)

  async function mandar<T>(
    ruta: string,
    cuerpo: unknown,
    /** Lo que se dice al salir bien; sin él, nada (la lista recargada ya lo enseña). */
    bien?: (data: T) => string
  ): Promise<boolean> {
    setEnviando(true)
    setResultado(null)
    try {
      const r = await pedirConSesion<T>(ruta, { metodo: 'POST', cuerpo })
      if (!r.ok) {
        setResultado({ tipo: 'error', texto: t(r.error) })
        return false
      }
      setResultado(bien ? { tipo: 'bien', texto: bien(r.data) } : null)
      await onHecho()
      return true
    } finally {
      setEnviando(false)
    }
  }

  return { enviando, resultado, setResultado, mandar }
}
