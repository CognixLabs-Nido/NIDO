'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useRef, useState, useTransition } from 'react'
import { useForm } from 'react-hook-form'
import { CheckCircle2Icon, FileTextIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { safeTranslateError } from '@/shared/lib/safe-translate'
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

import { actualizarNinoFamilia } from '../actions/actualizar-nino-familia'
import { guardarDatosTutor } from '../actions/guardar-datos-tutor'
import {
  CAMPOS_TUTOR_OBLIGATORIOS,
  camposQueFaltanTutor,
  type CampoTutorObligatorio,
} from '../lib/datos-tutor'
import {
  datosTutorFields,
  estadoCivilEnum,
  type EstadoCivil,
  type TipoVinculoLegal,
} from '../schemas/alta-documentos'
import {
  AvisoGuardado,
  CLAVE_SIN_CONEXION,
  CLASE_OBLIGATORIO,
  NotaObligatorios,
  useAvisoGuardado,
} from './AvisoGuardado'
import { SubirDocumentoPdf, type SubirDocumentoHandle } from './SubirDocumentoPdf'
import type { DireccionInicial } from './PasoMenor'

const ESTADO_CIVIL_OPCIONES: EstadoCivil[] = [
  'casados',
  'separados',
  'divorciados',
  'pareja_de_hecho',
  'soltero',
  'viudo',
]

export interface DatosTutorInicial {
  email: string | null
  nombre_completo: string | null
  direccion_calle: string | null
  direccion_numero: string | null
  direccion_cp: string | null
  direccion_ciudad: string | null
  dni_url: string | null
  // Fase 6 (`20270118120000`).
  telefono: string | null
  fecha_nacimiento: string | null
  dni_numero: string | null
  estudios: string | null
  empresa: string | null
  /** Se pudieron leer sus datos personales. Si no, el paso lo dice y no ofrece guardar. */
  legibles: boolean
  /** Es el otro tutor y ya tiene su cuenta: sus datos los gestiona él. */
  gestionaElOtro: boolean
}

const tutorFormObject = z.object({
  email: z.string().email('alta.documentos.errors.email').max(255).optional().nullable(),
  nombre_completo: z
    .string()
    .min(2, 'alta.documentos.errors.nombre')
    .max(120)
    .optional()
    .nullable(),
  direccion_calle: z.string().max(200).optional().nullable(),
  direccion_numero: z.string().max(20).optional().nullable(),
  direccion_cp: z.string().max(12).optional().nullable(),
  direccion_ciudad: z.string().max(120).optional().nullable(),
  ...datosTutorFields,
  estado_civil_familia: estadoCivilEnum.optional().nullable(),
})
// Decisión del 2026-12-21: no se avanza sin lo que el cierre exige, y se señala el CAMPO. La regla es la
// del gate (`camposQueFaltanTutor`, espejo de `privado.tutor_completo`); el PDF del DNI va aparte.
const tutorFormSchema = tutorFormObject.superRefine((v, ctx) => {
  for (const campo of camposQueFaltanTutor(v, { conPdf: false }))
    ctx.addIssue({ code: 'custom', path: [campo], message: 'alta.obligatorios.campo' })
})
type TutorFormInput = z.infer<typeof tutorFormSchema>

interface Props {
  locale: string
  ninoId: string
  tipoVinculo: TipoVinculoLegal
  inicial: DatosTutorInicial | null
  estadoCivilInicial: EstadoCivil | null
  /** Solo el tutor 1 captura el estado civil de la familia (1 valor por familia). */
  mostrarEstadoCivil: boolean
  /** El email del tutor 1 es el de su cuenta → read-only. El del tutor 2 es editable. */
  emailReadonly: boolean
  /** El tutor 2 es OPCIONAL: se puede saltar sin guardar. */
  opcional: boolean
  /**
   * U-3: estos datos YA vienen de la familia (2.º hijo con tutor existente). El paso se
   * presenta como RESUMEN de solo lectura y se avanza sin reescribir nada. No bloquea: con
   * "Editar" se abre el mismo formulario de siempre (una mudanza o un DNI nuevo se corrigen
   * aquí y el cambio, al ser perfil COMPARTIDO, vale para todos los hermanos).
   */
  yaResuelto?: boolean
  /** PR-4d: dirección tecleada del niño (elevada al contenedor) para el botón de copia. */
  direccionNino: DireccionInicial | null
  onNext: () => void
  onBack: () => void
}

/**
 * Pasos 4 y 5 del alta (G-1) — datos del tutor 1 (principal) y del tutor 2 (secundario,
 * OPCIONAL y sin cuenta). Un submit: `guardarDatosTutor` (upsert de `familia_tutores`) y, solo
 * para el tutor 1, `actualizarNinoFamilia` con `estado_civil_familia` (1 valor por familia,
 * decisión F). El DNI (2 caras → PDF) lo sube `SubirDocumentoPdf` a su ruta. El tutor 2 se
 * salta limpio con "No hay segundo tutor" (avanza sin escribir nada).
 */
export function PasoTutor({
  locale,
  ninoId,
  tipoVinculo,
  inicial,
  estadoCivilInicial,
  mostrarEstadoCivil,
  emailReadonly,
  opcional,
  yaResuelto = false,
  direccionNino,
  onNext,
  onBack,
}: Props) {
  const t = useTranslations('alta')
  const tDoc = useTranslations('alta.documentos')
  const tErrors = useTranslations()
  const [pending, startTransition] = useTransition()
  // U-3: arranca en resumen si los datos vienen de la familia; "Editar" abre el formulario.
  const [editando, setEditando] = useState(false)

  // PR-4d: ¿el niño tiene alguna dirección tecleada? Si no, el botón de copia se deshabilita.
  const hayDireccionNino = Boolean(
    direccionNino?.direccion_calle ||
    direccionNino?.direccion_numero ||
    direccionNino?.direccion_cp ||
    direccionNino?.direccion_ciudad
  )

  const form = useForm<TutorFormInput>({
    resolver: zodResolver(tutorFormSchema),
    defaultValues: {
      email: inicial?.email ?? '',
      nombre_completo: inicial?.nombre_completo ?? '',
      direccion_calle: inicial?.direccion_calle ?? '',
      direccion_numero: inicial?.direccion_numero ?? '',
      direccion_cp: inicial?.direccion_cp ?? '',
      direccion_ciudad: inicial?.direccion_ciudad ?? '',
      telefono: inicial?.telefono ?? '',
      fecha_nacimiento: inicial?.fecha_nacimiento ?? '',
      dni_numero: inicial?.dni_numero ?? '',
      estudios: inicial?.estudios ?? '',
      empresa: inicial?.empresa ?? '',
      estado_civil_familia: estadoCivilInicial,
    },
  })

  // Copia la dirección del niño a los campos del tutor, que quedan EDITABLES (setValue no
  // los bloquea). No afecta al niño ni al otro tutor: cada form es independiente.
  function copiarDireccionNino() {
    if (!direccionNino) return
    form.setValue('direccion_calle', direccionNino.direccion_calle ?? '', { shouldDirty: true })
    form.setValue('direccion_numero', direccionNino.direccion_numero ?? '', { shouldDirty: true })
    form.setValue('direccion_cp', direccionNino.direccion_cp ?? '', { shouldDirty: true })
    form.setValue('direccion_ciudad', direccionNino.direccion_ciudad ?? '', { shouldDirty: true })
  }

  // Decisión del 2026-12-21: «Siguiente» guarda lo de esta pantalla y no avanza sin lo que el cierre
  // exige; un guardado que falla se queda escrito y va a Sentry. Hasta entonces todo era opcional aquí
  // y solo el último paso decía «falta el tutor», sin decir qué.
  const dniRef = useRef<SubirDocumentoHandle>(null)
  const [errorDni, setErrorDni] = useState<string | null>(null)
  const aviso = useAvisoGuardado(tipoVinculo === 'tutor_legal_principal' ? 'tutor1' : 'tutor2')

  /**
   * «Siguiente» guarda SIEMPRE lo de esta pantalla y avanza solo con lo que el cierre exige (decisión del
   * 2026-12-21). Lo que no se guarda: un dato con la forma mal (la base lo rechazaría; se señala) y un segundo
   * tutor en blanco, que crearía una fila que el cierre exigiría completa.
   */
  async function siguiente() {
    aviso.limpiar()
    const formOk = await form.trigger(undefined, { shouldFocus: true })
    const values = form.getValues()
    const formaOk = tutorFormObject.safeParse(values).success
    const enBlanco =
      opcional &&
      inicial === null &&
      camposQueFaltanTutor(values, { conPdf: false }).length === CAMPOS_TUTOR_OBLIGATORIOS.length &&
      !values.direccion_numero?.trim() &&
      !values.estudios?.trim() &&
      !values.empresa?.trim()
    // Sin el handle (un doble en un test) cuenta lo que ya estaba subido.
    const dni = dniRef.current
    startTransition(async () => {
      try {
        let r: Awaited<ReturnType<typeof guardarDatosTutor>> | null = null
        if (formaOk && !enBlanco) {
          r = await guardarDatosTutor({
            nino_id: ninoId,
            tipo_vinculo: tipoVinculo,
            email: values.email || null,
            nombre_completo: values.nombre_completo || null,
            direccion_calle: values.direccion_calle || null,
            direccion_numero: values.direccion_numero || null,
            direccion_cp: values.direccion_cp || null,
            direccion_ciudad: values.direccion_ciudad || null,
            telefono: values.telefono || null,
            fecha_nacimiento: values.fecha_nacimiento || null,
            dni_numero: values.dni_numero || null,
            estudios: values.estudios || null,
            empresa: values.empresa || null,
          })
          if (!r.success) {
            aviso.fallo('datos', r.error)
            return
          }
          if (mostrarEstadoCivil && values.estado_civil_familia) {
            const ec = await actualizarNinoFamilia({
              nino_id: ninoId,
              estado_civil_familia: values.estado_civil_familia,
            })
            if (!ec.success) {
              aviso.fallo('estado_civil', ec.error)
              return
            }
          }
        }
        const subida = dni ? await dni.subirPendiente() : ({ ok: true } as const)
        if (!subida.ok && subida.tipo === 'fallo') {
          aviso.fallo('dni', subida.clave)
          return
        }
        const hayDni = dni ? dni.tieneDocumento() : Boolean(inicial?.dni_url)
        setErrorDni(!subida.ok ? subida.clave : hayDni ? null : 'alta.obligatorios.documento')
        const enCola = r?.success === true && r.data.pendienteValidacion === true
        if (!formOk || !subida.ok || !hayDni) {
          // Lo guardado se dice, sin llamar «guardado» a lo que espera en la cola (decisión J).
          if (r?.success)
            toast.success(enCola ? t('validacion.enviado') : t('obligatorios.guardado_parcial'))
          aviso.falta()
          return
        }
        toast.success(enCola ? t('validacion.enviado') : t('tutor.guardado'))
        onNext()
      } catch {
        aviso.fallo('excepcion', CLAVE_SIN_CONEXION)
      }
    })
  }

  /** El asterisco sale de la misma regla que el cierre, no de una lista aparte. */
  const marca = (campo: CampoTutorObligatorio) =>
    (CAMPOS_TUTOR_OBLIGATORIOS as readonly string[]).includes(campo) ? CLASE_OBLIGATORIO : undefined

  // Lo heredado de la familia se enseña como resumen solo si está COMPLETO: si le falta algo que el
  // cierre exige, se abre el formulario con el campo señalado (decisión del 2026-12-21).
  const heredadoCompleto =
    !!inicial &&
    camposQueFaltanTutor({ ...inicial, dni_documento_path: inicial.dni_url }).length === 0
  // Un segundo tutor ya guardado lo exige el cierre entero: «No hay segundo tutor» ya no vale.
  const puedeSaltar = opcional && inicial === null

  // Fase 6: sin poder leer sus datos personales no hay formulario. Un formulario en blanco diría «no
  // hay nada guardado» y, al guardar, pisaría lo que hay. Si es el otro tutor con su cuenta, los
  // gestiona él; si no, la lectura falló y se puede volver a intentar.
  if (inicial && !inicial.legibles) {
    return (
      <div className="space-y-4">
        <div
          role="status"
          data-testid="tutor-no-legible"
          className="border-border bg-muted/40 rounded-lg border p-4 text-sm"
        >
          {inicial.gestionaElOtro ? t('tutor.gestiona_el_otro') : t('tutor.no_legible')}
        </div>
        <div className="flex justify-between border-t pt-4">
          <Button type="button" variant="outline" onClick={onBack}>
            {t('wizard.atras')}
          </Button>
          <Button type="button" onClick={onNext}>
            {t('wizard.siguiente')}
          </Button>
        </div>
      </div>
    )
  }

  // U-3 — datos heredados de la familia: resumen de solo lectura, sin re-pedir nada. Se avanza
  // con "Continuar" (no escribe en BD: los datos YA están y el gate los da por satisfechos).
  if (yaResuelto && !editando && heredadoCompleto) {
    const direccion = [
      [inicial?.direccion_calle, inicial?.direccion_numero].filter(Boolean).join(' '),
      [inicial?.direccion_cp, inicial?.direccion_ciudad].filter(Boolean).join(' '),
    ]
      .filter((l) => l.length > 0)
      .join(' · ')

    return (
      <div className="space-y-4">
        <div className="border-success-200 bg-success-50 flex items-start gap-3 rounded-lg border p-4 text-sm">
          <CheckCircle2Icon className="text-success-700 mt-0.5 size-5 shrink-0" aria-hidden />
          <div className="space-y-1">
            <p className="text-success-800 font-semibold">{t('familia_existente.tutor_titulo')}</p>
            <p className="text-foreground font-medium">{inicial?.nombre_completo}</p>
            {inicial?.email && <p className="text-muted-foreground">{inicial.email}</p>}
            {direccion && <p className="text-muted-foreground">{direccion}</p>}
            {inicial?.dni_url && (
              <a
                href={inicial.dni_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary inline-flex items-center gap-1 underline"
              >
                <FileTextIcon className="size-4" aria-hidden />
                {tDoc('dni_titulo')}
              </a>
            )}
            <p className="text-muted-foreground text-xs">{t('familia_existente.tutor_nota')}</p>
          </div>
        </div>
        <div className="flex justify-between border-t pt-4">
          <Button type="button" variant="outline" onClick={onBack}>
            {t('wizard.atras')}
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditando(true)}>
              {t('familia_existente.editar')}
            </Button>
            <Button type="button" onClick={onNext}>
              {t('wizard.siguiente')}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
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
        <FormField
          control={form.control}
          name="nombre_completo"
          render={({ field }) => (
            <FormItem>
              <FormLabel className={marca('nombre_completo')}>{t('tutor.nombre')}</FormLabel>
              <FormControl>
                <Input {...field} value={field.value ?? ''} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel className={marca('email')}>{t('tutor.email')}</FormLabel>
              <FormControl>
                <Input
                  type="email"
                  {...field}
                  value={field.value ?? ''}
                  readOnly={emailReadonly}
                  disabled={emailReadonly}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="telefono"
          render={({ field }) => (
            <FormItem>
              <FormLabel className={marca('telefono')}>{t('tutor.telefono')}</FormLabel>
              <FormControl>
                <Input type="tel" {...field} value={field.value ?? ''} autoComplete="tel" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="fecha_nacimiento"
          render={({ field }) => (
            <FormItem>
              <FormLabel className={marca('fecha_nacimiento')}>
                {t('tutor.fecha_nacimiento')}
              </FormLabel>
              <FormControl>
                <Input type="date" {...field} value={field.value ?? ''} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="dni_numero"
          render={({ field }) => (
            <FormItem>
              <FormLabel className={marca('dni_numero')}>{t('tutor.dni_numero')}</FormLabel>
              <FormControl>
                <Input type="text" {...field} value={field.value ?? ''} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <h3 className="text-sm font-semibold">{t('menor.direccion_titulo')}</h3>
          {/* PR-4d: copia la dirección del niño (editable tras copiar). Deshabilitado si el
              niño aún no tiene dirección tecleada → no rompe. */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={copiarDireccionNino}
            disabled={!hayDireccionNino}
          >
            {t('tutor.misma_direccion')}
          </Button>
        </div>
        <FormField
          control={form.control}
          name="direccion_calle"
          render={({ field }) => (
            <FormItem>
              <FormLabel className={marca('direccion_calle')}>
                {t('menor.direccion_calle')}
              </FormLabel>
              <FormControl>
                <Input {...field} value={field.value ?? ''} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="grid grid-cols-2 gap-3">
          <FormField
            control={form.control}
            name="direccion_numero"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('menor.direccion_numero')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="direccion_cp"
            render={({ field }) => (
              <FormItem>
                <FormLabel className={marca('direccion_cp')}>{t('menor.direccion_cp')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormField
          control={form.control}
          name="direccion_ciudad"
          render={({ field }) => (
            <FormItem>
              <FormLabel className={marca('direccion_ciudad')}>
                {t('menor.direccion_ciudad')}
              </FormLabel>
              <FormControl>
                <Input {...field} value={field.value ?? ''} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="space-y-3 border-t pt-4">
          <p className="text-muted-foreground text-xs">{t('tutor.voluntarios_nota')}</p>
          <FormField
            control={form.control}
            name="estudios"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('tutor.estudios')}</FormLabel>
                <FormControl>
                  <Input type="text" {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="empresa"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('tutor.empresa')}</FormLabel>
                <FormControl>
                  <Input type="text" {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {mostrarEstadoCivil && (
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
        )}

        {/* DNI (2 caras → PDF) */}
        <div className="border-t pt-4">
          <SubirDocumentoPdf
            locale={locale}
            ninoId={ninoId}
            endpoint="dni"
            extraFields={{ tipo_vinculo: tipoVinculo }}
            initialUrl={inicial?.dni_url ?? null}
            titulo={tDoc('dni_titulo')}
            ayuda={tDoc('dni_ayuda')}
            obligatorio
            error={errorDni ? safeTranslateError(tErrors, errorDni) : null}
            onFallo={(r) =>
              r.tipo === 'dato' ? setErrorDni(r.clave) : aviso.fallo('dni_boton', r.clave)
            }
            ref={dniRef}
          />
        </div>

        {opcional && !puedeSaltar && (
          <p className="text-muted-foreground text-xs" data-testid="tutor2-guardado">
            {t('obligatorios.tutor2_guardado')}
          </p>
        )}
        <AvisoGuardado aviso={aviso.aviso} />
        <div className="flex justify-between border-t pt-4">
          <Button type="button" variant="outline" onClick={onBack} disabled={pending}>
            {t('wizard.atras')}
          </Button>
          <div className="flex gap-2">
            {puedeSaltar && (
              <Button type="button" variant="ghost" onClick={onNext} disabled={pending}>
                {t('tutor.sin_segundo')}
              </Button>
            )}
            <Button type="submit" disabled={pending}>
              {pending ? t('wizard.guardando') : t('wizard.guardar_siguiente')}
            </Button>
          </div>
        </div>
      </form>
    </Form>
  )
}
