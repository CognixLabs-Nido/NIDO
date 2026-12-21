'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useRef, useState, useTransition } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { actualizarNinoTutor } from '@/features/ninos/actions/actualizar-nino-tutor'
import { COMO_NOS_CONOCIO, familiaNinoObject, reglasNinoTutor } from '@/features/ninos/schemas/nino'
import { safeTranslateError } from '@/shared/lib/safe-translate'

import { actualizarNinoFamilia } from '../actions/actualizar-nino-familia'
import { estadoCivilEnum, type EstadoCivil } from '../schemas/alta-documentos'
import {
  AvisoGuardado,
  CLAVE_SIN_CONEXION,
  CLASE_OBLIGATORIO,
  NotaObligatorios,
  useAvisoGuardado,
} from './AvisoGuardado'
import { SubirDocumentoPdf, type SubirDocumentoHandle } from './SubirDocumentoPdf'

import type { IdentidadInicial } from '../lib/tipos'

const ESTADO_CIVIL_OPCIONES: EstadoCivil[] = [
  'casados',
  'separados',
  'divorciados',
  'pareja_de_hecho',
  'soltero',
  'viudo',
]

/** Lo de la familia (una parte entera, `familiaNinoObject`, con sus reglas) y el estado civil. */
const familiaFormSchema = familiaNinoObject
  .extend({ estado_civil_familia: estadoCivilEnum.optional().nullable() })
  .superRefine(reglasNinoTutor)
type FamiliaFormInput = z.infer<typeof familiaFormSchema>

interface Props {
  locale: string
  ninoId: string
  identidadInicial: IdentidadInicial
  /** Fase 5b: «cómo nos has conocido», solo a familias nuevas en el centro (lo decide la página). */
  mostrarComoNosConocio: boolean
  estadoCivilInicial: EstadoCivil | null
  libroFamiliaUrl: string | null
  onNext: () => void
  onBack: () => void
}

function comoInicial(v: string | null): (typeof COMO_NOS_CONOCIO)[number] | '' {
  return (COMO_NOS_CONOCIO as readonly string[]).includes(v ?? '')
    ? (v as (typeof COMO_NOS_CONOCIO)[number])
    : ''
}

/** Un `<input type="number">` da texto: vacío → sin valor (el esquema lo pide), si no, número. */
function aNumero(v: string): number | undefined {
  return v === '' ? undefined : Number(v)
}

/**
 * Paso 5 del alta — **Familia** (decisión del 2026-12-21, el orden de las pantallas): los hermanos, el
 * estado civil, el libro de familia, las observaciones y «cómo nos conociste». Hasta entonces los
 * hermanos, el libro, las observaciones y «cómo nos conociste» iban en «Datos del menor», y el estado
 * civil en la pantalla del tutor 1.
 *
 * «Siguiente» guarda lo de esta pantalla (el punto 7): lo de la familia por `actualizarNinoTutor`, con
 * solo esa parte y entera; el estado civil por `actualizarNinoFamilia`; y el libro de familia elegido. No
 * avanza sin lo que el cierre exige de aquí (los hermanos y el libro de familia), señalando el campo.
 */
