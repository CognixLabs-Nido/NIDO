'use client'

import { useTransition } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'

import { resolverAvisoPlataforma } from '../actions/resolver-aviso'
import { TIPOS_AVISO_PLATAFORMA } from '../lib/avisos-tipos'
import type { AvisoPlataforma } from '../queries/get-avisos-plataforma'

/**
 * Los avisos abiertos de la plataforma (decisión de Jose del 2026-12-03): lo que antes solo iba a Sentry y
 * solo puede resolver quien opera. Cada uno dice qué pasó, cuántas veces y qué hacer; «Resuelto» lo cierra.
 * `null` = no se pudo leer: se dice, nunca «no hay avisos».
 */
export function AvisosPlataforma({ avisos }: { avisos: AvisoPlataforma[] | null }) {
  const t = useTranslations('plataforma.avisos')
  return (
    <section className="space-y-3" aria-labelledby="avisos-plataforma">
      <h2 id="avisos-plataforma" className="text-h3 text-foreground">
        {t('titulo')}
      </h2>
      {avisos === null ? (
        <p role="alert" className="text-destructive text-sm">
          {t('error_carga')}
        </p>
      ) : avisos.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('vacio')}</p>
      ) : (
        <ul className="space-y-2" data-testid="avisos-plataforma">
          {avisos.map((a) => (
            <AvisoFila key={a.id} aviso={a} />
          ))}
        </ul>
      )}
    </section>
  )
}

function AvisoFila({ aviso }: { aviso: AvisoPlataforma }) {
  const t = useTranslations('plataforma.avisos')
  const tErrors = useTranslations()
  const format = useFormatter()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const conocido = (TIPOS_AVISO_PLATAFORMA as readonly string[]).includes(aviso.tipo)

  function resolver() {
    startTransition(async () => {
      const r = await resolverAvisoPlataforma(aviso.id)
      if (!r.success) {
        toast.error(tErrors(r.error))
        return
      }
      toast.success(t('resuelto'))
      router.refresh()
    })
  }

  return (
    <li className="bg-card space-y-1 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="text-foreground font-medium">
            {conocido ? t(`tipos.${aviso.tipo}.titulo`) : aviso.tipo}
          </p>
          {conocido && (
            <p className="text-muted-foreground text-xs">{t(`tipos.${aviso.tipo}.que_hacer`)}</p>
          )}
        </div>
        <Button size="sm" variant="outline" disabled={pending} onClick={resolver}>
          {t('marcar_resuelto')}
        </Button>
      </div>
      <p className="font-mono text-xs break-all">
        {aviso.clave} · {aviso.detalle}
      </p>
      <p className="text-muted-foreground text-xs">
        {t('veces', {
          n: aviso.veces,
          ultimo: format.dateTime(new Date(aviso.ultimoEn), {
            dateStyle: 'short',
            timeStyle: 'short',
            timeZone: 'Europe/Madrid',
          }),
        })}
      </p>
    </li>
  )
}
