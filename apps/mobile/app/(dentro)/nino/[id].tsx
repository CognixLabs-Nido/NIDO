import { Redirect, useLocalSearchParams } from 'expo-router'

import { FichaNino } from '../../../src/pantallas/ficha/FichaNino'
import { useSesion } from '../../../src/sesion/Sesion'

/** La ficha de un hijo, para la familia (tramo 2 del PR 2). */
export default function PantallaFichaNino() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { estado } = useSesion()
  if (estado.tipo !== 'dentro' || estado.perfil?.area !== 'familia')
    return <Redirect href="/inicio" />
  return <FichaNino id={id} />
}