export function PasoFamilia({
  locale,
  ninoId,
  identidadInicial,
  mostrarComoNosConocio,
  estadoCivilInicial,
  libroFamiliaUrl,
  onNext,
  onBack,
}: Props) {
  const t = useTranslations('alta')
  const tDoc = useTranslations('alta.documentos')
  const tErrors = useTranslations()
  const [pending, startSiguiente] = useTransition()
  const aviso = useAvisoGuardado('familia')
  const libroRef = useRef<SubirDocumentoHandle>(null)
  const [errorLibro, setErrorLibro] = useState<string | null>(null)

  const form = useForm<FamiliaFormInput>({
    resolver: zodResolver(familiaFormSchema),
    defaultValues: {
      hermanos_total: identidadInicial.hermanos_total ?? undefined,
      hermanos_lugar: identidadInicial.hermanos_lugar ?? undefined,
      observaciones_familia: identidadInicial.observaciones_familia ?? '',
      como_nos_conocio: comoInicial(identidadInicial.como_nos_conocio),
      como_nos_conocio_otro: identidadInicial.como_nos_conocio_otro ?? '',
      estado_civil_familia: estadoCivilInicial,
    },
  })

  async function siguiente() {
    aviso.limpiar()
    const formOk = await form.trigger(undefined, { shouldFocus: true })
    const values = form.getValues()
    // Sin el handle (un doble en un test) cuenta lo que ya estaba subido.
    const libro = libroRef.current

    startSiguiente(async () => {
      try {
        let guardadoAlgo = false
        let enCola = false
        // El estado civil se guarda solo, como antes en la pantalla del tutor 1: vacío no se manda.
        if (values.estado_civil_familia) {
          const ec = await actualizarNinoFamilia({
            nino_id: ninoId,
            estado_civil_familia: values.estado_civil_familia,
          })
          if (!ec.success) {
            aviso.fallo('estado_civil', ec.error)
            return
          }
          guardadoAlgo = true
          enCola = ec.data.pendienteValidacion === true
        }
        const subida = libro ? await libro.subirPendiente() : ({ ok: true } as const)
        if (!subida.ok) {
          if (subida.tipo === 'dato') setErrorLibro(subida.clave)
          else {
            aviso.fallo('libro_familia', subida.clave)
            return
          }
        }
        const hayLibro = libro ? libro.tieneDocumento() : Boolean(libroFamiliaUrl)
        if (subida.ok) setErrorLibro(hayLibro ? null : 'alta.obligatorios.documento')

        // Lo de la familia, solo entero: la acción valida la parte entera, y la base también.
        if (formOk) {
          const r = await actualizarNinoTutor({
            nino_id: ninoId,
            hermanos_total: values.hermanos_total,
            hermanos_lugar: values.hermanos_lugar,
            observaciones_familia: values.observaciones_familia ?? '',
            // Sin la pregunta en pantalla, NULL: lo guardado se queda como está.
            como_nos_conocio: mostrarComoNosConocio ? (values.como_nos_conocio ?? '') : null,
            como_nos_conocio_otro: mostrarComoNosConocio
              ? (values.como_nos_conocio_otro ?? '')
              : null,
          })
          if (!r.success) {
            aviso.fallo('familia', r.error)
            return
          }
          guardadoAlgo = true
        }

        if (!formOk || !hayLibro || !subida.ok) {
          // Lo guardado se dice, sin llamar «guardado» a lo que espera en la cola.
          if (guardadoAlgo)
            toast.success(enCola ? t('validacion.enviado') : t('obligatorios.guardado_parcial'))
          aviso.falta()
          return
        }
        toast.success(enCola ? t('validacion.enviado') : t('identidad.guardado'))
        onNext()
      } catch {
        aviso.fallo('excepcion', CLAVE_SIN_CONEXION)
      }
    })
  }

  const comoItems = COMO_NOS_CONOCIO.map((c) => ({
    value: c,
    label: t(`menor.como_nos_conocio_opciones.${c}`),
  }))
  const comoElegido = form.watch('como_nos_conocio')

  return (
    <div className="space-y-6">
      <Form {...form}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void siguiente()
          }}
          className="space-y-3"
          noValidate
        >
          <NotaObligatorios />
          <div className="grid grid-cols-2 gap-3">
            <FormField
              control={form.control}
              name="hermanos_total"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className={CLASE_OBLIGATORIO}>{t('menor.hermanos_total')}</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={1}
                      max={20}
                      value={field.value ?? ''}
                      onChange={(e) => field.onChange(aNumero(e.target.value))}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="hermanos_lugar"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className={CLASE_OBLIGATORIO}>{t('menor.hermanos_lugar')}</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={1}
                      max={20}
                      value={field.value ?? ''}
                      onChange={(e) => field.onChange(aNumero(e.target.value))}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <p className="text-muted-foreground text-xs">{t('menor.hermanos_ayuda')}</p>

          <FormField
            control={form.control}
            name="estado_civil_familia"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('tutor.estado_civil')}</FormLabel>
                <Select onValueChange={field.onChange} value={field.value ?? undefined}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder={t('tutor.estado_civil_placeholder')} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {ESTADO_CIVIL_OPCIONES.map((e) => (
                      <SelectItem key={e} value={e}>
                        {t(`tutor.estado_civil_opciones.${e}`)}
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
            name="observaciones_familia"
            render={({ field }) => (
              <FormItem className="border-t pt-4">
                <FormLabel>{t('menor.observaciones')}</FormLabel>
                {/* Decidido el 2026-11-10: lo médico no va aquí, va en la ficha médica. */}
                <p
                  className="text-muted-foreground text-xs"
                  data-testid="aviso-observaciones-medico"
                >
                  {t('menor.observaciones_aviso')}
                </p>
                <FormControl>
                  <Textarea {...field} value={field.value ?? ''} rows={3} maxLength={1000} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {mostrarComoNosConocio && (
            <>
              <FormField
                control={form.control}
                name="como_nos_conocio"
                render={({ field }) => (
                  <FormItem data-testid="pregunta-como-nos-conocio">
                    <FormLabel>{t('menor.como_nos_conocio')}</FormLabel>
                    <Select
                      items={comoItems}
                      value={field.value || null}
                      onValueChange={(v) => field.onChange(v ?? '')}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder={t('menor.como_nos_conocio_placeholder')} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {comoItems.map((item) => (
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
              {comoElegido === 'otro' && (
                <FormField
                  control={form.control}
                  name="como_nos_conocio_otro"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('menor.como_nos_conocio_otro')}</FormLabel>
                      <FormControl>
                        <Input {...field} value={field.value ?? ''} maxLength={200} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
            </>
          )}
        </form>
      </Form>

      {/* Libro de familia */}
      <section className="space-y-3 border-t pt-4">
        <SubirDocumentoPdf
          locale={locale}
          ninoId={ninoId}
          endpoint="libro-familia"
          initialUrl={libroFamiliaUrl}
          titulo={tDoc('libro_familia_titulo')}
          ayuda={tDoc('libro_familia_ayuda')}
          obligatorio
          error={errorLibro ? safeTranslateError(tErrors, errorLibro) : null}
          onFallo={(r) =>
            r.tipo === 'dato' ? setErrorLibro(r.clave) : aviso.fallo('libro_boton', r.clave)
          }
          ref={libroRef}
        />
      </section>

      <AvisoGuardado aviso={aviso.aviso} />
      <div className="flex justify-between border-t pt-4">
        <Button type="button" variant="outline" onClick={onBack}>
          {t('wizard.atras')}
        </Button>
        <Button type="button" onClick={() => void siguiente()} disabled={pending}>
          {pending ? t('wizard.guardando') : t('wizard.siguiente')}
        </Button>
      </div>
    </div>
  )
}
