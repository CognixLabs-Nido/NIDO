import { Redirect, useLocalSearchParams } from 'expo-router'

import { Conversacion } from '../../../src/pantallas/Conversacion'
import { useSesion } from '../../../src/sesion/Sesion'

/** Una conversación de la familia (tramo 1 del PR 2). Las de la profesora y Dirección llegan en los PR 3 y 4. */
export default function PantallaConversacion() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { estado } = useSesion()
  if (estado.tipo !== 'dentro' || estado.perfil?.area !== 'familia')
    return <Redirect href="/inicio" />
  return <Conversacion id={id} />
}
