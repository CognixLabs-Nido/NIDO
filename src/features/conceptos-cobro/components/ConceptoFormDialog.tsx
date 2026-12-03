'use client'

import { type ReactElement, useState, useTransition } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { centimosAEuros } from '@/shared/lib/format-money'

import { actualizarConcepto } from '../actions/actualizar-concepto'
import { crearConcepto } from '../actions/crear-concepto'
import { TarifasAnioEditor } from './TarifasAnioEditor'
import type { TarifaAnioItem } from '../queries/get-tarifas-concepto-anio'
import {
  admiteServicio,
  AMBITOS,
  APLICACIONES,
  conceptoCobroSchema,
  SERVICIOS_DIARIOS,
  TIPOS_CONCEPTO,
  TIPOS_VALOR,
  type ConceptoCobroInput,
} from '../schemas/concepto-cobro'
import type { ConceptoCobroListItem } from '../queries/get-conceptos-cobro'

// Valor del Select para «sin servicio» (un Select no admite null).
const SIN_SERVICIO = 'ninguno'

interface Props {
  centroId: string
  /** Si viene, el diálogo edita ese concepto; si no, crea uno nuevo. */
  concepto?: ConceptoCobroListItem
  /** Catálogo del centro (para el selector de concepto base de un descuento). */
  conceptos: ConceptoCobroListItem[]
  /** B1-2: años de nacimiento presentes en el centro (para el editor de tarifas por año). */
  aniosNacimientoCentro: number[]
  /** B1-2: tarifas por año ya guardadas de ESTE concepto (vacío al crear). */
  tarifasConcepto: TarifaAnioItem[]
  trigger: ReactElement
}

