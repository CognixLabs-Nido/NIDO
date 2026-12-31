import { Redirect } from 'expo-router'

import { Domiciliar } from '../../src/pantallas/Domiciliar'
import { useSesion } from '../../src/sesion/Sesion'

/** Registrar o cambiar la domiciliación SEPA, para la familia (tramo 3 del PR 2). */
export default function PantallaDomiciliar() {
  const { estado } = useSesion()
  if (estado.tipo !== 'dentro' || estado.perfil?.area !== 'familia')
    return <Redirect href="/inicio" />
  return <Domiciliar />
}
