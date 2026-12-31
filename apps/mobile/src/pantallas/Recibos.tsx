import * as Sentry from '@sentry/react-native'
import { useRouter } from 'expo-router'
import { useEffect, useRef } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { Domiciliacion, ListaDeRecibos, ReciboDeLaLista } from '../api/familia'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'
import type { Idioma } from '../i18n/idioma'
import { useSesion } from '../sesion/Sesion'

import { euros, fechaLarga, periodoDelRecibo } from './fecha'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/**
 * Los recibos de la familia (tramo 3 del PR 2), como `/family/recibos`: arriba la domiciliación (el mandato
 * enmascarado, con «cambiar» o «configurar» si el centro tiene CID), y la lista, del más reciente al más antiguo; cada
 * recibo abre su detalle. Al enseñarla se marcan vistos los recibos que pinta, como la web al montar: baja el aviso de
 * recibos nuevos del Inicio. Si no se pudo marcar, el aviso sigue, y se sabe (Sentry, como `registrarSiFalla` en la
 * web). Sin recibos lo dice; si la lectura cae, «no se pudo leer» con reintentar, nunca la lista vacía.
 */
export function Recibos() {
  const { t, idioma } = useIdioma()
  const router = useRouter()
  const { pedirConSesion } = useSesion()
  const lectura = useLectura<ListaDeRecibos>('familia/recibos')
  const clave = lectura.datos?.recibos.map((r) => r.id).join(',') ?? ''
  const marcados = useRef<string | null>(null)

  useEffect(() => {
    if (clave === '' || marcados.current === clave) return
    marcados.current = clave
    void pedirConSesion('familia/recibos/vistos', {
      metodo: 'POST',
      cuerpo: { ids: clave.split(',') },
    }).then((r) => {
      if (!r.ok) Sentry.captureMessage(`app recibos: marcar vistos (${r.error})`, 'warning')
    })
  }, [clave, pedirConSesion])

  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const { recibos, domiciliacion } = lectura.datos
  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      refreshControl={
        <RefreshControl refreshing={lectura.recargando} onRefresh={() => void lectura.recargar()} />
      }
    >
      <Text style={estilos.intro}>{t('recibos.family_intro')}</Text>
      {lectura.error && (
        <Text style={estilos.error} accessibilityRole="alert">
          {t(lectura.error)}
        </Text>
      )}
      {domiciliacion && (
        <SeccionDomiciliacion dom={domiciliacion} onDomiciliar={() => router.push('/domiciliar')} />
      )}
      {recibos.length === 0 ? (
        <View style={estilos.vacia}>
          <Text style={estilos.vaciaTitulo}>{t('recibos.family_sin_recibos')}</Text>
          <Text style={estilos.vaciaTexto}>{t('recibos.family_sin_recibos_desc')}</Text>
        </View>
      ) : (
        <View style={estilos.lista}>
          {recibos.map((r) => (
            <FilaDeRecibo
              key={r.id}
              r={r}
              titulo={tituloDelRecibo(r, idioma)}
              onPress={() => router.push(`/recibo/${r.id}`)}
            />
          ))}
        </View>
      )}
    </ScrollView>
  )
}

/** Lo que encabeza un recibo, como la web: el concepto del esporádico, o el período. */
export function tituloDelRecibo(
  r: Pick<ReciboDeLaLista, 'esEsporadico' | 'conceptoEsporadico' | 'anio' | 'mes'>,
  idioma: Idioma
): string {
  return r.esEsporadico && r.conceptoEsporadico
    ? r.conceptoEsporadico
    : periodoDelRecibo(r.anio, r.mes, idioma)
}

function FilaDeRecibo({
  r,
  titulo,
  onPress,
}: {
  r: ReciboDeLaLista
  titulo: string
  onPress(): void
}) {
  const { t, idioma } = useIdioma()
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={estilos.fila}>
      <View style={estilos.filaTexto}>
        <Text style={estilos.titulo}>{titulo}</Text>
        <View style={estilos.etiquetas}>
          <Text style={estilos.etiqueta}>{t(`recibos.estado_recibo.${r.estado}`)}</Text>
          {r.esEsporadico && <Text style={estilos.etiqueta}>{t('recibos.esporadico_badge')}</Text>}
          {r.esRegiro && <Text style={estilos.etiqueta}>{t('recibos.regiro_badge')}</Text>}
        </View>
        {r.esEsporadico && r.ninoNombre && (
          <Text style={estilos.suave}>{t('recibos.cargo_de_hijo', { nombre: r.ninoNombre })}</Text>
        )}
      </View>
      <Text style={estilos.importe}>{euros(r.totalCentimos, idioma)}</Text>
    </Pressable>
  )
}

/** La domiciliación SEPA de la familia, como la sección de `/family/recibos`. */
function SeccionDomiciliacion({ dom, onDomiciliar }: { dom: Domiciliacion; onDomiciliar(): void }) {
  const { t, idioma } = useIdioma()
  const m = dom.mandato
  return (
    <View style={estilos.tarjeta} testID="domiciliacion">
      <Text style={estilos.seccion}>{t('family.domiciliacion.titulo')}</Text>
      {m ? (
        <>
          <Text style={estilos.titulo}>
            {(m.ultimos4 ? `••••${m.ultimos4}` : t('family.domiciliacion.cuenta_registrada')) +
              (m.titular
                ? ` · ${t('family.domiciliacion.a_nombre_de', { titular: m.titular })}`
                : '')}
          </Text>
          {m.fecha_firma && (
            <Text style={estilos.suave}>
              {t('family.domiciliacion.desde', { fecha: fechaLarga(m.fecha_firma, idioma) })}
            </Text>
          )}
        </>
      ) : (
        <Text style={estilos.suave}>{t('family.domiciliacion.sin')}</Text>
      )}
      {dom.centroCid ? (
        <Pressable accessibilityRole="button" onPress={onDomiciliar} style={estilos.boton}>
          <Text style={estilos.botonTexto}>
            {t(m ? 'family.domiciliacion.cambiar' : 'family.domiciliacion.configurar')}
          </Text>
        </Pressable>
      ) : (
        <Text style={estilos.suave}>{t('family.domiciliacion.sin_cid')}</Text>
      )}
    </View>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 16 },
  intro: { fontSize: 14, color: color.suave },
  error: { color: color.error, fontSize: 14 },
  vacia: { gap: 4, marginTop: 24, alignItems: 'center' },
  vaciaTitulo: { fontSize: 16, color: color.texto, fontWeight: '600', textAlign: 'center' },
  vaciaTexto: { fontSize: 14, color: color.suave, textAlign: 'center' },
  lista: { gap: 8 },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: color.tarjeta,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 10,
    padding: 12,
  },
  filaTexto: { flex: 1, gap: 4 },
  titulo: { fontSize: 15, color: color.texto, fontWeight: '600' },
  etiquetas: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  etiqueta: {
    fontSize: 12,
    color: color.texto,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  suave: { fontSize: 14, color: color.suave },
  importe: { fontSize: 15, color: color.texto, fontWeight: '700' },
  tarjeta: {
    backgroundColor: color.tarjeta,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 10,
    padding: 12,
    gap: 6,
  },
  seccion: { fontSize: 17, color: color.texto, fontWeight: '700' },
  boton: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: color.primario,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginTop: 4,
  },
  botonTexto: { color: color.primario, fontWeight: '700', fontSize: 15 },
})
