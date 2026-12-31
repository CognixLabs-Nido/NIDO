import Ionicons from '@expo/vector-icons/Ionicons'
import { Redirect, Slot, usePathname, useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { color } from '../../src/componentes/estilo'
import { ICONO_TRES_RAYAS } from '../../src/componentes/iconos'
import { MenuInferior } from '../../src/componentes/MenuInferior'
import { MenuTresRayas } from '../../src/componentes/MenuTresRayas'
import { useIdioma } from '../../src/i18n/Idioma'
import { useSesion } from '../../src/sesion/Sesion'

/**
 * Dentro de un perfil: la cabecera con las tres rayas y el centro, la pantalla, y el menú inferior del área (la
 * forma de la app, decisión del 2026-12-27).
 */
export default function Dentro() {
  const { estado, salir } = useSesion()
  const { t, idioma, cambiar } = useIdioma()
  const router = useRouter()
  // El sitio activo del menú inferior: el primer trozo de la ruta; una conversación o un anuncio son de Mensajes, y la
  // ficha de un hijo, de Inicio (de donde se abre), un evento, del Calendario, un informe, de Informes, y un recibo y
  // la domiciliación, de Recibos.
  const primero = usePathname().split('/')[1] || 'inicio'
  const activo =
    primero === 'conversacion' || primero === 'anuncio'
      ? 'mensajes'
      : primero === 'nino'
        ? 'inicio'
        : primero === 'evento'
          ? 'calendario'
          : primero === 'informe'
            ? 'informes'
            : primero === 'recibo' || primero === 'domiciliar'
              ? 'recibos'
              : primero
  const [menu, setMenu] = useState(false)

  if (estado.tipo !== 'dentro' || !estado.perfil) return <Redirect href="/" />
  const { perfil, yo } = estado
  const ir = (d: string) => {
    setMenu(false)
    router.replace(`/${d}`)
  }

  return (
    <SafeAreaView edges={['top']} style={estilos.pantalla}>
      <View style={estilos.cabecera}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('app.menu.abrir')}
          onPress={() => setMenu(true)}
          style={estilos.rayas}
        >
          <Ionicons name={ICONO_TRES_RAYAS} size={26} color={color.texto} />
        </Pressable>
        <Text style={estilos.centro} numberOfLines={1}>
          {perfil.centro ?? t('app.perfiles.centro_sin_nombre')}
        </Text>
      </View>
      <View style={estilos.cuerpo}>
        <Slot />
      </View>
      <MenuInferior area={perfil.area} activo={activo} t={t} ir={ir} />
      <MenuTresRayas
        visible={menu}
        cerrar={() => setMenu(false)}
        area={perfil.area}
        perfil={{ esResponsable: perfil.esResponsable, esSuperusuario: yo.esSuperusuario }}
        t={t}
        ir={ir}
        idioma={idioma}
        cambiarIdioma={cambiar}
        accion={(a) => {
          setMenu(false)
          if (a === 'salir') void salir()
        }}
      />
    </SafeAreaView>
  )
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: color.fondo },
  cabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: color.borde,
    backgroundColor: color.tarjeta,
  },
  rayas: { padding: 8 },
  centro: { flex: 1, fontSize: 17, fontWeight: '600', color: color.texto, marginLeft: 4 },
  cuerpo: { flex: 1 },
})
