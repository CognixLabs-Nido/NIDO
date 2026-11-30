'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { borrarCuentaAMedias, terminarCuentaAMedias } from '@/features/auth/actions/cuenta-a-medias'
import {
  reenviarInvitacionProfe,
  revocarInvitacionProfe,
} from '@/features/auth/actions/invitar-profe'
import type { InvitacionProfePendiente } from '@/features/auth/queries/get-invitaciones-profe'

interface Props {
  locale: string
  invitaciones: InvitacionProfePendiente[]
  /** La lectura de las altas a medias falló: se dice, y la lista no se enseña como limpia. */
  aMediasSinComprobar: boolean
}

/**
 * F11-C-1 — lista de invitaciones de profe PENDIENTES con reenviar/revocar. El
 * reenvío refresca expiración y reenvía el email; la revocación cancela la
 * invitación (acción del admin, distinta del rechazo del invitado).
 *
 * Una invitación cuya alta se quedó a medias lo dice, con lo que Dirección puede hacer: terminarla si la
 * aceptación de términos y privacidad de la profe ya está guardada, o borrar la cuenta para que acepte de
 * cero. Si terminar falla, se ofrece también borrar. Las dos acciones vuelven a comprobarlo todo.
 */
export function InvitacionesProfeList({
  locale,
  invitaciones: initial,
  aMediasSinComprobar,
}: Props) {
  const t = useTranslations('admin.personal.pendientes')
  const tMedias = useTranslations('admin.personal.a_medias')
  const tTipos = useTranslations('admin.personal.tipo_personal')
  const tErrors = useTranslations()
  const format = useFormatter()
  const router = useRouter()
  const [invitaciones, setInvitaciones] = useState(initial)
  const [pending, startTransition] = useTransition()
  // Las altas a medias cuyo «terminar» falló: a esas se les ofrece también borrar.
  const [sinTerminar, setSinTerminar] = useState<Set<string>>(new Set())

  function terminar(inv: InvitacionProfePendiente, usuarioId: string) {
    startTransition(async () => {
      const r = await terminarCuentaAMedias(inv.id, usuarioId)
      if (!r.success) {
        setSinTerminar((prev) => new Set(prev).add(inv.id))
        toast.error(tErrors(r.error))
        return
      }
      setInvitaciones((prev) => prev.filter((i) => i.id !== inv.id))
      toast.success(tMedias('terminada'))
      router.refresh()
    })
  }

  function borrar(inv: InvitacionProfePendiente, usuarioId: string) {
    startTransition(async () => {
      const r = await borrarCuentaAMedias(inv.id, usuarioId)
      if (!r.success) {
        toast.error(tErrors(r.error))
        return
      }
      setInvitaciones((prev) => prev.map((i) => (i.id === inv.id ? { ...i, a_medias: null } : i)))
      toast.success(tMedias(r.data.caducada ? 'borrada_caducada' : 'borrada'))
      router.refresh()
    })
  }

  function reenviar(id: string) {
    startTransition(async () => {
      const r = await reenviarInvitacionProfe(id, locale)
      if (!r.success) {
        toast.error(tErrors(r.error))
        return
      }
      toast.success(t('reenviada'))
      router.refresh()
    })
  }

  function revocar(id: string) {
    startTransition(async () => {
      const r = await revocarInvitacionProfe(id)
      if (!r.success) {
        toast.error(tErrors(r.error))
        return
      }
      setInvitaciones((prev) => prev.filter((i) => i.id !== id))
      toast.info(t('revocada'))
      router.refresh()
    })
  }

  const aviso = aMediasSinComprobar ? (
    <p className="text-destructive text-sm" data-testid="a-medias-sin-comprobar">
      {tMedias('sin_comprobar')}
    </p>
  ) : null

  if (invitaciones.length === 0) {
    return (
      <div className="space-y-3">
        {aviso}
        <p className="text-muted-foreground text-sm">{t('empty')}</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {aviso}
      {invitaciones.map((inv) => {
        const caducada = inv.caducada
        return (
          <Card key={inv.id}>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0 space-y-0.5">
                <p className="text-foreground truncate font-medium">
                  {inv.nombre_completo ?? inv.email}
                </p>
                <p className="text-muted-foreground truncate text-sm">{inv.email}</p>
                <p className="text-muted-foreground text-sm">
                  {inv.aula_nombre ?? '—'}
                  {inv.tipo_personal_aula ? ` · ${tTipos(inv.tipo_personal_aula)}` : ''}
                </p>
                <p
                  className={
                    caducada ? 'text-destructive text-sm' : 'text-muted-foreground text-sm'
                  }
                >
                  {caducada
                    ? t('caducada')
                    : t('expira', {
                        fecha: format.dateTime(new Date(inv.expires_at), { dateStyle: 'medium' }),
                      })}
                </p>
              </div>
              {inv.a_medias && (
                <AMedias
                  texto={tMedias(
                    !inv.a_medias.aceptacion_guardada
                      ? 'sin_aceptacion'
                      : sinTerminar.has(inv.id)
                        ? 'tras_fallo'
                        : 'con_aceptacion'
                  )}
                  terminarLabel={tMedias('terminar')}
                  borrarLabel={tMedias('borrar')}
                  aceptacionGuardada={inv.a_medias.aceptacion_guardada}
                  fallo={sinTerminar.has(inv.id)}
                  pending={pending}
                  onTerminar={() => terminar(inv, inv.a_medias!.usuario_id)}
                  onBorrar={() => borrar(inv, inv.a_medias!.usuario_id)}
                />
              )}
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => reenviar(inv.id)} disabled={pending}>
                  {t('reenviar')}
                </Button>
                <Button variant="outline" onClick={() => revocar(inv.id)} disabled={pending}>
                  {t('revocar')}
                </Button>
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

function AMedias({
  texto,
  terminarLabel,
  borrarLabel,
  aceptacionGuardada,
  fallo,
  pending,
  onTerminar,
  onBorrar,
}: {
  texto: string
  terminarLabel: string
  borrarLabel: string
  aceptacionGuardada: boolean
  fallo: boolean
  pending: boolean
  onTerminar: () => void
  onBorrar: () => void
}) {
  return (
    <div className="w-full space-y-2" data-testid="a-medias">
      <p className="text-foreground text-sm">{texto}</p>
      <div className="flex flex-wrap gap-2">
        {aceptacionGuardada && (
          <Button onClick={onTerminar} disabled={pending}>
            {terminarLabel}
          </Button>
        )}
        {(!aceptacionGuardada || fallo) && (
          <Button variant="outline" onClick={onBorrar} disabled={pending}>
            {borrarLabel}
          </Button>
        )}
      </div>
    </div>
  )
}
