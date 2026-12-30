import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { pedir, type Peticion, type Respuesta } from '../api/cliente'
import { urlDeNido } from '../config'

import { guardado } from './guardado'
import type { Perfil, Tokens, Yo } from './tipos'

/** Lo que va en `X-Nido-Perfil` para un perfil: el área, salvo Dirección, que tiene uno solo en su centro. */
function cabeceraDePerfil(perfil: Perfil | null): 'familia' | 'profesora' | null {
  return perfil?.area === 'familia' || perfil?.area === 'profesora' ? perfil.area : null
}

/**
 * La sesión de la app: quién es (`/yo`), su perfil activo y cómo pedir a la API con su token. El token de acceso
 * solo en memoria; con un 401 se renueva una vez (`/renovar`) y se repite; si Auth dice que no, se sale.
 */
export type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'sin_config' }
  | { tipo: 'fuera'; error?: string }
  | { tipo: 'acuses' }
  | { tipo: 'error'; error: string }
  | { tipo: 'dentro'; yo: Yo; perfil: Perfil | null }

interface ContextoSesion {
  estado: Estado
  base: string | null
  entrar(email: string, password: string): Promise<string | null>
  elegir(perfil: Perfil): Promise<string | null>
  salir(): Promise<void>
  recargar(): Promise<void>
  pedirConSesion<T>(
    ruta: string,
    opciones?: Omit<Peticion, 'token' | 'centro' | 'perfil'>
  ): Promise<Respuesta<T>>
}

const Contexto = createContext<ContextoSesion | null>(null)

export function useSesion(): ContextoSesion {
  const c = useContext(Contexto)
  if (!c) throw new Error('useSesion fuera de <SesionProvider>')
  return c
}

