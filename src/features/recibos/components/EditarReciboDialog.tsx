'use client'

import { useState, useTransition } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { eurosACentimos, formatEuros } from '@/shared/lib/format-money'

import {
  anadirLineaRecibo,
  borrarLineaRecibo,
  crearReciboConLineaManual,
  editarLineaRecibo,
} from '../actions/lineas-recibo'
import type { LineaPanel } from '../lib/panel-familia'

/**
 * Dónde va a parar la línea. R-3 (A1) añade el segundo caso: la familia que sale «Sin
 * cargos» no tiene recibo al que colgarla, porque el motor descarta el que se queda vacío;
 * la carcasa se crea en el mismo gesto de escribir la primera línea.
 */
export type DestinoLinea =
  | { tipo: 'recibo'; reciboId: string }
  | { tipo: 'familia'; familiaId: string; anio: number; mes: number }

interface Props {
  destino: DestinoLinea
  lineas: LineaPanel[]
  hijos: Array<{ ninoId: string; nombre: string }>
}

// F-4-4 · R-3: edición de líneas de un recibo en BORRADOR. Desde R-2 lo que se escribe a
// mano queda marcado `origen='manual'` y el motor ya NO lo pisa al regenerar; el aviso del
// diálogo lo dice así (antes avisaba justo de lo contrario, que era cierto entonces).
export function EditarReciboDialog({ destino, lineas, hijos }: Props) {
  const t = useTranslations('recibos_panel')
  const tErrors = useTranslations()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  // Formulario de nueva línea.
  const [desc, setDesc] = useState('')
  // En blanco: la cantidad la teclea Dirección (2026-12-03, la forma (d); antes salía «1» y la columna lo
  // rellenaba si no llegaba). Vacía no pasa: `Number('')` es 0.
  const [cantidad, setCantidad] = useState('')
  const [importe, setImporte] = useState('')
  const [ninoId, setNinoId] = useState<string>('')

  // Censo C (2026-11-26): la línea guardada con el total sin recalcular se dice, no se pinta como un ok.
  function feedback(
    r: { success: boolean; error?: string; data?: { aviso?: string } | void },
    okMsg: string
  ) {
    if (!r.success) toast.error(tErrors(r.error!))
    else if (r.data && r.data.aviso) toast.warning(tErrors(r.data.aviso))
    else toast.success(t(okMsg))
  }

  function anadir() {
    const cant = Number(cantidad)
    const euros = Number(importe.replace(',', '.'))
    if (!desc.trim() || !Number.isInteger(cant) || cant < 1 || Number.isNaN(euros)) {
      toast.error(t('errors.linea_invalida'))
      return
    }
    startTransition(async () => {
      const comun = {
        descripcion: desc.trim(),
        cantidad: cant,
        precioUnitarioCentimos: eurosACentimos(euros),
        ninoId: ninoId || null,
      }
      const r =
        destino.tipo === 'recibo'
          ? await anadirLineaRecibo({ reciboId: destino.reciboId, ...comun })
          : await crearReciboConLineaManual({
              familiaId: destino.familiaId,
              anio: destino.anio,
              mes: destino.mes,
              ...comun,
            })
      feedback(r, 'linea_anadida')
      if (r.success) {
        setDesc('')
        setCantidad('')
        setImporte('')
        setNinoId('')
      }
    })
  }

  // PR-14: quitar la línea de una devolución arrastrada la deja otra vez sin resolver; se avisa.
  // PR-1c: lo mismo con el saldo a favor de un cheque, que vuelve a quedar pendiente.
  function borrar(linea: LineaPanel) {
    if (linea.esArrastre && !window.confirm(t('quitar_arrastre_confirm'))) return
    if (linea.esSobrante && !window.confirm(t('quitar_sobrante_confirm'))) return
    startTransition(async () => {
      const r = await borrarLineaRecibo({ lineaId: linea.id })
      feedback(
        r,
        linea.esArrastre
          ? 'arrastre_quitado'
          : linea.esSobrante
            ? 'sobrante_quitado'
            : 'linea_borrada'
      )
    })
  }

  const ninoItems = [
    { value: '', label: t('linea_familiar') },
    ...hijos.map((h) => ({ value: h.ninoId, label: h.nombre })),
  ]

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm" variant="outline">
            {destino.tipo === 'recibo' ? t('editar') : t('anadir_linea')}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>
            {destino.tipo === 'recibo' ? t('editar_title') : t('anadir_linea_title')}
          </DialogTitle>
        </DialogHeader>

        <p className="text-muted-foreground text-xs">
          {destino.tipo === 'recibo' ? t('editar_aviso') : t('anadir_linea_aviso')}
        </p>

        <div className="space-y-2">
          {lineas.length === 0 && (
            <p className="text-muted-foreground text-sm">{t('sin_lineas')}</p>
          )}
          {lineas.map((l) => (
            <LineaEditable key={l.id} linea={l} disabled={pending} onBorrar={() => borrar(l)} />
          ))}
        </div>

        <div className="border-border space-y-2 border-t pt-3">
          <p className="text-sm font-medium">{t('anadir_linea')}</p>
          <div className="grid grid-cols-[1fr_auto_auto] gap-2">
            <Input
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder={t('fields.descripcion')}
              maxLength={200}
              aria-label={t('fields.descripcion')}
            />
            <Input
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              inputMode="numeric"
              className="w-20"
              placeholder={t('fields.cantidad')}
              aria-label={t('fields.cantidad')}
              data-testid="linea-cantidad"
            />
            <Input
              value={importe}
              onChange={(e) => setImporte(e.target.value)}
              inputMode="decimal"
              placeholder={t('fields.importe')}
              className="w-28"
              aria-label={t('fields.importe')}
            />
          </div>
          <div className="flex items-center gap-2">
            <Select items={ninoItems} value={ninoId} onValueChange={(v) => setNinoId(v ?? '')}>
              <SelectTrigger size="sm" className="w-56" aria-label={t('fields.atribuir')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ninoItems.map((item) => (
                  <SelectItem key={item.value || 'fam'} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" disabled={pending} onClick={anadir}>
              {t('anadir')}
            </Button>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('cerrar')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function LineaEditable({
  linea,
  disabled,
  onBorrar,
}: {
  linea: LineaPanel
  disabled: boolean
  onBorrar: () => void
}) {
  const t = useTranslations('recibos_panel')
  const tErrors = useTranslations()
  const locale = useLocale()
  const [editando, setEditando] = useState(false)
  const [desc, setDesc] = useState(linea.descripcion)
  const [cantidad, setCantidad] = useState(String(linea.cantidad))
  const [importe, setImporte] = useState(
    String(linea.precioUnitarioCentimos / 100).replace('.', ',')
  )
  const [pending, startTransition] = useTransition()

  function guardar() {
    const cant = Number(cantidad)
    const euros = Number(importe.replace(',', '.'))
    if (!desc.trim() || !Number.isInteger(cant) || cant < 1 || Number.isNaN(euros)) {
      toast.error(t('errors.linea_invalida'))
      return
    }
    startTransition(async () => {
      const r = await editarLineaRecibo({
        lineaId: linea.id,
        descripcion: desc.trim(),
        cantidad: cant,
        precioUnitarioCentimos: eurosACentimos(euros),
      })
      if (r.success) {
        toast.success(t('linea_editada'))
        setEditando(false)
      } else {
        toast.error(tErrors(r.error))
      }
    })
  }

  if (editando) {
    return (
      <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2">
        <Input value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={200} />
        <Input
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
          className="w-16"
          inputMode="numeric"
        />
        <Input
          value={importe}
          onChange={(e) => setImporte(e.target.value)}
          className="w-24"
          inputMode="decimal"
        />
        <Button size="sm" disabled={pending} onClick={guardar}>
          {t('guardar')}
        </Button>
      </div>
    )
  }

  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="flex-1 truncate">
        {linea.ninoNombre ? `${linea.ninoNombre} · ` : ''}
        {linea.descripcion}
        {linea.cantidad > 1 ? ` (×${linea.cantidad})` : ''}
        {/* Sin esta marca no hay forma de saber qué sobrevive a un recálculo y qué no. */}
        {linea.esArrastre ? (
          <Badge variant="warm" className="ml-2 align-middle">
            {t('linea_arrastre')}
          </Badge>
        ) : linea.esSobrante ? (
          <Badge variant="warm" className="ml-2 align-middle">
            {t('linea_sobrante')}
          </Badge>
        ) : (
          linea.origen === 'manual' && (
            <Badge variant="warm" className="ml-2 align-middle">
              {t('linea_manual')}
            </Badge>
          )
        )}
      </span>
      <span className="tabular-nums">{formatEuros(linea.importeCentimos, locale)}</span>
      {/* PR-14 y PR-1c: su importe es la deuda de la devolución, o el saldo de la familia; no se
          edita, solo se quita. */}
      {!linea.esArrastre && !linea.esSobrante && (
        <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setEditando(true)}>
          {t('editar')}
        </Button>
      )}
      <Button size="sm" variant="ghost" disabled={disabled} onClick={onBorrar}>
        {t('quitar')}
      </Button>
    </div>
  )
}
