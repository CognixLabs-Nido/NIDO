'use client'

import { ArrowLeftIcon, ShieldCheckIcon } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { localeIntl } from '@/shared/lib/locale-intl'

import { registrarSiFalla } from '@/shared/lib/registrar-si-falla'

import { marcarConversacionLeida } from '../actions/marcar-conversacion-leida'
import { useMessagingRealtime } from '../lib/use-messaging-realtime'
import { useScrollAlFondo } from '../lib/use-scroll-al-fondo'
import { PREFIX_ANULADO, type ConversacionAdminFamiliaHeader, type MensajeView } from '../types'

import { IrAlFondoButton } from './IrAlFondoButton'
import { MarcarErroneoButton } from './MarcarErroneoButton'
import { MensajeComposer } from './MensajeComposer'
import { ReabrirConversacionButton } from './ReabrirConversacionButton'

interface Props {
  locale: string
  /** Rol del caller dentro del hilo, NO el rol global. */
  rolEnHilo: 'admin' | 'tutor'
  header: ConversacionAdminFamiliaHeader
  mensajes: MensajeView[]
  /** Si `true`, el wrapper raíz usa `h-full` en lugar de `h-[calc(100dvh-…)]`
   *  para integrarse dentro de un padre acotado (caso: panel derecho del
   *  `AdminDireccionSplitView`). Default `false` mantiene el comportamiento
   *  legacy de la ruta `/messages/conversacion/[id]`. */
  fillParent?: boolean
}

/**
 * Vista del hilo admin ↔ familia (F5.6-A). Equivalente a `ConversacionView`
 * (profe_familia) pero adaptada al hilo Dirección↔familia, que es del centro (20270225120000):
 *
 *  - Header: badge "Dirección" + nombre de la otra parte (Dirección ve el de la familia; la familia,
 *    el de quien abrió el hilo). Indicador estático
 *    "Se cierra el {fecha}" o "Cerrada el {fecha}".
 *  - Composer: deshabilitado si `expires_at <= now()`. La lógica vive en
 *    `MensajeComposer` modo `admin_familia`.
 *  - Reabrir: solo cuando `rolEnHilo === 'admin'` Y caducada. Reabrir es
 *    UPSERT del `expires_at` (no envía mensaje).
 *
 * Marca como leída al montar y tras cada mensaje entrante por Realtime,
 * idéntico al patrón de `ConversacionView`.
 */
