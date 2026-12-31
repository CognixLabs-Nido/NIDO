import { Redirect, useLocalSearchParams } from 'expo-router'

import { Aviso } from '../../src/componentes/Aviso'
import { Inicio } from '../../src/componentes/Inicio'
import { useIdioma } from '../../src/i18n/Idioma'
import { MENU_INFERIOR, menuTresRayas } from '../../src/navegacion/menus'
import { Autorizaciones } from '../../src/pantallas/Autorizaciones'
import { Calendario } from '../../src/pantallas/Calendario'
import { Fotos } from '../../src/pantallas/Fotos'
import { Informes } from '../../src/pantallas/Informes'
import { InicioFamilia } from '../../src/pantallas/InicioFamilia'
import { Mensajes } from '../../src/pantallas/Mensajes'
import { Perfil } from '../../src/pantallas/Perfil'
import { Recibos } from '../../src/pantallas/Recibos'
import { useSesion } from '../../src/sesion/Sesion'

/**
 * Cada sitio de los menús. Perfil sale en las tres áreas (decisión del 2026-12-28). De familia, el tramo 1 del PR 2
 * trae Inicio, Fotos y Mensajes en lectura; el tramo 2, Autorizaciones con la firma, el Calendario e Informes; y el tramo 3,
 * Recibos; lo demás llega en los tramos siguientes y en los PR 3 y 4 (decisión del
 * 2026-12-27, el plan de cinco PR) y, mientras, lo dice. Un sitio que no es del área del perfil no se sirve.
 */
export default function Sitio() {
  const { destino } = useLocalSearchParams<{ destino: string }>()
  const { estado } = useSesion()
  const { t } = useIdioma()
  if (estado.tipo !== 'dentro' || !estado.perfil) return <Redirect href="/" />
  const { perfil, yo } = estado
  const familia = perfil.area === 'familia'
  if (destino === 'inicio') return familia ? <InicioFamilia /> : <Inicio />
  if (destino === 'perfil') return <Perfil />
  const delArea = [
    ...MENU_INFERIOR[perfil.area],
    ...menuTresRayas(perfil.area, {
      esResponsable: perfil.esResponsable,
      esSuperusuario: yo.esSuperusuario,
    }),
  ] as string[]
  if (!delArea.includes(destino)) return <Redirect href="/inicio" />
  if (familia && destino === 'fotos') return <Fotos />
  if (familia && destino === 'mensajes') return <Mensajes />
  if (familia && destino === 'autorizaciones') return <Autorizaciones />
  if (familia && destino === 'calendario') return <Calendario />
  if (familia && destino === 'informes') return <Informes />
  if (familia && destino === 'recibos') return <Recibos />
  return <Aviso texto={t('app.proximamente')} />
}
