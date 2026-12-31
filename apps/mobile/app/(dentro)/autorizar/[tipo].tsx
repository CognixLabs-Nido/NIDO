import { Redirect, useLocalSearchParams } from 'expo-router'

import { CrearAutorizacion } from '../../../src/pantallas/CrearAutorizacion'
import { useSesion } from '../../../src/sesion/Sesion'

/** Crear una recogida o una medicación, para la familia (tramo 2 del PR 2). */
export default function PantallaCrearAutorizacion() {
  const { tipo } = useLocalSearchParams<{ tipo: string }>()
  const { estado } = useSesion()
  if (estado.tipo !== 'dentro' || estado.perfil?.area !== 'familia')
    return <Redirect href="/inicio" />
  if (tipo !== 'medicacion' && tipo !== 'recogida') return <Redirect href="/autorizaciones" />
  return <CrearAutorizacion tipo={tipo} />
}
