import { getTranslations } from 'next-intl/server'
import { redirect } from 'next/navigation'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { acusesQueFaltan } from '@/features/auth/lib/acuse-de-la-cuenta'
import { AceptarTerminosForm } from '@/features/auth/components/AceptarTerminosForm'
import { createClient } from '@/lib/supabase/server'
import { AuthShell } from '@/shared/components/AuthShell'
import { oNoLeido } from '@/shared/lib/en-seccion'
import { rutaInterna } from '@/shared/lib/ruta-interna'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

interface PageProps {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ returnTo?: string }>
}

/**
 * La puerta del acuse al entrar (decisión de Jose del 2026-12-03, opción B). Aquí manda el proxy a quien le faltan
 * los términos o la privacidad en su versión vigente: una cuenta creada a mano, la que aceptó una invitación con
 * una cuenta que ya existía, o todas el día que suba una versión. Con lo que falte aceptado, vuelve a donde iba.
 */
export default async function AceptarTerminosPage({ params, searchParams }: PageProps) {
  const { locale } = await params
  const { returnTo } = await searchParams
  const destino = rutaInterna(locale, returnTo) ?? `/${locale}/select-role`

  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'app/aceptar-terminos/page')
  if (!user) redirect(`/${locale}/login`)

  const faltan = await oNoLeido(acusesQueFaltan(supabase, user.id), 'aceptar-terminos')
  if (faltan !== null && faltan.length === 0) redirect(destino)

  const t = await getTranslations('auth.aceptar_terminos')
  return (
    <AuthShell locale={locale}>
      <Card className="w-full max-w-md shadow-lg" data-testid="aceptar-terminos">
        <CardHeader>
          <CardTitle className="text-center">{t('title')}</CardTitle>
          <CardDescription className="text-center">{t('description')}</CardDescription>
        </CardHeader>
        <CardContent>
          {faltan === null ? (
            <p role="alert" className="text-destructive text-sm">
              {t('errors.no_leido')}
            </p>
          ) : (
            <AceptarTerminosForm locale={locale} faltan={faltan} destino={destino} />
          )}
        </CardContent>
      </Card>
    </AuthShell>
  )
}
