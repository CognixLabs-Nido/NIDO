import { Redirect, useLocalSearchParams } from 'expo-router'

import { Informe } from '../../../src/pantallas/Informe'
import { useSesion } from '../../../src/sesion/Sesion'

/** Un informe de evolución, para la familia (tramo 2 del PR 2). */
export default function PantallaInforme() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { estado } = useSesion()
  if (estado.tipo !== 'dentro' || estado.perfil?.area !== 'familia')
    return <Redirect href="/inicio" />
  return <Informe id={id} />
}
