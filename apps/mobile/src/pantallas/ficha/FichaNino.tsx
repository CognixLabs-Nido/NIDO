import * as WebBrowser from 'expo-web-browser'
import { useState } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'

import type { DatosPedagogicos, FichaDelNino } from '../../api/familia'
import { Aviso } from '../../componentes/Aviso'
import { useIdioma } from '../../i18n/Idioma'
import { useSesion } from '../../sesion/Sesion'
import { estilos } from '../Autorizacion'
import { SinDatos } from '../SinDatos'
import { useLectura } from '../useLectura'

import { Agenda } from './Agenda'
import { Ausencias } from './Ausencias'
import { Fila } from './comun'
import { FichaMedica } from './FichaMedica'
import { Foto } from './Foto'
import { Imagen } from './Imagen'

type DeLaFicha = Extract<FichaDelNino, { estado: 'ficha' }>

/**
 * La ficha de un hijo (tramo 2 del PR 2), como `/family/nino/[id]` y en su orden: la foto, los datos básicos (lo de
 * gestión, al tutor legal), la autorización de imagen, el recorrido, los pedagógicos, la agenda del día con el menú,
 * las ausencias y los datos médicos con quién los ha leído. Cada sección que no se pudo leer lo dice y las demás
 * siguen; tirar hacia abajo la vuelve a leer, y cada escritura también al salir bien.
 *
 * Con el alta de ESTE hijo en curso, la web abre el asistente: aquí, el mismo aviso y el enlace a la web (el alta en
 * la app es del tramo 4). Lo que la ficha de la web tiene y esta no (los documentos del centro, los gastos de
 * gestión y «escribir a la profe», del tramo 3; la tarjeta sanitaria, la copia y la refirma de la ficha firmada y
 * «editar datos», del tramo 4) no se lee en la ruta.
 */
export function FichaNino({ id }: { id: string }) {
  const { t, idioma } = useIdioma()
  const { base } = useSesion()
  const [fecha, setFecha] = useState<string | null>(null)
  const ruta = `familia/nino/${encodeURIComponent(id)}${fecha ? `?fecha=${fecha}` : ''}`
  const lectura = useLectura<FichaDelNino>(ruta)
  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const d = lectura.datos

  if (d.estado === 'en_alta')
    return (
      <Aviso
        texto={`${t('family.alta_en_curso.titulo', { nombre: d.nino.nombre })}\n${t('family.alta_en_curso.descripcion')}`}
        boton={t('app.abrir_en_la_web')}
        onPress={() => {
          if (base)
            void WebBrowser.openBrowserAsync(
              `${base}/${idioma}/alta/${encodeURIComponent(d.nino.id)}`
            )
        }}
      />
    )

  const recargar = () => lectura.recargar()
  const nombreCompleto = `${d.nino.nombre} ${d.nino.apellidos ?? ''}`.trim()
  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={lectura.recargando} onRefresh={() => void recargar()} />
      }
    >
      {/* Con datos ya leídos, la nueva lectura (otro día, o recargar) que falla se dice arriba. */}
      {lectura.error && (
        <Text style={estilos.error} accessibilityRole="alert" testID="ficha-error-recarga">
          {t(lectura.error)}
        </Text>
      )}

      <Text style={estilos.titulo}>{nombreCompleto}</Text>
      <Foto
        ninoId={d.nino.id}
        nombre={nombreCompleto}
        foto={d.foto}
        bloqueado={!d.nino.puede_aparecer_en_fotos}
        onHecho={recargar}
      />

      <Basicos d={d} />

      {d.estadoImagen && (
        <View style={estilos.bloque}>
          <Text style={estilos.seccion}>{t('family.nino.imagen.titulo')}</Text>
          <Imagen
            ninoId={d.nino.id}
            nombreCompleto={nombreCompleto}
            estado={d.estadoImagen}
            onHecho={recargar}
          />
        </View>
      )}

      {d.recorrido && <Recorrido recorrido={d.recorrido} />}

      {d.permisos.puede_ver_datos_pedagogicos && (!d.pedagogicos.leidos || d.pedagogicos.datos) && (
        <View style={estilos.bloque} testID="pedagogicos">
          <Text style={estilos.seccion}>{t('family.nino.pedagogico')}</Text>
          {d.pedagogicos.leidos && d.pedagogicos.datos ? (
            <Pedagogicos datos={d.pedagogicos.datos} />
          ) : (
            <Text style={estilos.error} accessibilityRole="alert" testID="pedagogicos-no-leidos">
              {t('pedagogico.no_leidos_lectura')}
            </Text>
          )}
        </View>
      )}

      <Agenda
        fecha={d.fecha}
        puedeVer={Boolean(d.permisos.puede_ver_agenda)}
        agenda={d.agenda}
        menu={d.menu}
        onFecha={setFecha}
      />

      <Ausencias
        ninoId={d.nino.id}
        ausencias={d.ausencias}
        puedeReportar={Boolean(d.permisos.puede_reportar_ausencias)}
        onHecho={recargar}
      />

      {(d.permisos.puede_ver_info_medica || d.esTutorLegal) && (
        <FichaMedica datos={d} onHecho={recargar} />
      )}
    </ScrollView>
  )
}

