import { ChevronLeftIcon, FileSignatureIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { Card, CardContent } from '@/components/ui/card'
import { rolDelPersonalDelAula } from '@/features/aulas/lib/tarjetas-del-aula'
import { getAulaById } from '@/features/aulas/queries/get-aulas'
import {
  EstadoFirmaBadge,
  TipoAutorizacionBadge,
} from '@/features/autorizaciones/components/EstadoFirmaBadge'
import { getAutorizacionesDelAula } from '@/features/autorizaciones/queries/get-autorizaciones-del-aula'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { EmptyState } from '@/shared/components/EmptyState'

interface PageProps {
  params: Promise<{ id: string; locale: string }>
}

/**
 * Las autorizaciones de UN aula (2026-12-18): todo lo que afecta a un niño de esta aula, venga del niño, del aula o
 * del centro, y las recogidas de esos niños; de cada una, quién de esta aula ha firmado y quién no. La consulta trae
 * solo eso (`leerAutorizacionesDelAula`), con la sesión: la RLS de siempre decide qué ve cada uno.
 */
export default async function TeacherAulaAutorizacionesPage({ params }: PageProps) {
  const { id, locale } = await params
  const t = await getTranslations('autorizaciones')
  const tAula = await getTranslations('teacher.aula')

  const aula = await getAulaById(id)
  if (!aula) notFound()
  const rol = rolDelPersonalDelAula(await contextoEnCentro(aula.centro_id))
  if (!rol) redirect(`/${locale}/forbidden`)
  const autorizaciones = await getAutorizacionesDelAula(id, aula.centro_id)

  return (
    <div className="space-y-6">
      <Link
        href={`/${locale}/teacher/aula/${id}`}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium"
      >
        <ChevronLeftIcon className="size-4" />
        {aula.nombre}
      </Link>
      <header className="space-y-1">
        <h1 className="text-h1 text-foreground">{t('title')}</h1>
        <p className="text-muted-foreground text-sm">{tAula('autorizaciones.subtitle')}</p>
      </header>
      {autorizaciones.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={<FileSignatureIcon strokeWidth={1.75} />}
              title={tAula('autorizaciones.vacio')}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3" data-testid="autorizaciones-del-aula">
          {autorizaciones.map((a) => (
            <Card key={a.id}>
              <CardContent className="space-y-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`/${locale}/teacher/autorizaciones/${a.id}`}
                    className="text-foreground font-semibold hover:underline"
                  >
                    {a.titulo}
                  </Link>
                  <TipoAutorizacionBadge tipo={a.tipo} />
                </div>
                <ul className="divide-border divide-y rounded-lg border">
                  {a.roster.map((r) => (
                    <li
                      key={r.nino_id}
                      className="flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <span>{r.nino_nombre}</span>
                      <EstadoFirmaBadge estado={r.estado} />
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
