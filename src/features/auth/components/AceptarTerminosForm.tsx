'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import type { ConsentTipo } from '@/shared/lib/consent-versions'
import { safeTranslateError } from '@/shared/lib/safe-translate'

import { aceptarTerminos } from '../actions/aceptar-terminos'

/** Las casillas de lo que le falta a la cuenta, en blanco: las marca quien entra, nadie por ella. */
export function AceptarTerminosForm({
  locale,
  faltan,
  destino,
}: {
  locale: string
  faltan: ConsentTipo[]
  destino: string
}) {
  const t = useTranslations()
  const router = useRouter()
  const [terminos, setTerminos] = useState(false)
  const [privacidad, setPrivacidad] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const pideTerminos = faltan.includes('terminos')
  const pidePrivacidad = faltan.includes('privacidad')
  const completo = (!pideTerminos || terminos) && (!pidePrivacidad || privacidad)

  function enviar() {
    setErrorKey(null)
    startTransition(async () => {
      const r = await aceptarTerminos({ terminos, privacidad })
      if (!r.success) {
        setErrorKey(r.error)
        router.refresh()
        return
      }
      router.replace(destino)
    })
  }

  const casilla = (
    id: string,
    marcada: boolean,
    cambiar: (v: boolean) => void,
    texto: string,
    href: string
  ) => (
    <div className="flex flex-row items-start space-x-3">
      <Checkbox
        id={id}
        data-testid={id}
        checked={marcada}
        onCheckedChange={(v) => cambiar(v === true)}
      />
      <label htmlFor={id} className="text-sm">
        {texto}
      </label>
      <Link
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary text-sm underline"
      >
        {t('auth.invitation.fields.leer')}
      </Link>
    </div>
  )

  return (
    <div className="space-y-4">
      {pideTerminos &&
        casilla(
          'acuse-terminos',
          terminos,
          setTerminos,
          t('auth.invitation.fields.terms'),
          `/${locale}/terms`
        )}
      {pidePrivacidad &&
        casilla(
          'acuse-privacidad',
          privacidad,
          setPrivacidad,
          t('auth.invitation.fields.privacy'),
          `/${locale}/privacy`
        )}
      {errorKey && (
        <p role="alert" className="text-destructive text-sm">
          {safeTranslateError(t, errorKey)}
        </p>
      )}
      <Button
        className="w-full"
        disabled={!completo || pending}
        onClick={enviar}
        data-testid="acuse-enviar"
      >
        {t('auth.aceptar_terminos.submit')}
      </Button>
    </div>
  )
}
