import { CalendarDaysIcon } from 'lucide-react'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ActivarCursoButton } from '@/features/cursos/components/ActivarCursoButton'
import { NuevoCursoDialog } from '@/features/cursos/components/NuevoCursoDialog'
import { hrefPasarDeCurso } from '@/features/cursos/lib/pasar-de-curso'
import { getCursosPorCentro } from '@/features/cursos/queries/get-cursos'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { EmptyState } from '@/shared/components/EmptyState'

type CursoEstado = 'planificado' | 'activo' | 'cerrado'

const estadoVariant: Record<CursoEstado, 'success' | 'info' | 'secondary'> = {
  activo: 'success',
  planificado: 'info',
  cerrado: 'secondary',
}

interface PageProps {
  params: Promise<{ locale: string }>
}

export default async function AdminCursosPage({ params }: PageProps) {
  const { locale } = await params
  const t = await getTranslations('admin.cursos')
  const { centroId } = await requireContextoCentro(locale)
  const cursos = await getCursosPorCentro(centroId)
  // «Activar» solo activa el primer curso de un centro. Con uno activo, cambiar de curso es pasar
  // de curso: se dice y se lleva ahí con ese curso (decisión del 2026-12-16; `activarCurso` lo
  // comprueba también, y la base no deja sacar un curso de activo por otro camino).
  const hayActivo = cursos.some((c) => c.estado === 'activo')

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-h1 text-foreground">{t('title')}</h1>
        <NuevoCursoDialog centroId={centroId} />
      </header>
      {cursos.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarDaysIcon strokeWidth={1.75} />} title={t('empty')} />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('fields.nombre')}</TableHead>
                <TableHead>{t('fields.fechas')}</TableHead>
                <TableHead>{t('fields.estado')}</TableHead>
                <TableHead className="text-right">{t('fields.acciones')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cursos.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.nombre}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {c.fecha_inicio} → {c.fecha_fin}
                  </TableCell>
                  <TableCell>
                    <Badge variant={estadoVariant[c.estado as CursoEstado] ?? 'outline'}>
                      {t(`estados.${c.estado}`)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {c.estado !== 'activo' && c.estado !== 'cerrado' ? (
                      hayActivo ? (
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-muted-foreground text-xs">
                            {t('cambiar_es_pasar_de_curso')}
                          </span>
                          <Link
                            href={hrefPasarDeCurso(locale, c.id)}
                            className={buttonVariants({ size: 'sm', variant: 'outline' })}
                          >
                            {t('ir_a_pasar_de_curso')}
                          </Link>
                        </div>
                      ) : (
                        <ActivarCursoButton cursoId={c.id} />
                      )
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}
