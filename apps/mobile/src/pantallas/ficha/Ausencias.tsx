import { useState, type ReactNode } from 'react'
import { Text, TextInput, View } from 'react-native'

import type { Ausencia, MotivoAusencia } from '../../api/familia'
import { useIdioma } from '../../i18n/Idioma'
import { Boton, estilos } from '../Autorizacion'
import { hoyMadrid } from '../fecha'

import { Confirmar, NoSeLeyo, TextoDelResultado, useAccion } from './comun'

const MOTIVOS: MotivoAusencia[] = ['enfermedad', 'cita_medica', 'vacaciones', 'familiar', 'otro']
/** El prefijo de una ausencia cancelada (`esCancelada` de la web). */
const cancelada = (d: string | null) => Boolean(d && d.startsWith('[cancelada] '))

/**
 * Las ausencias del niño (`AusenciasFamiliaSection` de la web). Sin permiso para avisarlas y sin ninguna, la tarjeta
 * de «sin permiso». Con `puede_reportar_ausencias`: avisar una (desde hoy, el motivo por defecto «enfermedad» y el
 * detalle recortado, o nada) y cancelar la que no está cancelada y empieza hoy o después, confirmándolo antes. Un
 * «no» del servidor se dice en los dos casos.
 */
export function Ausencias({
  ninoId,
  ausencias,
  puedeReportar,
  onHecho,
}: {
  ninoId: string
  ausencias: Ausencia[] | null
  puedeReportar: boolean
  onHecho(): Promise<void>
}) {
  const { t } = useIdioma()
  const [avisando, setAvisando] = useState(false)
  const [cancelando, setCancelando] = useState<string | null>(null)
  const cancelar = useAccion(onHecho)
  const hoy = hoyMadrid()

  let cuerpo: ReactNode
  if (ausencias === null) cuerpo = <NoSeLeyo testID="ausencias-no-leidas" />
  else if (!puedeReportar && ausencias.length === 0)
    cuerpo = (
      <View style={estilos.caja} testID="ausencias-sin-permiso">
        <Text style={estilos.etiqueta}>{t('ausencia.sin_permiso.title')}</Text>
        <Text style={estilos.suave}>{t('ausencia.sin_permiso.description')}</Text>
      </View>
    )
  else
    cuerpo = (
      <>
        {puedeReportar &&
          (avisando ? (
            <Avisar ninoId={ninoId} onCerrar={() => setAvisando(false)} onHecho={onHecho} />
          ) : (
            <Boton texto={t('ausencia.reportar')} onPress={() => setAvisando(true)} />
          ))}
        {ausencias.length === 0 ? (
          <Text style={estilos.suave}>{t('ausencia.ninguna')}</Text>
        ) : (
          ausencias.map((a) => {
            const esCancelada = cancelada(a.descripcion)
            return (
              <View key={a.id} style={estilos.caja} testID={`ausencia-${a.id}`}>
                <View style={estilos.cabeza}>
                  <Text style={estilos.etiqueta}>{t(`ausencia.motivo_opciones.${a.motivo}`)}</Text>
                  {esCancelada && <Text style={estilos.suave}>{t('ausencia.cancelada')}</Text>}
                </View>
                <Text style={estilos.texto}>
                  {a.fecha_inicio === a.fecha_fin
                    ? a.fecha_inicio
                    : `${a.fecha_inicio} → ${a.fecha_fin}`}
                </Text>
                {a.descripcion && !esCancelada && (
                  <Text style={estilos.suave}>{a.descripcion}</Text>
                )}
                {!esCancelada &&
                  puedeReportar &&
                  a.fecha_inicio >= hoy &&
                  (cancelando === a.id ? (
                    <Confirmar
                      testID={`ausencia-confirmar-cancelar-${a.id}`}
                      titulo={t('ausencia.confirmar_cancelar_title')}
                      aviso={t('ausencia.confirmar_cancelar_desc')}
                      cancelar={t('ausencia.cancelar')}
                      confirmar={t('ausencia.confirmar_cancelar_si')}
                      procesando={t('ausencia.confirmar_cancelar_si')}
                      enviando={cancelar.enviando}
                      onCancelar={() => setCancelando(null)}
                      onConfirmar={() =>
                        void cancelar
                          .mandar(`familia/ausencias/${encodeURIComponent(a.id)}/cancelar`, {})
                          .then((hecho) => {
                            if (hecho) setCancelando(null)
                          })
                      }
                    />
                  ) : (
                    <Boton
                      texto={t('ausencia.cancelar')}
                      secundario
                      onPress={() => {
                        cancelar.setResultado(null)
                        setCancelando(a.id)
                      }}
                    />
                  ))}
              </View>
            )
          })
        )}
        <TextoDelResultado resultado={cancelar.resultado} />
      </>
    )

  return (
    <View style={estilos.bloque} testID="ausencias">
      <Text style={estilos.seccion}>{t('ausencia.title')}</Text>
      {cuerpo}
    </View>
  )
}