export function ConversacionAdminFamiliaView({
  locale,
  rolEnHilo,
  header,
  mensajes,
  fillParent = false,
}: Props) {
  const t = useTranslations('messages.conversacion')
  const tAdmin = useTranslations('messages.admin_familia')
  const tBadge = useTranslations('messages.badge')
  const tEstado = useTranslations('messages.estado')
  const router = useRouter()
  const { containerRef, mostrarBotonIrAlFondo, irAlFondo } = useScrollAlFondo(mensajes.length)

  // Snapshot de `Date.now()` al montar (regla `react-hooks/purity` prohíbe
  // llamadas impuras durante render). Spec: sin countdown, refresh basta.
  const [nowMs] = useState(() => Date.now())
  const expiresAtMs = Date.parse(header.expires_at)
  const caducada = expiresAtMs <= nowMs
  const contrapartNombre = rolEnHilo === 'admin' ? header.tutor_nombre : header.admin_nombre

  // Marcar leída al montar.
  useEffect(() => {
    let cancelled = false
    registrarSiFalla(
      'marcarConversacionLeida',
      marcarConversacionLeida({ conversacion_id: header.id })
    ).then((res) => {
      if (cancelled) return
      if (res?.success) router.refresh()
    })
    return () => {
      cancelled = true
    }
  }, [header.id, router])

  // Realtime: mensaje nuevo en este hilo → marcar leído + refresh. `onChange`
  // memoizado para no rotar la subscripción en cada render del padre.
  const onRealtimeChange = useCallback(
    (table: 'mensajes' | 'anuncios' | 'lectura_conversacion' | 'lectura_anuncio') => {
      if (table === 'mensajes') {
        registrarSiFalla(
          'marcarConversacionLeida',
          marcarConversacionLeida({ conversacion_id: header.id })
        ).then((res) => {
          if (res?.success) router.refresh()
        })
      }
    },
    [header.id, router]
  )
  useMessagingRealtime({
    channel: `messages-conv-${header.id}`,
    conversacionId: header.id,
    onChange: onRealtimeChange,
  })

  function labelForRol(r: MensajeView['autor_rol_label']): string {
    if (r === 'autor') return t('yo')
    if (r === 'admin') return t('rol_admin')
    return t('rol_tutor')
  }

  const fechaCorta = new Intl.DateTimeFormat(localeIntl(locale), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(header.expires_at))

  return (
    <div
      className={cn(
        'flex flex-col',
        // Mismo cálculo que ConversacionView: cabecera móvil + padding del main de /messages.
        fillParent ? 'h-full' : 'h-[calc(100dvh-9.875rem)] md:h-[calc(100dvh-4rem)]'
      )}
      data-testid="conv-admin-familia"
    >
      <header className="bg-background z-[1] -mx-4 shrink-0 border-b px-4 py-3 md:-mx-8 md:px-8">
        <div className="flex items-center gap-3">
          <Link
            href={`/${locale}/messages`}
            aria-label={t('volver')}
            className="text-muted-foreground hover:bg-muted/40 inline-flex h-9 w-9 items-center justify-center rounded-md"
          >
            <ArrowLeftIcon className="size-4" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="gap-1" data-testid="badge-direccion">
                <ShieldCheckIcon className="size-3" />
                {tBadge('direccion')}
              </Badge>
              <h1 className="truncate text-base font-semibold">{contrapartNombre}</h1>
            </div>
            <p
              className={cn('text-xs', caducada ? 'text-warning-700' : 'text-muted-foreground')}
              data-testid="indicador-caducidad"
            >
              {caducada
                ? tAdmin('indicador_cerrada', { fecha: fechaCorta })
                : tAdmin('indicador_activo', { fecha: fechaCorta })}
            </p>
          </div>
          {rolEnHilo === 'admin' && caducada && (
            <ReabrirConversacionButton tutorId={header.tutor_id} centroId={header.centro_id} />
          )}
        </div>
      </header>

      <div
        ref={containerRef}
        className="relative -mx-4 flex-1 overflow-y-auto px-4 md:-mx-8 md:px-8"
        data-testid="conv-admin-familia-scroll"
      >
        <ol role="log" aria-live="polite" className="space-y-3 py-4">
          {mensajes.length === 0 ? (
            <li className="text-muted-foreground py-12 text-center text-sm">{t('sin_mensajes')}</li>
          ) : (
            mensajes.map((m) => {
              const contenidoVisible = m.erroneo
                ? m.contenido.replace(PREFIX_ANULADO, '')
                : m.contenido
              const alignRight = m.es_propio
              return (
                <li key={m.id} className={cn('flex', alignRight ? 'justify-end' : 'justify-start')}>
                  <div className={cn('max-w-[80%] space-y-1', alignRight && 'text-right')}>
                    <div
                      className={cn(
                        'flex items-center gap-2 text-xs',
                        alignRight ? 'justify-end' : 'justify-start'
                      )}
                    >
                      <span className="text-muted-foreground font-medium">
                        {labelForRol(m.autor_rol_label)}
                        {m.autor_rol_label !== 'autor' && (
                          <span className="ml-1 font-normal opacity-70">· {m.autor_nombre}</span>
                        )}
                      </span>
                      <time className="text-muted-foreground" dateTime={m.created_at}>
                        {new Intl.DateTimeFormat(localeIntl(locale), {
                          hour: '2-digit',
                          minute: '2-digit',
                        }).format(new Date(m.created_at))}
                      </time>
                    </div>
                    <div
                      className={cn(
                        'rounded-2xl px-4 py-2 text-sm',
                        alignRight
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-foreground',
                        m.erroneo && 'line-through opacity-60'
                      )}
                    >
                      {m.erroneo && (
                        <Badge
                          variant="outline"
                          className="mr-2 text-[10px]"
                          aria-label={tEstado('anulado')}
                        >
                          {tEstado('anulado')}
                        </Badge>
                      )}
                      <span className="break-words whitespace-pre-wrap">{contenidoVisible}</span>
                    </div>
                    {m.es_propio && !m.erroneo && (
                      <div className="flex justify-end pt-0.5">
                        <MarcarErroneoButton
                          target="mensaje"
                          id={m.id}
                          createdAt={m.created_at}
                          inline
                        />
                      </div>
                    )}
                  </div>
                </li>
              )
            })
          )}
        </ol>
        {mostrarBotonIrAlFondo && <IrAlFondoButton onClick={irAlFondo} />}
      </div>

      <MensajeComposer
        mode="admin_familia"
        conversacionId={header.id}
        expiresAt={header.expires_at}
        locale={locale}
      />
    </div>
  )
}