export function ConceptoFormDialog({
  centroId,
  concepto,
  conceptos,
  aniosNacimientoCentro,
  tarifasConcepto,
  trigger,
}: Props) {
  const t = useTranslations('admin.cuotas')
  const tErrors = useTranslations()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const esEdicion = concepto != null

  const form = useForm<ConceptoCobroInput>({
    resolver: zodResolver(conceptoCobroSchema),
    defaultValues: {
      nombre: concepto?.nombre ?? '',
      // Al crear, en blanco: lo elige Dirección (2026-12-03, la forma (d); antes salían «cobro», «fijo»,
      // «mensual», «por niño» y «manual» elegidos, y la columna los rellenaba si no llegaban). Al editar, lo
      // guardado.
      signo: concepto ? (concepto.signo === -1 ? -1 : 1) : undefined,
      tipo_valor: (concepto?.tipo_valor as 'fijo' | 'porcentaje' | undefined) ?? undefined,
      tipo_concepto: concepto?.tipo_concepto ?? undefined,
      ambito: (concepto?.ambito as 'nino' | 'familia' | undefined) ?? undefined,
      aplicacion: (concepto?.aplicacion as 'automatico' | 'manual' | undefined) ?? undefined,
      importe_euros:
        concepto?.importe_centimos != null ? centimosAEuros(concepto.importe_centimos) : null,
      porcentaje: concepto?.porcentaje_bp != null ? concepto.porcentaje_bp / 100 : null,
      servicio: concepto?.servicio ?? null,
      concepto_base_id: concepto?.concepto_base_id ?? null,
      activo: concepto?.activo ?? true,
      tarifa_por_anio_nacimiento: concepto?.tarifa_por_anio_nacimiento ?? false,
    },
  })

  const signo = useWatch({ control: form.control, name: 'signo' })
  const tipoValor = useWatch({ control: form.control, name: 'tipo_valor' })
  const tipoConcepto = useWatch({ control: form.control, name: 'tipo_concepto' })
  const aplicacion = useWatch({ control: form.control, name: 'aplicacion' })
  const ambito = useWatch({ control: form.control, name: 'ambito' })
  const tarifaPorAnio = useWatch({ control: form.control, name: 'tarifa_por_anio_nacimiento' })
  const esDiario = tipoConcepto === 'diario'
  // PR-4: un mensual de cobro fijo por niño puede ser «de comedor» (opcional); el diario lo exige.
  const mostrarServicio = admiteServicio({
    tipo_concepto: tipoConcepto,
    signo: Number(signo),
    tipo_valor: tipoValor,
    ambito,
  })
  const esPorcentaje = tipoValor === 'porcentaje'
  const esDescuento = Number(signo) === -1
  const esDescuentoPorcentual = esDescuento && esPorcentaje
  // B1-2: el flag solo aplica a conceptos por niño (en familia el motor cae a base).
  const esFamilia = ambito === 'familia'
  const mostrarEditorTarifas = tarifaPorAnio && !esFamilia

  const signoItems = [
    { value: '1', label: t('signos.cobro') },
    { value: '-1', label: t('signos.descuento') },
  ]
  const valorItems = TIPOS_VALOR.map((value) => ({ value, label: t(`valores.${value}`) }))
  const tipoItems = TIPOS_CONCEPTO.map((value) => ({ value, label: t(`tipos.${value}`) }))
  const ambitoItems = AMBITOS.map((value) => ({ value, label: t(`ambitos.${value}`) }))
  const aplicacionItems = APLICACIONES.map((value) => ({
    value,
    label: t(`aplicaciones.${value}`),
  }))
  const servicioItems = [
    // En un mensual el servicio es opcional: «Ninguno» lo deja sin servicio.
    ...(esDiario ? [] : [{ value: SIN_SERVICIO, label: t('servicio_ninguno') }]),
    ...SERVICIOS_DIARIOS.map((value) => ({ value, label: t(`servicios.${value}`) })),
  ]
  // Base: cualquier concepto del centro salvo el que se edita (evita auto-referencia).
  // PR-8: en un descuento fijo la base es opcional (con ella, una familia puede elegir porcentaje).
  const SIN_BASE = 'sin-base'
  const baseItems = [
    ...(esDescuentoPorcentual
      ? []
      : [{ value: SIN_BASE, label: t('fields.concepto_base_ninguna') }]),
    ...conceptos
      .filter((c) => c.id !== concepto?.id)
      .map((c) => ({ value: c.id, label: c.nombre })),
  ]

  function onSubmit(values: ConceptoCobroInput) {
    startTransition(async () => {
      const r = esEdicion
        ? await actualizarConcepto(concepto.id, values)
        : await crearConcepto(centroId, values)
      if (r.success) {
        toast.success(esEdicion ? t('updated') : t('created'))
        if (!esEdicion) form.reset()
        setOpen(false)
      } else {
        toast.error(tErrors(r.error))
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>{esEdicion ? t('editar_title') : t('nuevo_title')}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
            <FormField
              control={form.control}
              name="nombre"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.nombre')}</FormLabel>
                  <FormControl>
                    <Input {...field} maxLength={120} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="signo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.signo')}</FormLabel>
                  <Select
                    items={signoItems}
                    value={field.value == null ? undefined : String(field.value)}
                    onValueChange={(v) => field.onChange(Number(v))}
                  >
                    <FormControl>
                      <SelectTrigger data-testid="concepto-signo">
                        <SelectValue placeholder={t('placeholder_elige')} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {signoItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="tipo_valor"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.tipo_valor')}</FormLabel>
                  <Select
                    items={valorItems}
                    value={field.value ?? undefined}
                    onValueChange={field.onChange}
                  >
                    <FormControl>
                      <SelectTrigger data-testid="concepto-tipo-valor">
                        <SelectValue placeholder={t('placeholder_elige')} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {valorItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {esPorcentaje ? (
              <FormField
                control={form.control}
                name="porcentaje"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.porcentaje')}</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step={0.01}
                        inputMode="decimal"
                        value={field.value == null || Number.isNaN(field.value) ? '' : field.value}
                        onChange={(e) =>
                          field.onChange(e.target.value === '' ? null : Number(e.target.value))
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : (
              <FormField
                control={form.control}
                name="importe_euros"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.importe')}</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step={0.01}
                        inputMode="decimal"
                        value={field.value == null || Number.isNaN(field.value) ? '' : field.value}
                        onChange={(e) =>
                          field.onChange(e.target.value === '' ? null : Number(e.target.value))
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="tipo_concepto"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.tipo')}</FormLabel>
                  <Select
                    items={tipoItems}
                    value={field.value ?? undefined}
                    onValueChange={field.onChange}
                  >
                    <FormControl>
                      <SelectTrigger data-testid="concepto-tipo-concepto">
                        <SelectValue placeholder={t('placeholder_elige')} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {tipoItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {mostrarServicio && (
              <FormField
                control={form.control}
                name="servicio"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {esDiario ? t('fields.servicio') : t('fields.servicio_mensual')}
                    </FormLabel>
                    <Select
                      items={servicioItems}
                      value={field.value ?? (esDiario ? undefined : SIN_SERVICIO)}
                      onValueChange={(v) => field.onChange(v === SIN_SERVICIO ? null : v)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder={t('fields.servicio_placeholder')} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {servicioItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {!esDiario && (
                      <p className="text-muted-foreground text-xs">{t('servicio_mensual_hint')}</p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="ambito"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.ambito')}</FormLabel>
                  <Select
                    items={ambitoItems}
                    value={field.value ?? undefined}
                    onValueChange={field.onChange}
                  >
                    <FormControl>
                      <SelectTrigger data-testid="concepto-ambito">
                        <SelectValue placeholder={t('placeholder_elige')} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {ambitoItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {esDiario ? (
              // Un diario es siempre automático (CHECK `conceptos_cobro_diario_automatico`).
              <div className="space-y-1">
                <p className="text-sm font-medium">{t('fields.aplicacion')}</p>
                <p className="text-muted-foreground text-xs">{t('aplicacion_diario')}</p>
              </div>
            ) : (
              <FormField
                control={form.control}
                name="aplicacion"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.aplicacion')}</FormLabel>
                    <Select
                      items={aplicacionItems}
                      value={field.value ?? undefined}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger data-testid="concepto-aplicacion">
                          <SelectValue placeholder={t('placeholder_elige')} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {aplicacionItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {aplicacion != null && (
                      <p className="text-muted-foreground text-xs">
                        {t(`aplicacion_hint.${aplicacion}`)}
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            {esDescuento && (
              <FormField
                control={form.control}
                name="concepto_base_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.concepto_base')}</FormLabel>
                    <Select
                      items={baseItems}
                      value={field.value ?? (esDescuentoPorcentual ? undefined : SIN_BASE)}
                      onValueChange={(v) => field.onChange(v === SIN_BASE ? null : v)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder={t('fields.concepto_base_placeholder')} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {baseItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {!esDescuentoPorcentual && (
                      <p className="text-muted-foreground text-xs">
                        {t('fields.concepto_base_hint_fijo')}
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="activo"
              render={({ field }) => (
                <FormItem>
                  <label className="flex items-center gap-2 text-sm">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={(c) => field.onChange(c === true)}
                      />
                    </FormControl>
                    {t('fields.activo')}
                  </label>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="tarifa_por_anio_nacimiento"
              render={({ field }) => (
                <FormItem>
                  <label className="flex items-center gap-2 text-sm">
                    <FormControl>
                      <Checkbox
                        checked={esFamilia ? false : field.value}
                        disabled={esFamilia}
                        onCheckedChange={(c) => field.onChange(c === true)}
                      />
                    </FormControl>
                    {t('fields.tarifa_por_anio_nacimiento')}
                  </label>
                  <p className="text-muted-foreground text-xs">
                    {esFamilia ? t('tarifa_anio.hint_familia') : t('tarifa_anio.hint')}
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />

            {mostrarEditorTarifas &&
              (esEdicion ? (
                <TarifasAnioEditor
                  conceptoId={concepto.id}
                  aniosNacimientoCentro={aniosNacimientoCentro}
                  tarifas={tarifasConcepto}
                />
              ) : (
                <p className="text-muted-foreground rounded-md border border-dashed p-3 text-xs">
                  {t('tarifa_anio.guardar_primero')}
                </p>
              ))}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t('cancel')}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? t('saving') : esEdicion ? t('save_edit') : t('save_new')}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
