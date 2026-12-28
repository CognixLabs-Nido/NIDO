import { Redirect, useLocalSearchParams } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'

import { Aviso } from '../../src/componentes/Aviso'
import { color } from '../../src/componentes/estilo'
import { Inicio } from '../../src/componentes/Inicio'
import { useIdioma } from '../../src/i18n/Idioma'
import { MENU_INFERIOR, menuTresRayas } from '../../src/navegacion/menus'
import { useSesion } from '../../src/sesion/Sesion'

/**
 * Cada sitio de los menús. En el PR 1 solo hay Inicio y Perfil; los demás llegan en los PR 2 a 4 (decisión del
 * 2026-12-27, el plan de cinco PR) y, mientras, lo dicen. Un sitio que no es del área del perfil no se sirve.
 */
export default function Sitio() {
  const { destino } = useLocalSearchParams<{ destino: string }>()
  const { estado } = useSesion()
  const { t } = useIdioma()
  if (estado.tipo !== 'dentro' || !estado.perfil) return <Redirect href="/" />
  const { perfil, yo } = estado
  if (destino === 'inicio') return <Inicio />
  if (destino === 'perfil')
    return (
      <View style={estilos.perfil}>
        <Text style={estilos.nombre}>{yo.usuario.nombre ?? yo.usuario.email}</Text>
        <Text style={estilos.dato}>{yo.usuario.email}</Text>
        <Text style={estilos.dato}>
          {t(`app.perfiles.${perfil.area}`)} ·{' '}
          {perfil.centro ?? t('app.perfiles.centro_sin_nombre')}
        </Text>
      </View>
    )
  const delArea = [
    ...MENU_INFERIOR[perfil.area],
    ...menuTresRayas(perfil.area, {
      esResponsable: perfil.esResponsable,
      esSuperusuario: yo.esSuperusuario,
    }),
  ] as string[]
  if (!delArea.includes(destino)) return <Redirect href="/inicio" />
  return <Aviso texto={t('app.proximamente')} />
}

const estilos = StyleSheet.create({
  perfil: { padding: 24, gap: 8 },
  nombre: { fontSize: 22, fontWeight: '700', color: color.texto },
  dato: { fontSize: 16, color: color.suave },
})
