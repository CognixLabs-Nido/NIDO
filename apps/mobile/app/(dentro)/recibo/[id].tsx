import { Redirect, useLocalSearchParams } from 'expo-router'

import { Recibo } from '../../../src/pantallas/Recibo'
import { useSesion } from '../../../src/sesion/Sesion'

/** Un recibo, para la familia (tramo 3 del PR 2). */
export default function PantallaRecibo() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { estado } = useSesion()
  if (estado.tipo !== 'dentro' || estado.perfil?.area !== 'familia')
    return <Redirect href="/inicio" />
  return <Recibo id={id} />
}
