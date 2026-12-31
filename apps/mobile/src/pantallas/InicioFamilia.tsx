import { useRouter } from 'expo-router'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { InicioFamilia as Datos } from '../api/familia'
import { color } from '../componentes/estilo'
import { Tarjeta } from '../componentes/Tarjeta'
import { useIdioma } from '../i18n/Idioma'

import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

interface Contadores {
  contadores: { mensajes: number | null; recordatorios: number | null; citas: number | null }
}

/**
 * El Inicio de familia: lo que enseña `/family` en la web. Los documentos del centro por firmar, los avisos (los
 * mismos que `AvisosInicio` le pinta a la familia, en su orden), las tarjetas con los contadores del menú y los
 * hijos del centro, con el que tiene el alta en curso marcado. Un aviso lleva a su pantalla, y cada hijo, a su ficha.
 */
export function InicioFamilia() {
  const { t } = useIdioma()
  const router = useRouter()
  const inicio = useLectura<Datos>('familia/inicio')
  const cuentas = useLectura<Contadores>('inicio')

  if (!inicio.datos) return <SinDatos lectura={inicio} />
  const { avisos: a, documentosPorFirmar, hijos } = inicio.datos
  const c = cuentas.datos?.contadores

  const lineas: { texto: string; destino: string }[] = [
    ...(a.pendientesFirma > 0
      ? [
          {
            texto:
              t('notificaciones.avisos.pendientes_firma', { n: a.pendientesFirma }) +
              (a.firmadas > 0
                ? ` · ${t('notificaciones.avisos.firmadas', { n: a.firmadas })}`
                : ''),
            destino: 'autorizaciones',
          },
        ]
      : []),
    ...(a.informesNuevos > 0
      ? [
          {
            texto: t('notificaciones.avisos.informes_nuevos', { n: a.informesNuevos }),
            destino: 'informes',
          },
        ]
      : []),
    ...(a.fotosNuevas > 0
      ? [{ texto: t('notificaciones.avisos.fotos_nuevas', { n: a.fotosNuevas }), destino: 'fotos' }]
      : []),
    ...(a.recibosNuevos > 0
      ? [
          {
            texto: t('notificaciones.avisos.recibos_nuevos', { n: a.recibosNuevos }),
            destino: 'recibos',
          },
        ]
      : []),
    ...(a.pendientesFirma <= 0 && a.firmadas > 0
      ? [
          {
            texto: t('notificaciones.avisos.todo_hecho', { n: a.firmadas }),
            destino: 'autorizaciones',
          },
        ]
      : []),
    ...(a.medicacionesActivas > 0
      ? [
          {
            texto: t('notificaciones.avisos.medicaciones_activas', { n: a.medicacionesActivas }),
            destino: 'autorizaciones',
          },
        ]
      : []),
  ]

  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      refreshControl={
        <RefreshControl
          refreshing={inicio.recargando}
          onRefresh={() => void Promise.all([inicio.recargar(), cuentas.recargar()])}
        />
      }
    >
      {inicio.error && (
        <Text accessibilityRole="alert" style={estilos.error}>
          {t(inicio.error)}
        </Text>
      )}

      {documentosPorFirmar.map((d) => (
        <Text key={d.ninoId} style={estilos.aviso}>
          {d.n === null
            ? t('firmar_documentos.inicio_familia.no_comprobado', { nombre: d.nombre })
            : t('firmar_documentos.inicio_familia.por_firmar', { nombre: d.nombre, n: d.n })}
        </Text>
      ))}

      {lineas.map((l) => (
        <Pressable
          key={l.texto}
          accessibilityRole="button"
          onPress={() => router.replace(`/${l.destino}`)}
          style={estilos.avisoPulsable}
        >
          <Text style={estilos.textoAviso}>{l.texto}</Text>
        </Pressable>
      ))}

      <View style={estilos.rejilla}>
        {(['mensajes', 'citas', 'recordatorios'] as const).map((d) => (
          <Tarjeta
            key={d}
            titulo={t(`app.destinos.${d}`)}
            contador={c ? c[d] : null}
            textoNoLeido={t('app.contadores.no_leido')}
            onPress={() => router.replace(`/${d}`)}
          />
        ))}
      </View>

      <Text style={estilos.titulo}>{t('family.dashboard.title')}</Text>
      {hijos.length === 0 ? (
        <View style={estilos.hijo}>
          <Text style={estilos.nombre}>{t('family.dashboard.ningun_nino')}</Text>
          <Text style={estilos.dato}>{t('family.dashboard.ningun_nino_descripcion')}</Text>
        </View>
      ) : (
        hijos.map((h) => (
          // Cada hijo abre su ficha. El del alta en curso, en la web, va al asistente: aquí la ficha lo dice y abre la web.
          <Pressable
            key={h.id}
            accessibilityRole="button"
            onPress={() => router.push(`/nino/${h.id}`)}
            style={estilos.hijo}
            testID={`hijo-${h.id}`}
          >
            <Text style={estilos.nombre}>
              {h.nombre}
              {h.apellidos ? ` ${h.apellidos}` : ''}
            </Text>
            {(h.enAlta || !h.apellidos) && (
              <Text style={estilos.dato}>
                {h.enAlta
                  ? t('family.alta_en_curso.etiqueta')
                  : t('family.dashboard.datos_pendientes')}
              </Text>
            )}
          </Pressable>
        ))
      )}
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 12 },
  error: { color: color.error },
  aviso: { fontSize: 15, color: color.texto },
  avisoPulsable: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.borde,
    backgroundColor: color.tarjeta,
  },
  textoAviso: { fontSize: 15, color: color.texto },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
  titulo: { fontSize: 20, fontWeight: '700', color: color.texto, marginTop: 8 },
  hijo: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.borde,
    backgroundColor: color.tarjeta,
    gap: 4,
  },
  nombre: { fontSize: 17, fontWeight: '600', color: color.texto },
  dato: { fontSize: 14, color: color.suave },
})
