import { type CookieOptions, createServerClient } from '@supabase/ssr'
import createIntlMiddleware from 'next-intl/middleware'
import { type NextRequest, NextResponse } from 'next/server'

import { routing } from './i18n/routing'
import { esRutaDePlataforma, requiredRolesFor } from './proxy-roles'
import {
  COOKIE_PERFIL_ACTIVO,
  OPCIONES_COOKIE_PERFIL_ACTIVO,
  perfilDeLaRuta,
} from '@/features/centros/contexto/perfil-activo'
import { acusesQueFaltan, RUTA_DEL_ACUSE } from '@/features/auth/lib/acuse-de-la-cuenta'
import { leerUsuario } from '@/features/auth/lib/leer-usuario'
import { CABECERA_RUTA_PEDIDA } from '@/features/centros/contexto/ruta-pedida'
import {
  esSuperusuario,
  rolesEnCualquierCentro,
} from '@/features/centros/contexto/roles-del-usuario'

import { esLecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

const intlMiddleware = createIntlMiddleware(routing)

// Rutas públicas (sin autenticación). Se evalúan tras el prefijo de locale.
const PUBLIC_PATTERNS: RegExp[] = [
  /^\/?$/, // /
  /^\/login\/?$/,
  /^\/forgot-password\/?$/,
  /^\/reset-password\/?$/,
  /^\/invitation(\/.*)?$/,
  /^\/privacy\/?$/,
  /^\/terms\/?$/,
  /^\/forbidden\/?$/,
  // Censo C (2026-11-25): el aviso de «no se ha podido leer» del proxy. Sin datos de nadie.
  /^\/no-se-pudo-leer\/?$/,
]

function stripLocale(pathname: string): { locale: string; rest: string } {
  const parts = pathname.split('/')
  const locale = parts[1] ?? routing.defaultLocale
  const rest = '/' + parts.slice(2).join('/')
  return { locale, rest: rest === '/' ? '/' : rest.replace(/\/$/, '') }
}

function isPublic(rest: string): boolean {
  return PUBLIC_PATTERNS.some((re) => re.test(rest))
}

/**
 * Redirige PRESERVANDO las cookies que `supabase.auth.getUser()` pudo refrescar en
 * `from` (rotación del token). Sin esto, un `NextResponse.redirect` nuevo descarta
 * esas cookies → el token rotado se pierde → el siguiente request no tiene sesión y
 * acaba en /login: abrir algo sin permiso CERRABA la sesión. (Gotcha clásico de
 * @supabase/ssr: hay que propagar las cookies a TODA respuesta, incl. redirects.)
 */
function redirectConservandoCookies(url: URL, from: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(url)
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie)
  return redirect
}

