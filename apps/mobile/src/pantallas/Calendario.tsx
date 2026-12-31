import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { CalendarioMes, EventoDelCalendario, TipoDia } from '../api/familia'
import { Cargando } from '../componentes/Aviso'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'

import { Boton } from './Autorizacion'
import { hoyMadrid, nombreDelMes, otroDia, semanaCorta } from './fecha'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/**
 * Los colores de cada tipo de día, los de la web (`COLORES_TIPO`: el fondo y el borde de la celda), convertidos a hex
 * desde los tokens de `globals.css` el 2026-12-31.
 */
const COLOR_DIA: Record<TipoDia, { fondo: string; borde: string }> = {
  lectivo: { fondo: '#FCFAF8', borde: '#E6E0DB' }, // neutral-50 / neutral-200
  festivo: { fondo: '#FFE5E5', borde: '#FFA3A3' }, // coral-100 / coral-300
  vacaciones: { fondo: '#E9F6FC', borde: '#BDE5F5' }, // info-100 / info-300
  escuela_verano: { fondo: '#FBE8DA', borde: '#F2B488' }, // accent-warm-100 / 300
  escuela_navidad: { fondo: '#DFEEFB', borde: '#8FC2EF' }, // primary-100 / 300
  jornada_reducida: { fondo: '#FEF6F1', borde: '#F7D1B6' }, // accent-warm-50 / 200
  cerrado: { fondo: '#F6F3EE', borde: '#E6E0DB' }, // muted / border
}
/** El orden de la leyenda de la web (`TIPOS_ORDEN`). */
const TIPOS: TipoDia[] = [
  'lectivo',
  'festivo',
  'vacaciones',
  'escuela_verano',
  'escuela_navidad',
  'jornada_reducida',
  'cerrado',
]

/** Los eventos de cada día: uno con fin sale en cada día de su rango (`indexarEventosPorDia` de la web, hasta 60). */
function porDia(eventos: EventoDelCalendario[]): Map<string, EventoDelCalendario[]> {
  const mapa = new Map<string, EventoDelCalendario[]>()
  for (const ev of eventos) {
    let dia = ev.fecha
    for (let i = 0; i < 60 && dia <= (ev.fecha_fin ?? ev.fecha); i++) {
      mapa.set(dia, [...(mapa.get(dia) ?? []), ev])
      dia = otroDia(dia, 1)
    }
  }
  return mapa
}

/**
 * El calendario del centro para la familia (tramo 2 del PR 2), el de `/family/calendario`: cada mes con sus días del
 * centro y los eventos de su familia (el cierre lo pone el servidor), mes a mes. Tocar un día enseña sus eventos, y
 * tocar uno lo abre, donde se confirma la asistencia. Cada mes se lee aparte: no se pinta un mes con los datos de otro.
 */
