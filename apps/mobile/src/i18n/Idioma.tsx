import { getLocales } from 'expo-localization'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { guardado } from '../sesion/guardado'

import { formatear, type Valores } from './formatear'
import { idiomaDelDispositivo, texto, type Idioma } from './idioma'

interface ContextoIdioma {
  idioma: Idioma
  /** El texto de la clave; con valores, formateado como en la web (`{n, plural, …}`). */
  t(clave: string, valores?: Valores): string
  cambiar(i: Idioma): void
}

const Contexto = createContext<ContextoIdioma | null>(null)

export function useIdioma(): ContextoIdioma {
  const c = useContext(Contexto)
  if (!c) throw new Error('useIdioma fuera de <IdiomaProvider>')
  return c
}

/** El idioma elegido en «Idioma» (guardado en el dispositivo), o el del dispositivo. */
export function IdiomaProvider({ children }: { children: ReactNode }) {
  const [idioma, setIdioma] = useState<Idioma>(() =>
    idiomaDelDispositivo(getLocales()[0]?.languageCode)
  )
  useEffect(() => {
    void guardado.idioma().then((i) => {
      if (i === 'es' || i === 'en' || i === 'va') setIdioma(i)
    })
  }, [])
  const cambiar = useCallback((i: Idioma) => {
    setIdioma(i)
    void guardado.guardarIdioma(i)
  }, [])
  const valor = useMemo(
    () => ({
      idioma,
      t: (c: string, v?: Valores) => formatear(texto(idioma, c), v),
      cambiar,
    }),
    [idioma, cambiar]
  )
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}