export default async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl

  // El intl middleware puede reescribir la ruta: usamos siempre la pathname original,
  // ya prefijada por locale.
  const { locale, rest } = stripLocale(pathname)

  // updateSession (patrón estándar @supabase/ssr): refresca la sesión y PROPAGA las
  // cookies rotadas en TODAS las rutas, también las públicas. Sin esto, el token que rota
  // dentro de una Server Action / Server Component no se sincroniza a la siguiente request
  // y el destino no ve la sesión (causa del band-aid 4910fbc). El gating de rol
  // (requiredRolesFor) se SUMA debajo; no se sustituye.
  // Como el patrón oficial, las cookies renovadas van a DOS sitios: a `request.cookies`, para
  // que los Server Components de ESTA petición vean el token nuevo, y a la respuesta, para el
  // navegador. El oficial rehace `NextResponse.next({ request })`; aquí la respuesta es la de
  // next-intl, que copia `request.headers` al crearse. Por eso next-intl va DESPUÉS de
  // getUser(): si fuera antes, los Server Components verían la cookie vieja.
  // ⚠️ Gotcha @supabase/ssr: NO meter lógica entre createServerClient y getUser().
  const renovadas: { name: string; value: string; options: CookieOptions }[] = []
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value)
            renovadas.push({ name, value, options })
          })
        },
      },
    }
  )

  // getUser() y no getClaims() (el patrón oficial actual), a propósito: getClaims valida el JWT
  // en local y un usuario purgado y baneado seguiría pasando el proxy hasta que caduque su token
  // (≤1 h); getUser pregunta a Auth y se entera al momento. Con purgas RGPD de por medio, eso
  // pesa más que la llamada de red. Ver docs/architecture/auth-proxy.md.
  const lectura = await leerUsuario(supabase)

  // La ruta pedida, para que el selector de centro vuelva a ella (`requireContextoCentro`). Como
  // las cookies renovadas, va en las cabeceras de petición antes de next-intl, que las copia al
  // crear la respuesta. `set` pisa la que pudiera mandar el navegador.
  request.headers.set(CABECERA_RUTA_PEDIDA, pathname + request.nextUrl.search)

  const response = intlMiddleware(request)
  for (const { name, value, options } of renovadas) response.cookies.set(name, value, options)

  // Rutas públicas: la sesión ya quedó refrescada en `response`; ni se gatea ni se
  // redirige a login (un invitado/anónimo puede verlas).
  if (isPublic(rest)) {
    return response
  }

  // Auth no ha contestado (red, 5xx, 429): la sesión puede estar viva. Ni al login, que es destructivo y
  // falso (la persona pierde lo que estaba haciendo), ni adentro sin saber quién es: «no se ha podido
  // leer» con «Reintentar», por rewrite, en la misma dirección (decisión del usuario del 2026-12-17).
  if (lectura.estado === 'auth_no_contesta') {
    return noSePudoLeer(request, response, locale)
  }
  const user = lectura.estado === 'ok' ? lectura.user : null
  if (!user) {
    const url = request.nextUrl.clone()
    url.pathname = `/${locale}/login`
    url.searchParams.set('returnTo', pathname)
    return redirectConservandoCookies(url, response)
  }

  // El acuse de la cuenta (decisión de Jose del 2026-12-03, opción B): a quien le falten los términos o la privacidad
  // en su versión vigente se le piden al entrar, antes que nada, también al superusuario. Es la salida de quien no
  // los tiene (una cuenta hecha a mano, la invitación aceptada con una cuenta que ya existía) y el re-consentimiento
  // el día que suba una versión. Con la lectura caída, «no se ha podido leer», como los roles de abajo: ni se le
  // pide lo que quizá ya aceptó ni se le deja pasar sin acuse. La propia página del acuse no se gatea.
  if (rest !== RUTA_DEL_ACUSE) {
    let faltan: Awaited<ReturnType<typeof acusesQueFaltan>>
    try {
      faltan = await acusesQueFaltan(supabase, user.id)
    } catch (e) {
      if (!esLecturaFallida(e)) throw e
      return noSePudoLeer(request, response, locale)
    }
    if (faltan.length > 0) {
      const url = request.nextUrl.clone()
      url.pathname = `/${locale}${RUTA_DEL_ACUSE}`
      url.search = ''
      url.searchParams.set('returnTo', pathname + request.nextUrl.search)
      return redirectConservandoCookies(url, response)
    }
  }

  // El panel de plataforma: solo el superusuario. Con la consulta caída, la página de «no se ha podido
  // leer», como con los roles (abajo): ni «no tienes acceso», que sería falso para el superusuario.
  if (esRutaDePlataforma(rest)) {
    let esSuper: boolean
    try {
      esSuper = await esSuperusuario(supabase)
    } catch (e) {
      if (!esLecturaFallida(e)) throw e
      return noSePudoLeer(request, response, locale)
    }
    if (!esSuper) {
      const url = request.nextUrl.clone()
      url.pathname = `/${locale}/forbidden`
      url.search = ''
      return redirectConservandoCookies(url, response)
    }
    return response
  }

  const required = requiredRolesFor(rest)
  if (required) {
    // Con la lectura caída, ni «no tienes acceso» (falso) ni un 500 crudo: la página pública de «no se
    // ha podido leer», por rewrite (la dirección no cambia y recargar es reintentar). No da acceso a
    // nada y no dice nada de quién entra (decisión de Jose del 2026-11-25). Otro error, sigue subiendo.
    let userRoles: Awaited<ReturnType<typeof rolesEnCualquierCentro>>
    try {
      userRoles = await rolesEnCualquierCentro(supabase, user.id)
    } catch (e) {
      if (!esLecturaFallida(e)) throw e
      return noSePudoLeer(request, response, locale)
    }
    const hasAny = required.some((r) =>
      userRoles.includes(r as Database['public']['Enums']['user_role'])
    )
    if (!hasAny) {
      const url = request.nextUrl.clone()
      url.pathname = `/${locale}/forbidden`
      url.search = ''
      return redirectConservandoCookies(url, response)
    }
  }

  // El perfil activo (decisión del 2026-12-28, «el perfil activo elige y no autoriza»): entrar en `/family` o en
  // `/teacher` es elegir con qué sombrero se está en las comunicaciones. La cookie no autoriza nada: al leerla,
  // `rolActivo` la valida contra los roles de la persona en el centro. Solo se escribe si cambia.
  const perfil = perfilDeLaRuta(rest)
  if (perfil && request.cookies.get(COOKIE_PERFIL_ACTIVO)?.value !== perfil) {
    response.cookies.set(COOKIE_PERFIL_ACTIVO, perfil, OPCIONES_COOKIE_PERFIL_ACTIVO)
  }

  return response
}

/** La página pública de «no se ha podido leer», por rewrite: la dirección no cambia y recargar es reintentar. */
function noSePudoLeer(request: NextRequest, response: NextResponse, locale: string): NextResponse {
  const url = request.nextUrl.clone()
  url.pathname = `/${locale}/no-se-pudo-leer`
  url.search = ''
  const rewrite = NextResponse.rewrite(url)
  for (const cookie of response.cookies.getAll()) rewrite.cookies.set(cookie)
  return rewrite
}

// Más estrecho que el matcher oficial (que solo quita los estáticos), a propósito:
// - /api: hoy solo hay `cron`, que no lleva sesión de usuario; una ruta de /api con sesión
//   tendría que refrescarla ella misma.
// - rutas con punto: son ficheros de public/. Una página con un «.» en un segmento se saltaría
//   el proxy, así que los segmentos de página no llevan punto.
// - /monitoring: el túnel de Sentry (ADR-0056), una reescritura hacia la UE sin página
//   detrás. Sin excluirlo, next-intl lo redirigiría a /es/monitoring y los eventos no
//   llegarían. Ninguna página puede empezar por «monitoring»: se saltaría el control de rol.
export const config = {
  matcher: ['/((?!api|_next|_vercel|monitoring|.*\\..*).*)'],
}
