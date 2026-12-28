import type { Area } from '../navegacion/menus'

export interface Perfil {
  centroId: string
  centro: string | null
  area: Area
  rol: string
  esResponsable: boolean
}

export interface Yo {
  usuario: { nombre: string | null; email: string }
  esSuperusuario: boolean
  perfiles: Perfil[]
}

export interface Tokens {
  access_token: string
  refresh_token: string
}
