import { Redirect, useLocalSearchParams } from 'expo-router'

import { Anuncio } from '../../../src/pantallas/Anuncio'
import { useSesion } from '../../../src/sesion/Sesion'

/** Un anuncio, para la familia (tramo 1 del PR 2). */
export default function PantallaAnuncio() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { estado } = useSesion()
  if (estado.tipo !== 'dentro' || estado.perfil?.area !== 'familia')
    return <Redirect href="/inicio" />
  return <Anuncio id={id} />
}
