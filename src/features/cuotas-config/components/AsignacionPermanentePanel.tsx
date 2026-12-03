'use client'

import { useMemo, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { FiltroClaseYNombre } from '@/shared/components/FiltroClaseYNombre'
import { clasesDe, filtrarNinos } from '@/shared/lib/filtrar-ninos'

import { proponerAsignaciones } from '../actions/proponer-asignaciones'
import { reproponerAsignaciones } from '../actions/reproponer-asignaciones'
import type { AsignacionPermanente } from '../queries/get-asignacion-permanente'
import { ConfigurarModalidadDialog } from './ConfigurarModalidadDialog'
import { FamiliaConceptosDialog } from './FamiliaConceptosDialog'

interface Props {
  centroId: string
  data: AsignacionPermanente
  /** La clase de cada niño (filtro por aula de la lista de alumnos). */
  aulaPorNino: Record<string, string | null>
}

// F-4-4: asignación PERMANENTE (sin mes, sin método) de conceptos por ALUMNO y por FAMILIA.
// Botón para sembrar las asignaciones automáticas (proponer_asignaciones).
export function AsignacionPermanentePanel({ centroId, data, aulaPorNino }: Props) {
  const t = useTranslations('admin.cuotas')
  const tErrors = useTranslations()
  const [pending, startTransition] = useTransition()
  const [reproponerOpen, setReproponerOpen] = useState(false)
  const [aula, setAula] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const alumnos = useMemo(
    () => data.alumnos.map((a) => ({ ...a, aula: aulaPorNino[a.ninoId] ?? null })),
    [data.alumnos, aulaPorNino]
  )
  const clases = useMemo(() => clasesDe(alumnos), [alumnos])
  const visibles = filtrarNinos(alumnos, aula, texto)

  function proponer() {
    startTransition(async () => {
      const r = await proponerAsignaciones(centroId)
      if (r.success) toast.success(t('proponer_ok', { n: r.data.propuestas }))
      else toast.error(tErrors(r.error))
    })
  }

  function reproponer() {
    startTransition(async () => {
      const r = await reproponerAsignaciones(centroId)
      if (r.success) {
        toast.success(
          t('reproponer_ok', { revividas: r.data.revividas, sembradas: r.data.sembradas })
        )
        setReproponerOpen(false)
      } else {
        toast.error(tErrors(r.error))
      }
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">{t('asignacion_permanente_desc')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" disabled={pending} onClick={proponer}>
            {t('proponer')}
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => setReproponerOpen(true)}>
            {t('reproponer')}
          </Button>
        </div>
      </div>

      <Dialog open={reproponerOpen} onOpenChange={setReproponerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('reproponer')}</DialogTitle>
            <DialogDescription>{t('reproponer_confirm')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setReproponerOpen(false)}>
              {t('reproponer_cancelar')}
            </Button>
            <Button disabled={pending} onClick={reproponer}>
              {t('reproponer_confirmar')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Conceptos por ALUMNO */}
      <section className="space-y-2">
        <h2 className="text-base font-semibold">{t('seccion_alumnos')}</h2>
        {data.alumnos.length === 0 ? (
          <Card className="text-muted-foreground p-6 text-center text-sm">{t('sin_ninos')}</Card>
        ) : (
          <Card className="space-y-3 overflow-hidden p-4">
            <FiltroClaseYNombre
              clases={clases}
              aula={aula}
              onAula={setAula}
              texto={texto}
              onTexto={setTexto}
            />
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('fields.nino')}</TableHead>
                    <TableHead>{t('col_familia')}</TableHead>
                    <TableHead className="text-right">{t('fields.conceptos')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibles.map((a) => {
                    return (
                      <TableRow key={a.ninoId}>
                        <TableCell className="font-medium">{a.nombre}</TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {a.familiaEtiqueta}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-2">
                            <span className="text-muted-foreground text-xs">
                              {t('conceptos_asignados', { n: a.conceptosAsignados.length })}
                              {Object.keys(a.importesPropios).length > 0 &&
                                ` · ${t('importe_propio.n_fila', { n: Object.keys(a.importesPropios).length })}`}
                            </span>
                            <ConfigurarModalidadDialog
                              centroId={centroId}
                              ninoId={a.ninoId}
                              ninoNombre={a.nombre}
                              conceptos={data.conceptosNino}
                              conceptosAsignados={a.conceptosAsignados}
                              catalogo={data.catalogo}
                              importesPropios={a.importesPropios}
                              cantidades={a.cantidades}
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
            {visibles.length === 0 && (
              <p className="text-muted-foreground text-sm">
                {tErrors('common.filtro_ninos.sin_resultados')}
              </p>
            )}
          </Card>
        )}
      </section>

      {/* Conceptos por FAMILIA */}
      <section className="space-y-2">
        <h2 className="text-base font-semibold">{t('seccion_familias')}</h2>
        <p className="text-muted-foreground text-xs">{t('seccion_familias_desc')}</p>
        {data.familias.length === 0 ? (
          <Card className="text-muted-foreground p-6 text-center text-sm">{t('sin_familias')}</Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('col_familia')}</TableHead>
                    <TableHead className="text-right">{t('fields.conceptos')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.familias.map((f) => (
                    <TableRow key={f.familiaId}>
                      <TableCell>
                        <div className="font-medium">{f.etiqueta}</div>
                        {f.tutores.length > 0 && (
                          <div className="text-muted-foreground text-xs">
                            {f.tutores.join(' · ')}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-2">
                          <span className="text-muted-foreground text-xs">
                            {t('conceptos_asignados', { n: f.conceptosAsignados.length })}
                            {Object.keys(f.importesPropios).length > 0 &&
                              ` · ${t('importe_propio.n_fila', { n: Object.keys(f.importesPropios).length })}`}
                          </span>
                          <FamiliaConceptosDialog
                            centroId={centroId}
                            familiaId={f.familiaId}
                            familiaEtiqueta={f.etiqueta}
                            conceptos={data.conceptosFamilia}
                            conceptosAsignados={f.conceptosAsignados}
                            catalogo={data.catalogo}
                            importesPropios={f.importesPropios}
                            cantidades={f.cantidades}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}
      </section>
    </div>
  )
}