/** Los datos básicos: la identidad, a todos; lo de gestión (fase 5), al tutor legal. */
function Basicos({ d }: { d: DeLaFicha }) {
  const { t } = useIdioma()
  const c = d.camposAlta
  const comoNosConocio = c?.como_nos_conocio
    ? c.como_nos_conocio === 'otro'
      ? `${t('alta.menor.como_nos_conocio_opciones.otro')}: ${c.como_nos_conocio_otro ?? ''}`
      : t(`alta.menor.como_nos_conocio_opciones.${c.como_nos_conocio}`)
    : '—'
  return (
    <View style={estilos.bloque} testID="basicos">
      <Text style={estilos.seccion}>{t('family.nino.basicos')}</Text>
      <View style={estilos.caja}>
        <Fila k={t('family.nino.fecha_nacimiento')} v={d.nino.fecha_nacimiento ?? '—'} />
        <Fila k={t('family.nino.idioma_principal')} v={d.nino.idioma_principal} />
        <Fila k={t('family.nino.nacionalidad')} v={d.nino.nacionalidad ?? '—'} />
        {!c ? (
          <Text style={estilos.suave} testID="campos-alta-no-leidos">
            {t('family.nino.campos_alta_sin_lectura')}
          </Text>
        ) : (
          <>
            <Fila k={t('family.nino.lugar_nacimiento')} v={c.lugar_nacimiento ?? '—'} />
            {d.esTutorLegal && (
              <>
                <Fila k={t('family.nino.dni')} v={c.dni ?? '—'} />
                <Fila
                  k={t('family.nino.hermanos')}
                  v={
                    c.hermanos_total != null && c.hermanos_lugar != null
                      ? t('family.nino.hermanos_valor', {
                          lugar: c.hermanos_lugar,
                          total: c.hermanos_total,
                        })
                      : '—'
                  }
                />
                <Fila k={t('family.nino.provincia')} v={c.direccion_provincia ?? '—'} />
                <Fila
                  k={t('family.nino.observaciones_familia')}
                  v={c.observaciones_familia ?? '—'}
                />
                <Fila k={t('family.nino.como_nos_conocio')} v={comoNosConocio} />
              </>
            )}
          </>
        )}
      </View>
    </View>
  )
}

function Recorrido({ recorrido }: { recorrido: NonNullable<DeLaFicha['recorrido']> }) {
  const { t } = useIdioma()
  return (
    <View style={estilos.bloque} testID="recorrido">
      <Text style={estilos.seccion}>{t('family.nino.recorrido.titulo')}</Text>
      {recorrido.length === 0 ? (
        <Text style={estilos.suave}>{t('family.nino.recorrido.vacio')}</Text>
      ) : (
        recorrido.map((curso) => (
          <View key={curso.curso_id} style={estilos.caja}>
            <Text style={estilos.etiqueta}>{curso.curso_nombre}</Text>
            {curso.tramos.map((tramo) => (
              <View key={tramo.id} style={estilos.cabeza}>
                <Text style={[estilos.texto, estilos.flex]}>
                  {tramo.aula_nombre} · {tramo.fecha_alta} →{' '}
                  {tramo.fecha_baja ?? t('family.nino.recorrido.hoy')}
                </Text>
                <Text style={estilos.suave}>{t(`family.nino.recorrido.${tramo.etiqueta}`)}</Text>
              </View>
            ))}
          </View>
        ))
      )}
    </View>
  )
}

/** Los pedagógicos en lectura (`DatosPedagogicosReadOnly`): sin contestar se dice así, nunca un valor. */
function Pedagogicos({ datos: p }: { datos: DatosPedagogicos }) {
  const { t } = useIdioma()
  const f = (k: string) => t(`pedagogico.fields.${k}`)
  const opcion = (grupo: string, v: string | null) =>
    v === null ? t('pedagogico.sin_contestar') : t(`pedagogico.${grupo}.${v}`)
  return (
    <View style={estilos.caja}>
      <Fila k={f('lactancia_estado')} v={opcion('lactancia_opciones', p.lactancia_estado)} />
      {p.lactancia_observaciones && (
        <Fila k={f('lactancia_observaciones')} v={p.lactancia_observaciones} />
      )}
      <Fila
        k={f('control_esfinteres')}
        v={opcion('control_esfinteres_opciones', p.control_esfinteres)}
      />
      {p.control_esfinteres_observaciones && (
        <Fila k={f('control_esfinteres_observaciones')} v={p.control_esfinteres_observaciones} />
      )}
      <Fila k={f('siesta_horario_habitual')} v={p.siesta_horario_habitual ?? '—'} />
      <Fila
        k={f('siesta_numero_diario')}
        v={p.siesta_numero_diario === null ? '—' : String(p.siesta_numero_diario)}
      />
      {p.siesta_observaciones && <Fila k={f('siesta_observaciones')} v={p.siesta_observaciones} />}
      <Fila k={f('tipo_alimentacion')} v={opcion('alimentacion_opciones', p.tipo_alimentacion)} />
      {p.alimentacion_observaciones && (
        <Fila k={f('alimentacion_observaciones')} v={p.alimentacion_observaciones} />
      )}
      <Fila k={f('idiomas_casa')} v={p.idiomas_casa.join(', ').toUpperCase() || '—'} />
      <Fila
        k={f('tiene_hermanos_en_centro')}
        v={p.tiene_hermanos_en_centro ? t('pedagogico.si') : t('pedagogico.no')}
      />
    </View>
  )
}