export function SesionProvider({ children }: { children: ReactNode }) {
  const base = urlDeNido()
  const [estado, setEstado] = useState<Estado>(base ? { tipo: 'cargando' } : { tipo: 'sin_config' })
  const acceso = useRef<string | null>(null)
  const centro = useRef<string | null>(null)
  const perfilActivo = useRef<'familia' | 'profesora' | null>(null)

  const renovar = useCallback(async (): Promise<'ok' | 'fuera' | 'sin_red'> => {
    if (!base) return 'fuera'
    const refresh = await guardado.refresh()
    if (!refresh) return 'fuera'
    const r = await pedir<Tokens>(base, 'renovar', {
      metodo: 'POST',
      cuerpo: { refresh_token: refresh },
    })
    if (!r.ok) return r.status === 401 || r.status === 400 ? 'fuera' : 'sin_red'
    acceso.current = r.data.access_token
    await guardado.guardarRefresh(r.data.refresh_token)
    return 'ok'
  }, [base])

  /**
   * Pedir con el token; con un 401, renovar una vez y repetir. No toca el estado: dice si la sesión se acabó
   * (`fuera`), y quien llama decide. Si se acabó, la sesión guardada ya está olvidada.
   */
  const pedirRenovando = useCallback(
    async <T,>(
      ruta: string,
      opciones: Omit<Peticion, 'token' | 'centro' | 'perfil'> = {}
    ): Promise<{ r: Respuesta<T>; fuera: boolean }> => {
      if (!base) return { r: { ok: false, error: 'app.sin_red', status: 0 }, fuera: false }
      const una = () =>
        pedir<T>(base, ruta, {
          ...opciones,
          token: acceso.current,
          centro: centro.current,
          perfil: perfilActivo.current,
        })
      const r = await una()
      if (r.ok || r.status !== 401) return { r, fuera: false }
      const renovada = await renovar()
      if (renovada === 'ok') return { r: await una(), fuera: false }
      if (renovada === 'sin_red') return { r, fuera: false }
      await guardado.olvidar()
      acceso.current = null
      return { r, fuera: true }
    },
    [base, renovar]
  )

  /** Lo mismo para las pantallas: si la sesión se acabó, al login; si faltan los acuses, a aceptarlos. */
  const pedirConSesion = useCallback(
    async <T,>(
      ruta: string,
      opciones: Omit<Peticion, 'token' | 'centro' | 'perfil'> = {}
    ): Promise<Respuesta<T>> => {
      const { r, fuera } = await pedirRenovando<T>(ruta, opciones)
      if (fuera) setEstado({ tipo: 'fuera', error: 'app.sin_sesion' })
      else if (!r.ok && r.error === 'app.acuses_pendientes') setEstado({ tipo: 'acuses' })
      return r
    },
    [pedirRenovando]
  )

  /** Quién es y su perfil: el estado al que llega la app, sin escribirlo (lo escribe quien llama). */
  const leerYo = useCallback(async (): Promise<Estado> => {
    const { r, fuera } = await pedirRenovando<Yo>('yo')
    if (fuera) return { tipo: 'fuera', error: 'app.sin_sesion' }
    if (!r.ok) {
      if (r.error === 'app.acuses_pendientes') return { tipo: 'acuses' }
      return { tipo: 'error', error: r.error }
    }
    const yo = r.data
    // El perfil guardado (centro y área), si sigue siendo uno de los suyos (nunca el del superusuario: no se guarda).
    // Con el centro y sin el área, el primero de ese centro, como antes de que hubiera dos en uno.
    const guardadoCentro = yo.esSuperusuario ? null : await guardado.centro()
    const guardadaArea = guardadoCentro ? await guardado.area() : null
    const perfil =
      yo.perfiles.find((p) => p.centroId === guardadoCentro && p.area === guardadaArea) ??
      yo.perfiles.find((p) => p.centroId === guardadoCentro) ??
      (!yo.esSuperusuario && yo.perfiles.length === 1 ? yo.perfiles[0]! : null)
    centro.current = perfil?.centroId ?? null
    perfilActivo.current = cabeceraDePerfil(perfil)
    return { tipo: 'dentro', yo, perfil }
  }, [pedirRenovando])

  /** Al abrir: renovar la sesión guardada y leer quién es. */
  const arrancar = useCallback(async (): Promise<Estado> => {
    if (!base) return { tipo: 'sin_config' }
    const r = await renovar()
    if (r === 'fuera') return { tipo: 'fuera' }
    if (r === 'sin_red') return { tipo: 'error', error: 'app.sin_red' }
    return leerYo()
  }, [base, renovar, leerYo])

  const recargar = useCallback(async () => {
    setEstado({ tipo: 'cargando' })
    setEstado(await arrancar())
  }, [arrancar])

  useEffect(() => {
    let vivo = true
    void arrancar().then((e) => {
      if (vivo) setEstado(e)
    })
    return () => {
      vivo = false
    }
  }, [arrancar])

  const entrar = useCallback(
    async (email: string, password: string): Promise<string | null> => {
      if (!base) return 'app.sin_red'
      const r = await pedir<Tokens & { esSuperusuario: boolean | null }>(base, 'entrar', {
        metodo: 'POST',
        cuerpo: { email, password },
      })
      if (!r.ok) return r.error
      acceso.current = r.data.access_token
      await guardado.guardarRefresh(r.data.refresh_token)
      setEstado({ tipo: 'cargando' })
      setEstado(await leerYo())
      return null
    },
    [base, leerYo]
  )

  const elegir = useCallback(
    async (perfil: Perfil): Promise<string | null> => {
      // El perfil va ya en esta petición: `centro` contesta con el área de ese perfil, no con la del anterior.
      const anterior = perfilActivo.current
      perfilActivo.current = cabeceraDePerfil(perfil)
      const r = await pedirConSesion<{ centroId: string }>('centro', {
        metodo: 'POST',
        cuerpo: { centroId: perfil.centroId },
      })
      if (!r.ok) {
        perfilActivo.current = anterior
        return r.error
      }
      centro.current = perfil.centroId
      setEstado((e) => {
        if (e.tipo !== 'dentro') return e
        if (!e.yo.esSuperusuario) {
          void guardado.guardarCentro(perfil.centroId)
          void guardado.guardarArea(perfil.area)
        }
        return { ...e, perfil }
      })
      return null
    },
    [pedirConSesion]
  )

  const salir = useCallback(async () => {
    await guardado.olvidar()
    acceso.current = null
    centro.current = null
    perfilActivo.current = null
    setEstado({ tipo: 'fuera' })
  }, [])

  const valor = useMemo(
    () => ({ estado, base, entrar, elegir, salir, recargar, pedirConSesion }),
    [estado, base, entrar, elegir, salir, recargar, pedirConSesion]
  )
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}
