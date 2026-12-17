import { redirect } from 'next/navigation'

interface PageProps {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/**
 * La ruta vieja de las citas (2026-12-16: «Agenda» pasa a llamarse «Citas» y su dirección a `/citas`).
 * Se queda para que un enlace guardado o un aviso antiguo no acabe en un 404: redirige conservando la
 * query entera (`vista`, `fecha` y lo que traiga), con todos sus valores repetidos.
 */
export default async function AgendaRedirigeACitasPage({ params, searchParams }: PageProps) {
  const { locale } = await params
  const sp = await searchParams

  const query = new URLSearchParams()
  for (const [clave, valor] of Object.entries(sp)) {
    if (valor === undefined) continue
    for (const v of Array.isArray(valor) ? valor : [valor]) query.append(clave, v)
  }
  const resto = query.toString()

  redirect(`/${locale}/citas${resto ? `?${resto}` : ''}`)
}
