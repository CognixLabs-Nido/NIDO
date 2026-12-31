import { useState } from 'react'
import { Text, View } from 'react-native'

import type { EstadoImagen } from '../../api/familia'
import { useIdioma } from '../../i18n/Idioma'
import { Boton, estilos } from '../Autorizacion'

import { Confirmar, TextoDelResultado, useAccion } from './comun'

/** El estado que ve el tutor (`estadoImagenClave` de la web, `ImagenAutorizacionTutor.tsx`). */
export function claveDelEstado(e: EstadoImagen) {
  if (e.visible) return 'concedida'
  if (e.miNo) return 'denegada_por_mi'
  if (e.hayOposicion) return e.miVigente ? 'oposicion' : 'oposicion_sin_respuesta'
  return e.hayVigente || e.miVigente ? 'pendiente_otro' : 'no_autorizada'
}

type Accion = 'autorizar' | 'denegar' | 'retirar-no' | 'revocar'
/** El espacio de textos de la web de cada acción. */
const TEXTOS: Record<Accion, string> = {
  autorizar: 'family.nino.imagen.autorizar',
  denegar: 'family.nino.imagen.denegar',
  'retirar-no': 'family.nino.imagen.retirar_no',
  revocar: 'family.nino.imagen.revocar',
}

/**
 * La autorización de imagen (solo el tutor legal): cada tutor responde por sí (decisión del 2026-11-17). Autorizar si
 * no ha dicho que sí; decir que no si no lo ha dicho; retirar su «no» si lo tiene; revocar si hay algún «sí». Cada
 * una se confirma antes, con el aviso de la web.
 */
export function Imagen({
  ninoId,
  nombreCompleto,
  estado,
  onHecho,
}: {
  ninoId: string
  nombreCompleto: string
  estado: EstadoImagen
  onHecho(): Promise<void>
}) {
  const { t } = useIdioma()
  const { enviando, resultado, mandar } = useAccion(onHecho)
  const [abierta, setAbierta] = useState<Accion | null>(null)
  const clave = claveDelEstado(estado)

  const disponibles: Accion[] = [
    ...(!estado.miVigente ? (['autorizar'] as const) : []),
    ...(!estado.miNo ? (['denegar'] as const) : []),
    ...(estado.miNo ? (['retirar-no'] as const) : []),
    ...(estado.hayVigente || estado.miVigente ? (['revocar'] as const) : []),
  ]

  async function hacer(accion: Accion) {
    const base = TEXTOS[accion]
    const hecho = await mandar<{ visible?: boolean | null }>(
      `familia/nino/${encodeURIComponent(ninoId)}/imagen/${accion}`,
      {},
      (data) =>
        accion === 'autorizar'
          ? t(
              data.visible === null || data.visible === undefined
                ? `${base}.exito_sin_estado`
                : data.visible
                  ? `${base}.exito`
                  : `${base}.exito_pendiente`
            )
          : t(`${base}.exito`)
    )
    if (hecho) setAbierta(null)
  }

  return (
    <View style={estilos.bloque} testID="imagen-autorizacion">
      <Text style={estilos.texto} testID={`imagen-estado-${clave}`}>
        {t(`family.nino.imagen.estado.${clave}`)}
      </Text>
      {abierta ? (
        <Confirmar
          testID={`imagen-confirmar-${abierta}`}
          titulo={t(`${TEXTOS[abierta]}.titulo`)}
          aviso={t(`${TEXTOS[abierta]}.aviso`, { nombre: nombreCompleto })}
          cancelar={t(`${TEXTOS[abierta]}.cancelar`)}
          confirmar={t(`${TEXTOS[abierta]}.confirmar`)}
          procesando={t(`${TEXTOS[abierta]}.procesando`)}
          enviando={enviando}
          onCancelar={() => setAbierta(null)}
          onConfirmar={() => void hacer(abierta)}
        />
      ) : (
        <View style={estilos.botones}>
          {disponibles.map((a) => (
            <Boton
              key={a}
              texto={t(`${TEXTOS[a]}.boton`)}
              secundario
              onPress={() => setAbierta(a)}
            />
          ))}
        </View>
      )}
      <TextoDelResultado resultado={resultado} />
    </View>
  )
}
