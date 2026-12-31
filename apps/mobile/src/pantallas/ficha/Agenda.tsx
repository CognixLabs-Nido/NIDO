import { Text, View } from 'react-native'

import type { AgendaDelDia, MenuDelDia } from '../../api/familia'
import { useIdioma } from '../../i18n/Idioma'
import { Boton, estilos } from '../Autorizacion'
import { diaDeLaSemana, hoyMadrid, otroDia } from '../fecha'

import { Fila, NoSeLeyo } from './comun'

const ORDEN_MOMENTO = ['desayuno', 'media_manana', 'comida', 'merienda'] as const
/** El prefijo con el que la profesora anula un registro (`esAnulado` de la web). */
const anulado = (obs: string | null) => Boolean(obs && obs.startsWith('[anulado] '))

/**
 * La agenda de un día y el menú del centro (`AgendaFamiliaView` y `MenuDelDiaWidget` de la web), con el selector de
 * día: hacia atrás sin límite, hacia delante hasta hoy. Sin `puede_ver_agenda`, la tarjeta de «sin permiso»; cada una
 * que no se pudo leer lo dice y la otra sigue.
 */
export function Agenda({
  fecha,
  puedeVer,
  agenda,
  menu,
  onFecha,
}: {
  fecha: string
  puedeVer: boolean
  agenda: AgendaDelDia | null
  menu: MenuDelDia | null
  onFecha(fecha: string): void
}) {
  const { t } = useIdioma()
  if (!puedeVer)
    return (
      <View style={estilos.bloque}>
        <Text style={estilos.seccion}>{t('family.nino.tabs.agenda')}</Text>
        <View style={estilos.caja} testID="agenda-sin-permiso">
          <Text style={estilos.etiqueta}>{t('family.nino.agenda.sin_permiso.title')}</Text>
          <Text style={estilos.suave}>{t('family.nino.agenda.sin_permiso.description')}</Text>
        </View>
      </View>
    )
  return (
    <View style={estilos.bloque} testID="agenda">
      <Text style={estilos.seccion}>{t('family.nino.tabs.agenda')}</Text>
      <SelectorDeDia fecha={fecha} onFecha={onFecha} />
      {menu === null ? <NoSeLeyo testID="menu-no-leido" /> : <Menu menu={menu} />}
      {agenda === null ? <NoSeLeyo testID="agenda-no-leida" /> : <DelDia agenda={agenda} />}
    </View>
  )
}

function SelectorDeDia({ fecha, onFecha }: { fecha: string; onFecha(f: string): void }) {
  const { t, idioma } = useIdioma()
  const hoy = hoyMadrid()
  const esHoy = fecha === hoy
  return (
    <View style={estilos.bloque}>
      <View style={estilos.cabeza}>
        <Boton
          texto={t('agenda.selector.anterior')}
          secundario
          onPress={() => onFecha(otroDia(fecha, -1))}
        />
        <Text style={estilos.etiqueta} accessibilityLiveRegion="polite" testID="agenda-dia">
          {diaDeLaSemana(fecha, idioma)}
        </Text>
        <Boton
          texto={t('agenda.selector.siguiente')}
          secundario
          disabled={esHoy}
          onPress={() => {
            if (!esHoy) onFecha(otroDia(fecha, 1))
          }}
        />
      </View>
      {!esHoy && (
        <View style={estilos.cabeza}>
          <Text style={estilos.suave}>{t('agenda.dia_cerrado')}</Text>
          <Boton texto={t('agenda.volver_a_hoy')} secundario onPress={() => onFecha(hoy)} />
        </View>
      )}
    </View>
  )
}

function Menu({ menu }: { menu: MenuDelDia }) {
  const { t } = useIdioma()
  const c = (k: string) => t(`menus.widget_familia.campos.${k}`)
  return (
    <View style={estilos.caja} testID="menu-del-dia">
      <Text style={estilos.etiqueta}>{t('menus.widget_familia.title')}</Text>
      {menu.kind === 'sin_plantilla_publicada' ? (
        <Text style={estilos.suave}>{t('menus.empty.sin_plantilla_publicada.descripcion')}</Text>
      ) : menu.kind === 'dia_sin_menu' ? (
        <Text style={estilos.suave}>{t('menus.widget_familia.dia_sin_menu')}</Text>
      ) : (
        (
          [
            ['desayuno', menu.menu.desayuno],
            ['media_manana', menu.menu.media_manana],
            ['comida_primero', menu.menu.comida_primero],
            ['comida_segundo', menu.menu.comida_segundo],
            ['comida_postre', menu.menu.comida_postre],
            ['merienda', menu.menu.merienda],
          ] as const
        ).map(([k, v]) => (v ? <Fila key={k} k={c(k)} v={v} /> : null))
      )}
    </View>
  )
}