export function Calendario() {
  const { t, idioma } = useIdioma()
  const router = useRouter()
  const hoy = hoyMadrid()
  const [mes, setMes] = useState({ anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) })
  const [diaSel, setDiaSel] = useState<string | null>(null)
  const ruta = `familia/calendario?anio=${mes.anio}&mes=${mes.mes}`
  const lectura = useLectura<CalendarioMes>(ruta)
  const datos = lectura.datosDe === ruta ? lectura.datos : null
  const eventosPorDia = useMemo(() => porDia(datos?.eventos ?? []), [datos])

  const mover = (n: number) => {
    const m0 = mes.mes - 1 + n
    setMes({ anio: mes.anio + Math.floor(m0 / 12), mes: (((m0 % 12) + 12) % 12) + 1 })
    setDiaSel(null)
  }

  const cabecera = (
    <View style={estilos.selector}>
      <Boton texto={t('calendario.selector.anterior')} secundario onPress={() => mover(-1)} />
      <Text style={estilos.mes} accessibilityRole="header">
        {nombreDelMes(mes.anio, mes.mes, idioma)}
      </Text>
      <Boton texto={t('calendario.selector.siguiente')} secundario onPress={() => mover(1)} />
    </View>
  )

  let cuerpo
  if (!datos) {
    // El error es de este mes si salió de esta ruta; si no, se está leyendo.
    cuerpo = lectura.errorDe === ruta ? <SinDatos lectura={lectura} /> : <Cargando />
  } else {
    const primero = datos.dias[0]!.fecha
    const hueco = (new Date(`${primero}T12:00:00Z`).getUTCDay() + 6) % 7
    const delDia = diaSel ? (eventosPorDia.get(diaSel) ?? []) : []
    cuerpo = (
      <>
        {lectura.errorDe === ruta && (
          <Text style={estilos.error} accessibilityRole="alert">
            {t(lectura.error ?? 'common.lectura_fallida')}
          </Text>
        )}
        <View style={estilos.rejilla} accessibilityLabel={t('eventos.calendario.aria')}>
          {semanaCorta(idioma).map((d, i) => (
            <Text key={`s${i}`} style={estilos.diaSemana}>
              {d}
            </Text>
          ))}
          {Array.from({ length: hueco }, (_, i) => (
            <View key={`h${i}`} style={estilos.celda} />
          ))}
          {datos.dias.map((d) => {
            const evs = eventosPorDia.get(d.fecha) ?? []
            const activo = d.fecha === diaSel
            return (
              <Pressable
                key={d.fecha}
                testID={`dia-${d.fecha}`}
                accessibilityRole="button"
                accessibilityLabel={`${Number(d.fecha.slice(8))} · ${t(`calendario.tipos.${d.tipo}`)}`}
                accessibilityState={{ selected: activo }}
                onPress={() => setDiaSel(d.fecha)}
                style={[
                  estilos.celda,
                  estilos.dia,
                  {
                    backgroundColor: COLOR_DIA[d.tipo].fondo,
                    borderColor: COLOR_DIA[d.tipo].borde,
                  },
                  activo && estilos.diaActivo,
                ]}
              >
                <Text style={[estilos.numero, d.fecha === hoy && estilos.hoy]}>
                  {Number(d.fecha.slice(8))}
                </Text>
                {evs.length > 0 && (
                  <Text style={estilos.cuantos} testID={`eventos-${d.fecha}`}>
                    {evs.length}
                  </Text>
                )}
              </Pressable>
            )
          })}
        </View>
        {diaSel && (
          <View style={estilos.delDia} testID="eventos-del-dia">
            <Text style={estilos.suave}>{diaSel}</Text>
            {delDia.length === 0 ? (
              <Text style={estilos.suave}>{t('eventos.calendario.sin_eventos_dia')}</Text>
            ) : (
              delDia.map((ev) => (
                <Pressable
                  key={ev.id}
                  testID={`evento-${ev.id}`}
                  accessibilityRole="button"
                  onPress={() => router.push(`/evento/${ev.id}`)}
                  style={estilos.evento}
                >
                  <Text
                    style={[estilos.eventoTitulo, ev.estado === 'cancelado' && estilos.cancelado]}
                    numberOfLines={1}
                  >
                    {ev.titulo}
                  </Text>
                  <Text style={estilos.suave}>{t(`eventos.tipos.${ev.tipo}`)}</Text>
                </Pressable>
              ))
            )}
          </View>
        )}
        <View style={estilos.leyenda} accessibilityLabel={t('calendario.leyenda.title')}>
          <Text style={estilos.etiqueta}>{t('calendario.leyenda.title')}</Text>
          <Text style={estilos.suave}>{t('calendario.leyenda.intro')}</Text>
          <View style={estilos.chips}>
            {TIPOS.map((tipo) => (
              <Text
                key={tipo}
                style={[
                  estilos.chip,
                  { backgroundColor: COLOR_DIA[tipo].fondo, borderColor: COLOR_DIA[tipo].borde },
                ]}
              >
                {t(`calendario.tipos.${tipo}`)}
              </Text>
            ))}
          </View>
        </View>
      </>
    )
  }

  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      refreshControl={
        <RefreshControl refreshing={lectura.recargando} onRefresh={() => void lectura.recargar()} />
      }
    >
      <Text style={estilos.titulo}>{t('calendario.title')}</Text>
      <Text style={estilos.suave}>{t('calendario.vista_solo_lectura')}</Text>
      {cabecera}
      {cuerpo}
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 12 },
  titulo: { fontSize: 20, fontWeight: '700', color: color.texto },
  suave: { fontSize: 13, color: color.suave },
  etiqueta: { fontSize: 13, fontWeight: '600', color: color.texto },
  error: { fontSize: 14, color: color.error, fontWeight: '600' },
  selector: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  mes: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: color.texto },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap' },
  diaSemana: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontSize: 12,
    color: color.suave,
    paddingVertical: 4,
  },
  celda: { width: `${100 / 7}%`, aspectRatio: 1, padding: 2 },
  dia: { borderWidth: 1, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  diaActivo: { borderWidth: 2, borderColor: color.primario },
  numero: { fontSize: 14, color: color.texto, fontWeight: '500' },
  hoy: { color: color.primario, fontWeight: '800' },
  cuantos: { fontSize: 10, color: color.primario, fontWeight: '700' },
  delDia: { gap: 6 },
  evento: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 8,
    padding: 10,
    backgroundColor: color.tarjeta,
  },
  eventoTitulo: { flex: 1, fontSize: 15, color: color.texto },
  cancelado: { textDecorationLine: 'line-through', opacity: 0.6 },
  leyenda: { gap: 6, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    fontSize: 12,
    color: color.texto,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
})
