'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { asignarConcepto } from '../actions/asignar-concepto'
import { desasignarConcepto } from '../actions/desasignar-concepto'
import type {
  ConceptoCatalogo,
  CantidadesAsignadas,
  ImportesPropios as Importes,
} from '../queries/get-asignacion-permanente'
import { ImportesPropios } from './ImportesPropios'
import type { Database } from '@/types/db'

/** Un concepto que la directora asigna A MANO a un niño (`aplicacion = 'manual'`). */
export interface ConceptoAsignable {
  id: string
  nombre: string
  tipo_concepto: Database['public']['Enums']['tipo_concepto']
}

// F-4-2: asignación PERMANENTE de conceptos por niño (sin mes, sin modalidad — la
// periodicidad es del concepto). MVP viable; la UX completa del panel es F-4-4.
type EstadoAsignacion = 'no_asignado' | 'asignado'

interface Props {
  centroId: string
  ninoId: string
  ninoNombre: string
  conceptos: ConceptoAsignable[]
  /** Todos los conceptos asignados al niño, también los automáticos. */
  conceptosAsignados: string[]
  /** PR-6: catálogo activo y los importes propios del niño. */
  catalogo: ConceptoCatalogo[]
  importesPropios: Importes
  cantidades: CantidadesAsignadas
}

export function ConfigurarModalidadDialog({
  centroId,
  ninoId,
  ninoNombre,
  conceptos,
  conceptosAsignados,
  catalogo,
  importesPropios,
  cantidades,
}: Props) {
  const t = useTranslations('admin.cuotas')
  const tErrors = useTranslations()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  // Estado local para reflejar el cambio sin cerrar el diálogo.
  const [valores, setValores] = useState<Record<string, EstadoAsignacion>>(() =>
    Object.fromEntries(
      conceptos.map((c) => [c.id, conceptosAsignados.includes(c.id) ? 'asignado' : 'no_asignado'])
    )
  )

  const opciones: EstadoAsignacion[] = ['no_asignado', 'asignado']

  // Lo asignado AHORA: lo que trajo la página, con los cambios hechos en el diálogo.
  const asignadosAhora = new Set(conceptosAsignados)
  for (const [id, estado] of Object.entries(valores)) {
    if (estado === 'asignado') asignadosAhora.add(id)
    else asignadosAhora.delete(id)
  }

  function cambiar(conceptoId: string, estado: EstadoAsignacion) {
    const previo = valores[conceptoId] ?? 'no_asignado'
    setValores((v) => ({ ...v, [conceptoId]: estado }))
    startTransition(async () => {
      const r =
        estado === 'asignado'
          ? await asignarConcepto(centroId, ninoId, conceptoId)
          : await desasignarConcepto(centroId, ninoId, conceptoId)
      if (!r.success) {
        setValores((v) => ({ ...v, [conceptoId]: previo })) // revertir
        toast.error(tErrors(r.error))
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            {t('configurar')}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>{t('asignar_title', { nombre: ninoNombre })}</DialogTitle>
        </DialogHeader>
        {conceptos.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('sin_conceptos_manuales')}</p>
        ) : (
          <ul className="space-y-2" aria-busy={pending}>
            {conceptos.map((c) => {
              const items = opciones.map((o) => ({
                value: o,
                label: t(`estado_asignacion.${o}`),
              }))
              return (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <span className="text-sm">{c.nombre}</span>
                  <Select
                    items={items}
                    value={valores[c.id] ?? 'no_asignado'}
                    onValueChange={(v) => cambiar(c.id, v as EstadoAsignacion)}
                  >
                    <SelectTrigger size="sm" className="w-36" aria-label={t('fields.conceptos')}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {items.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </li>
              )
            })}
          </ul>
        )}
        <ImportesPropios
          centroId={centroId}
          destino={{ ninoId, familiaId: null }}
          asignados={[...asignadosAhora]}
          catalogo={catalogo}
          importes={importesPropios}
          cantidades={cantidades}
        />
        <div className="flex justify-end pt-2">
          <Button type="button" onClick={() => setOpen(false)}>
            {t('cerrar')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
