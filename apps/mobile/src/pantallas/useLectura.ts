import { useCallback, useEffect, useState } from 'react'

import type { Respuesta } from '../api/cliente'
import { useSesion } from '../sesion/Sesion'

export interface Lectura<T> {
  datos: T | null
  /** La clave i18n del error de la última lectura; con datos ya leídos, se siguen enseñando. */
  error: string | null
  recargando: boolean
  recargar(): Promise<void>
}

/**
 * Leer una ruta de la API para una pantalla: al montarla, y otra vez al tirar hacia abajo. Un error es su clave
 * (`common.lectura_fallida`, `app.sin_red`…), nunca una lista vacía: «no se pudo leer» no es «no hay».
 */
export function useLectura<T>(ruta: string): Lectura<T> {
  const { pedirConSesion } = useSesion()
  const [datos, setDatos] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [recargando, setRecargando] = useState(false)

  const aplicar = useCallback((r: Respuesta<T>) => {
    if (r.ok) {
      setDatos(r.data)
      setError(null)
    } else setError(r.error)
  }, [])

  useEffect(() => {
    let vivo = true
    void pedirConSesion<T>(ruta).then((r) => {
      if (vivo) aplicar(r)
    })
    return () => {
      vivo = false
    }
  }, [aplicar, pedirConSesion, ruta])

  const recargar = useCallback(async () => {
    setRecargando(true)
    try {
      aplicar(await pedirConSesion<T>(ruta))
    } finally {
      setRecargando(false)
    }
  }, [aplicar, pedirConSesion, ruta])

  return { datos, error, recargando, recargar }
}
