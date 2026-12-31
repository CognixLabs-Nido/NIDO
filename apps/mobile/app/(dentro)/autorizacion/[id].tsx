import { Redirect, useLocalSearchParams } from 'expo-router'

import { Autorizacion } from '../../../src/pantallas/Autorizacion'
import { useSesion } from '../../../src/sesion/Sesion'

/** Una autorización, para la familia (tramo 2 del PR 2). */
export default function PantallaAutorizacion() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { estado } = useSesion()
  if (estado.tipo !== 'dentro' || estado.perfil?.area !== 'familia')
    return <Redirect href="/inicio" />
  return <Autorizacion id={id} />
}