function Avisar({
  ninoId,
  onCerrar,
  onHecho,
}: {
  ninoId: string
  onCerrar(): void
  onHecho(): Promise<void>
}) {
  const { t } = useIdioma()
  const { enviando, resultado, mandar } = useAccion(onHecho)
  const hoy = hoyMadrid()
  const [desde, setDesde] = useState(hoy)
  const [hasta, setHasta] = useState(hoy)
  const [motivo, setMotivo] = useState<MotivoAusencia>('enfermedad')
  const [descripcion, setDescripcion] = useState('')

  async function guardar() {
    const d = descripcion.trim()
    const hecho = await mandar(`familia/nino/${encodeURIComponent(ninoId)}/ausencias`, {
      fecha_inicio: desde,
      fecha_fin: hasta,
      motivo,
      descripcion: d === '' ? null : d,
    })
    if (hecho) onCerrar()
  }

  return (
    <View style={estilos.caja} testID="avisar-ausencia">
      <Text style={estilos.etiqueta}>{t('ausencia.reportar_dialog_title')}</Text>
      <Text style={estilos.suave}>{t('ausencia.reportar_dialog_desc')}</Text>
      <Text style={estilos.etiqueta}>{t('ausencia.fields.fecha_inicio')}</Text>
      <TextInput
        value={desde}
        onChangeText={setDesde}
        placeholder="AAAA-MM-DD"
        accessibilityLabel={t('ausencia.fields.fecha_inicio')}
        maxLength={10}
        editable={!enviando}
        style={estilos.entrada}
      />
      <Text style={estilos.etiqueta}>{t('ausencia.fields.fecha_fin')}</Text>
      <TextInput
        value={hasta}
        onChangeText={setHasta}
        placeholder="AAAA-MM-DD"
        accessibilityLabel={t('ausencia.fields.fecha_fin')}
        maxLength={10}
        editable={!enviando}
        style={estilos.entrada}
      />
      <Text style={estilos.etiqueta}>{t('ausencia.fields.motivo')}</Text>
      <View style={estilos.botones}>
        {MOTIVOS.map((m) => (
          <Boton
            key={m}
            texto={t(`ausencia.motivo_opciones.${m}`)}
            secundario={m !== motivo}
            disabled={enviando}
            onPress={() => setMotivo(m)}
          />
        ))}
      </View>
      <Text style={estilos.etiqueta}>{t('ausencia.fields.descripcion')}</Text>
      <TextInput
        value={descripcion}
        onChangeText={setDescripcion}
        accessibilityLabel={t('ausencia.fields.descripcion')}
        maxLength={500}
        multiline
        editable={!enviando}
        style={estilos.entrada}
      />
      <View style={estilos.botones}>
        <Boton texto={t('ausencia.cancelar')} secundario disabled={enviando} onPress={onCerrar} />
        <Boton
          texto={t(enviando ? 'ausencia.guardando' : 'ausencia.guardar')}
          disabled={enviando}
          onPress={() => void guardar()}
        />
      </View>
      <TextoDelResultado resultado={resultado} />
    </View>
  )
}
