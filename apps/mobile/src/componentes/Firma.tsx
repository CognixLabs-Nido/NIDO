import { useEffect, useRef, useState } from 'react'
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type HostInstance,
} from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { captureRef } from 'react-native-view-shot'

import { useIdioma } from '../i18n/Idioma'

import { color } from './estilo'

interface Props {
  /** El trazo como data URL PNG (el mismo formato que `FirmaPad` en la web), o `null` si no hay trazo. */
  onChange(firma: string | null): void
  /** Mientras el dedo está en el lienzo: la pantalla para el desplazamiento, o la firma se haría con scroll. */
  onDibujando?(dibujando: boolean): void
  disabled?: boolean
}

type Estado = 'vacia' | 'con_trazo' | 'no_capturada'

/**
 * La firma con el dedo (spec app-movil-familia.md, comportamiento 4): los trazos se dibujan en react-native-svg y,
 * al levantar el dedo, react-native-view-shot captura el lienzo como PNG en data URL. Si la captura falla, el
 * dibujo se ve pero no hay firma que mandar: lo dice con su texto, no con «dibuja tu firma», que sería falso.
 */
export function Firma({ onChange, onDibujando, disabled = false }: Props) {
  const { t } = useIdioma()
  const lienzo = useRef<HostInstance>(null)
  const [trazos, setTrazos] = useState<string[]>([])
  const [actual, setActual] = useState<string | null>(null)
  const [estado, setEstado] = useState<Estado>('vacia')
  // El trazo en curso vive también en una ref: entre dos eventos del dedo puede no haber render.
  const enCurso = useRef<string | null>(null)
  // Los avisos al padre, al día para la captura (que termina después del render en el que empezó).
  const avisos = useRef({ onChange, onDibujando })
  useEffect(() => {
    avisos.current = { onChange, onDibujando }
  })

  const punto = (e: GestureResponderEvent) =>
    `${e.nativeEvent.locationX.toFixed(1)} ${e.nativeEvent.locationY.toFixed(1)}`

  // El dedo, por las props del responder de la vista: el lienzo se queda el gesto y no lo suelta (si lo soltara, el
  // desplazamiento de la pantalla se lo llevaría a medias).
  const dedo = {
    onStartShouldSetResponder: () => !disabled,
    onMoveShouldSetResponder: () => !disabled,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      if (disabled) return
      onDibujando?.(true)
      enCurso.current = `M ${punto(e)}`
      setActual(enCurso.current)
    },
    onResponderMove: (e: GestureResponderEvent) => {
      if (enCurso.current === null) return
      enCurso.current = `${enCurso.current} L ${punto(e)}`
      setActual(enCurso.current)
    },
    onResponderRelease: () => terminar(),
    onResponderTerminate: () => terminar(),
  }

  function terminar() {
    const d = enCurso.current
    enCurso.current = null
    setActual(null)
    if (d === null) return
    onDibujando?.(false)
    setTrazos((ts) => [...ts, d])
  }

  // La captura, cuando el trazo nuevo ya está pintado (después del commit y de un fotograma). Cada cambio de trazos
  // es una vuelta: la captura de una vuelta vieja (un «Borrar» por medio) no escribe.
  const vuelta = useRef(0)
  useEffect(() => {
    const esta = ++vuelta.current
    if (trazos.length === 0) return
    const fotograma = requestAnimationFrame(() => {
      captureRef(lienzo, { format: 'png', result: 'data-uri' })
        .then((png) => {
          if (esta !== vuelta.current) return
          if (typeof png !== 'string' || !png.startsWith('data:image/png;'))
            throw new Error('formato')
          setEstado('con_trazo')
          avisos.current.onChange(png)
        })
        .catch(() => {
          if (esta !== vuelta.current) return
          setEstado('no_capturada')
          avisos.current.onChange(null)
        })
    })
    return () => cancelAnimationFrame(fotograma)
  }, [trazos])

  function borrar() {
    enCurso.current = null
    setActual(null)
    setTrazos([])
    setEstado('vacia')
    onChange(null)
  }

  return (
    <View style={estilos.caja}>
      <View
        ref={lienzo}
        collapsable={false}
        style={estilos.lienzo}
        accessibilityLabel={t('autorizaciones.firma.aria_pad')}
        testID="firma-lienzo"
        {...dedo}
      >
        <Svg width="100%" height="100%" testID="firma-svg">
          {[...trazos, ...(actual ? [actual] : [])].map((d, i) => (
            <Path
              key={i}
              testID="firma-trazo"
              d={d}
              stroke={color.texto}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ))}
        </Svg>
      </View>
      <View style={estilos.pie}>
        <Text style={estado === 'no_capturada' ? estilos.error : estilos.ayuda}>
          {estado === 'no_capturada'
            ? t('app.firma.no_capturada')
            : t('autorizaciones.firma.pad_ayuda')}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={borrar}
          disabled={disabled || (trazos.length === 0 && actual === null)}
          style={estilos.borrar}
        >
          <Text style={estilos.borrarTexto}>{t('autorizaciones.firma.borrar')}</Text>
        </Pressable>
      </View>
    </View>
  )
}

const estilos = StyleSheet.create({
  caja: { gap: 6 },
  lienzo: {
    height: 180,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 8,
    backgroundColor: color.tarjeta,
  },
  pie: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  ayuda: { flex: 1, fontSize: 12, color: color.suave },
  error: { flex: 1, fontSize: 12, color: color.error },
  borrar: { paddingVertical: 6, paddingHorizontal: 10 },
  borrarTexto: { fontSize: 14, color: color.primario, fontWeight: '600' },
})
