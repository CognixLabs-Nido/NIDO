import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { ClockIcon } from 'lucide-react'

import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AuthShell } from '@/shared/components/AuthShell'

interface PageProps {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ motivo?: string }>
}

export default async function InvitationExpiredPage({ params, searchParams }: PageProps) {
  const { locale } = await params
  const { motivo } = await searchParams
  // 2026-12-17: una invitación ACEPTADA no es «un enlace que ya no vale»: dice lo que pasa.
  if (motivo === 'aceptada') return <Aceptada locale={locale} />
  const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? ''
  return <Content locale={locale} contactEmail={contactEmail} />
}

function Aceptada({ locale }: { locale: string }) {
  const t = useTranslations('auth.invitation')
  return (
    <AuthShell locale={locale}>
      <Card className="w-full max-w-md shadow-lg" data-testid="invitacion-aceptada">
        <CardHeader>
          <CardTitle className="text-center">{t('aceptada.title')}</CardTitle>
          <CardDescription className="text-center">{t('aceptada.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Link
            href={`/${locale}/login`}
            className={buttonVariants({ className: 'h-11 w-full text-base' })}
          >
            {t('invalid.go_to_login')}
          </Link>
          <Link
            href={`/${locale}/forgot-password`}
            className={buttonVariants({ variant: 'outline', className: 'h-11 w-full text-base' })}
          >
            {t('forgot_password_hint')}
          </Link>
        </CardContent>
      </Card>
    </AuthShell>
  )
}

function Content({ locale, contactEmail }: { locale: string; contactEmail: string }) {
  const t = useTranslations('auth.invitation.invalid')
  return (
    <AuthShell locale={locale}>
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader>
          <div className="bg-accent-warm-100 text-accent-warm-700 mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full">
            <ClockIcon className="size-6" />
          </div>
          <CardTitle className="text-center">{t('title')}</CardTitle>
          <CardDescription className="text-center">{t('description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Link
            href={`/${locale}/login`}
            className={buttonVariants({ className: 'h-11 w-full text-base' })}
          >
            {t('go_to_login')}
          </Link>
          {contactEmail && (
            <a
              href={`mailto:${contactEmail}`}
              className={buttonVariants({
                variant: 'outline',
                className: 'h-11 w-full text-base',
              })}
            >
              {t('contact')}
            </a>
          )}
        </CardContent>
      </Card>
    </AuthShell>
  )
}
