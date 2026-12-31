import { Redirect, useLocalSearchParams } from 'expo-router'

import { Evento } from '../../../src/pantallas/Evento'
import { useSesion } from '../../../src/sesion/Sesion'

/** Un evento del calendario, para la familia (tramo 2 del PR 2). */
export default function PantallaEvento() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { estado } = useSesion()
  if (estado.tipo !== 'dentro' || estado.perfil?.area !== 'familia')
    return <Redirect href="/inicio" />
  return <Evento id={id} />
}