function DelDia({ agenda }: { agenda: AgendaDelDia }) {
  const { t } = useIdioma()
  const sinRegistros =
    !agenda.cabecera &&
    agenda.comidas.length === 0 &&
    agenda.biberones.length === 0 &&
    agenda.suenos.length === 0 &&
    agenda.deposiciones.length === 0
  if (sinRegistros)
    return <Text style={estilos.suave}>{t('family.nino.agenda.historico_vacio')}</Text>
  const tachado = { textDecorationLine: 'line-through' as const, opacity: 0.5 }
  return (
    <View style={estilos.bloque}>
      {agenda.cabecera && (
        <View style={estilos.caja} testID="agenda-general">
          <Text style={estilos.etiqueta}>{t('agenda.secciones.general')}</Text>
          {agenda.cabecera.estado_general && (
            <Fila
              k={t('agenda.campos.estado_general')}
              v={t(`agenda.estado_general_opciones.${agenda.cabecera.estado_general}`)}
            />
          )}
          {agenda.cabecera.humor && (
            <Fila
              k={t('agenda.campos.humor')}
              v={t(`agenda.humor_opciones.${agenda.cabecera.humor}`)}
            />
          )}
          {agenda.cabecera.observaciones_generales && (
            <Text style={estilos.texto}>{agenda.cabecera.observaciones_generales}</Text>
          )}
        </View>
      )}

      {agenda.comidas.length > 0 && (
        <View style={estilos.caja}>
          <Text style={estilos.etiqueta}>{t('agenda.secciones.comidas')}</Text>
          {[...agenda.comidas]
            .sort((a, b) => ORDEN_MOMENTO.indexOf(a.momento) - ORDEN_MOMENTO.indexOf(b.momento))
            .map((c) => (
              <Text key={c.id} style={estilos.texto} testID={`comida-${c.momento}`}>
                {t(`agenda.momento_opciones.${c.momento}`)} ·{' '}
                {t(`agenda.cantidad_comida_opciones.${c.cantidad}`)}
                {c.descripcion ? ` · ${c.descripcion}` : ''}
              </Text>
            ))}
        </View>
      )}

      {agenda.biberones.length > 0 && (
        <View style={estilos.caja}>
          <Text style={estilos.etiqueta}>
            {t('agenda.secciones.biberones')} · {agenda.biberones.length}
          </Text>
          {agenda.biberones.map((b) => (
            <Text
              key={b.id}
              style={[estilos.texto, anulado(b.observaciones) && tachado]}
              testID={`biberon-${b.id}`}
            >
              {anulado(b.observaciones) ? `${t('agenda.estado.anulado')} · ` : ''}
              {b.hora.slice(0, 5)} · {t(`agenda.tipo_biberon_opciones.${b.tipo}`)} · {b.cantidad_ml}{' '}
              ml
            </Text>
          ))}
        </View>
      )}

      {agenda.suenos.map((s) => (
        <View key={s.id} style={estilos.caja} testID="agenda-siesta">
          <Text style={estilos.etiqueta}>{t('agenda.secciones.suenos')}</Text>
          <Text style={estilos.texto}>
            {t(`agenda.cantidad_sueno_opciones.${s.cantidad}`)}
            {s.hora_inicio
              ? ` · ${s.hora_inicio.slice(0, 5)}–${s.hora_fin ? s.hora_fin.slice(0, 5) : '...'}`
              : ''}
            {s.observaciones ? ` · ${s.observaciones}` : ''}
          </Text>
        </View>
      ))}

      {agenda.deposiciones.length > 0 && (
        <View style={estilos.caja}>
          <Text style={estilos.etiqueta}>
            {t('agenda.secciones.deposiciones')} · {agenda.deposiciones.length}
          </Text>
          {agenda.deposiciones.map((d) => (
            <Text
              key={d.id}
              style={[estilos.texto, anulado(d.observaciones) && tachado]}
              testID={`deposicion-${d.id}`}
            >
              {anulado(d.observaciones) ? `${t('agenda.estado.anulado')} · ` : ''}
              {d.hora ? `${d.hora.slice(0, 5)} · ` : ''}
              {t(`agenda.tipo_deposicion_opciones.${d.tipo}`)} ·{' '}
              {t(`agenda.cantidad_deposicion_opciones.${d.cantidad}`)}
              {d.consistencia ? ` · ${t(`agenda.consistencia_opciones.${d.consistencia}`)}` : ''}
            </Text>
          ))}
        </View>
      )}
    </View>
  )
}
