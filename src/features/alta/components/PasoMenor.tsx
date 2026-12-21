'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState, useTransition } from 'react'
import { useForm } from 'react-hook-form'
import { useRouter } from 'next/navigation'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { crearImagenAutorizacion } from '@/features/autorizaciones/actions/crear-imagen'
import { FirmarAutorizacionPanel } from '@/features/autorizaciones/components/FirmarAutorizacionPanel'
import { actualizarNinoTutor } from '@/features/ninos/actions/actualizar-nino-tutor'
import { CAMPOS_IDENTIDAD_NINO, identidadNinoObject } from '@/features/ninos/schemas/nino'
import { SubirFotoNino } from '@/features/ninos/components/SubirFotoNino'

import { actualizarNinoFamilia } from '../actions/actualizar-nino-familia'
import {
  RespuestaImagenAlta,
  RespuestaImagenPapel,
  type TutorImagenPapel,
} from './RespuestaImagenAlta'
import {
  AvisoGuardado,
  CLAVE_SIN_CONEXION,
  CLASE_OBLIGATORIO,
  NotaObligatorios,
  useAvisoGuardado,
} from './AvisoGuardado'

import type { RespuestaImagen } from '../lib/respuesta-imagen'
import type { IdentidadInicial, ImagenPanelData } from '../lib/tipos'

export interface DireccionInicial {
  direccion_calle: string | null
  direccion_numero: string | null
  direccion_cp: string | null
  direccion_ciudad: string | null
}

const domicilioFields = {
  direccion_calle: z.string().max(200).optional().nullable(),
  direccion_numero: z.string().max(20).optional().nullable(),
  direccion_cp: z.string().max(12).optional().nullable(),
  direccion_ciudad: z.string().max(120).optional().nullable(),
  direccion_provincia: z.string().max(60).optional().nullable(),
}
/** El domicilio se guarda aunque falte algo de la identidad: va por su propia acción. */
const domicilioSchema = z.object(domicilioFields)

/** La identidad (una parte entera, `identidadNinoObject`) y el domicilio, que se guardan por separado. */
const menorFormSchema = identidadNinoObject.extend(domicilioFields)
type MenorFormInput = z.infer<typeof menorFormSchema>

interface Props {
  locale: string
  ninoId: string
  ninoNombre: string
  identidadInicial: IdentidadInicial
  direccionInicial: DireccionInicial
  fotoInicialUrl: string | null
  imagenPanel: ImagenPanelData | null
  imagenSinPlantilla: boolean
  /**
   * ¿El niño puede salir en fotos? (`existe_consentimiento_imagen`: un «sí» vigente y ningún «no»,
   * desde la 10a-2). Es lo que habilita subir su foto.
   */
  imagenAceptado: boolean
  /** La respuesta de quien hace el alta a la imagen (fase 10, 10a-2): «sí», «no» o ninguna. */
  miRespuestaImagen: RespuestaImagen
  /** Alta en papel (10b-2): los tutores legales con cuenta y su respuesta; `null` si no se leyeron. */
  tutoresImagenPapel?: TutorImagenPapel[] | null
  /** ¿Puede dar el consentimiento de imagen? (tutor legal o modo Dirección). Si no, se oculta
   *  la sección de imagen entera (documento, «Cargar documento» y casilla) y se explica por
   *  qué. Por defecto true. */
  puedeConsentirImagen?: boolean
  currentUserId: string
  currentUserNombre: string
  /** PR-3b-2 · B2: firma PRESENCIAL de la autorización de imagen cuando lo rellena Dirección. */
  modoDireccion?: boolean
  /** PR-4d: eleva la dirección del niño al contenedor para el botón "misma dirección"
   *  de los pasos de tutor (el paso del menor se desmonta al navegar). */
  onDireccionChange: (dir: DireccionInicial) => void
  onNext: () => void
  onBack: () => void
}

/**
 * Paso 3 del alta — **Datos del menor**: la identidad (con el SIP y el DNI), la dirección, la **foto** y
 * la **autorización de imagen** (instancia lazy + firma, como el paso de imagen del flujo previo). La
 * identidad va por `actualizarNinoTutor` (solo su parte) y la dirección por `actualizarNinoFamilia`.
 *
 * Decisión del 2026-12-21 (el punto 7): «Siguiente» guarda lo de esta pantalla y no avanza mientras
 * falte lo que el cierre exige de ella (la identidad de `datos_nino_por_completar` y la respuesta de
 * imagen), señalando el campo. Antes la identidad tenía su propio «Guardar datos» a media página y
 * «Siguiente» no la guardaba.
 *
 * Decisión del mismo día (el orden de las pantallas): hasta entonces esta pantalla llevaba también los
 * pedagógicos y el idioma (ahora `PasoPedagogicos`) y los hermanos, el libro de familia, las
 * observaciones y «cómo nos conociste» (ahora `PasoFamilia`).
 */
export function PasoMenor({
  locale,
  ninoId,
  ninoNombre,
  identidadInicial,
  direccionInicial,
  fotoInicialUrl,
  imagenPanel,
  imagenSinPlantilla,
  imagenAceptado,
  miRespuestaImagen,
  tutoresImagenPapel = null,
  puedeConsentirImagen = true,
  currentUserId,
  currentUserNombre,
  modoDireccion = false,
  onDireccionChange,
  onNext,
  onBack,
}: Props) {
  const t = useTranslations('alta')
  const tNino = useTranslations('admin.ninos')
  const router = useRouter()
  const [pendingImagen, startImagen] = useTransition()
  const [pendingSiguiente, startSiguiente] = useTransition()
  const [imagenOmitida, setImagenOmitida] = useState(false)
  // ¿Puede salir en fotos? Gate de la foto de abajo, y solo de la prop: desde la 10a-2 un «sí»
  // propio no basta (el «no» del otro tutor lo frena), así que tras contestar se refresca la ruta y
  // lo decide el servidor (`existe_consentimiento_imagen`). La firma del documento llega igual, como
  // prop nueva tras su `router.refresh()`.
  const imagenOk = imagenAceptado

  const form = useForm<MenorFormInput>({
    resolver: zodResolver(menorFormSchema),
    defaultValues: {
      nino_id: ninoId,
      nombre: ninoNombre,
      primer_apellido: identidadInicial.primer_apellido ?? '',
      segundo_apellido: identidadInicial.segundo_apellido ?? '',
      fecha_nacimiento: identidadInicial.fecha_nacimiento ?? '',
      sexo: identidadInicial.sexo,
      nacionalidad: identidadInicial.nacionalidad ?? '',
      lugar_nacimiento: identidadInicial.lugar_nacimiento ?? '',
      dni: identidadInicial.dni ?? '',
      sip: identidadInicial.sip ?? '',
      direccion_provincia: identidadInicial.direccion_provincia,
      direccion_calle: direccionInicial.direccion_calle,
      direccion_numero: direccionInicial.direccion_numero,
      direccion_cp: direccionInicial.direccion_cp,
      direccion_ciudad: direccionInicial.direccion_ciudad,
    },
  })

  // PR-4d: sincroniza en vivo la dirección tecleada del niño hacia el contenedor, para que
  // el botón "misma dirección" de los pasos de tutor la lea aunque este paso se desmonte.
  // Solo reacciona a los 4 campos de dirección (no al resto del form).
  useEffect(() => {
    const sub = form.watch((v, { name }) => {
      if (name && !name.startsWith('direccion_')) return
      onDireccionChange({
        direccion_calle: v.direccion_calle ?? null,
        direccion_numero: v.direccion_numero ?? null,
        direccion_cp: v.direccion_cp ?? null,
        direccion_ciudad: v.direccion_ciudad ?? null,
      })
    })
    return () => sub.unsubscribe()
  }, [form, onDireccionChange])

  const aviso = useAvisoGuardado('menor')
  const [errorImagen, setErrorImagen] = useState(false)
  // Contestada aquí, antes de que el refresco traiga la respuesta nueva en las props.
  const [imagenContestadaAhora, setImagenContestadaAhora] = useState(false)

  /**
   * ¿Falta la respuesta de imagen que el cierre va a pedir, y se puede dar aquí? Con la familia, la de
   * quien cierra. En papel, la de alguno de los tutores legales con cuenta; sin ninguno, o sin poder
   * leerlos, no se frena: eso no se arregla en esta pantalla y el cierre lo dice (`tutor_sin_cuenta`).
   */
  function faltaRespuestaImagen(): boolean {
    if (!puedeConsentirImagen || imagenContestadaAhora) return false
    if (modoDireccion)
      return (
        !!tutoresImagenPapel &&
        tutoresImagenPapel.length > 0 &&
        tutoresImagenPapel.every((tu) => tu.respuesta === null)
      )
    return miRespuestaImagen === null
  }

  /**
   * «Siguiente» guarda SIEMPRE lo de esta pantalla y avanza solo con lo que el cierre exige (decisión del
   * 2026-12-21). El domicilio se guarda solo; la identidad, solo entera: la acción la valida entera, y la
   * base también.
   */
  async function siguiente() {
    aviso.limpiar()
    const formOk = await form.trigger(undefined, { shouldFocus: true })
    const values = form.getValues()
    const domicilioValido = domicilioSchema.safeParse(values).success
    const sinImagen = faltaRespuestaImagen()
    setErrorImagen(sinImagen)

    startSiguiente(async () => {
      try {
        let guardadoAlgo = false
        let domicilioEnCola = false
        if (domicilioValido) {
          const dir = await actualizarNinoFamilia({
            nino_id: values.nino_id,
            direccion_calle: values.direccion_calle ?? null,
            direccion_numero: values.direccion_numero ?? null,
            direccion_cp: values.direccion_cp ?? null,
            direccion_ciudad: values.direccion_ciudad ?? null,
            direccion_provincia: values.direccion_provincia ?? null,
          })
          if (!dir.success) {
            aviso.fallo('domicilio', dir.error)
            return
          }
          guardadoAlgo = true
          domicilioEnCola = dir.data.pendienteValidacion === true
        }
        let identidadEnCola = false
        if (formOk) {
          // Solo la parte de la identidad: el idioma y lo de la familia los guardan sus pantallas.
          const identidad = Object.fromEntries(
            CAMPOS_IDENTIDAD_NINO.map((c) => [c, values[c]])
          ) as Pick<MenorFormInput, (typeof CAMPOS_IDENTIDAD_NINO)[number]>
          const ident = await actualizarNinoTutor({
            nino_id: values.nino_id,
            ...identidad,
            dni: values.dni ?? '',
          })
          if (!ident.success) {
            aviso.fallo('identidad', ident.error)
            return
          }
          guardadoAlgo = true
          identidadEnCola = ident.data.pendienteValidacion
        }

        if (!formOk || sinImagen) {
          // Lo guardado se dice, sin llamar «guardado» a lo que espera en la cola.
          if (guardadoAlgo)
            toast.success(
              domicilioEnCola
                ? t('validacion.enviado_domicilio')
                : t('obligatorios.guardado_parcial')
            )
          aviso.falta()
          return
        }
        // Alta ya validada: lo que cambió de la identidad y del domicilio va a la cola de Dirección y
        // no se aplica hasta que lo apruebe; el resto se guardó. El mensaje dice qué pasó con cada
        // parte (puerta de identidad, 2026-11-08), nunca «guardado» de algo que espera.
        toast.success(
          identidadEnCola && domicilioEnCola
            ? t('validacion.enviado_identidad_domicilio')
            : identidadEnCola
              ? t('validacion.enviado_identidad')
              : domicilioEnCola
                ? t('validacion.enviado_domicilio')
                : t('identidad.guardado')
        )
        onNext()
      } catch {
        aviso.fallo('excepcion', CLAVE_SIN_CONEXION)
      }
    })
  }

  function instanciarImagen() {
    startImagen(async () => {
      const r = await crearImagenAutorizacion({ nino_id: ninoId })
      if (!r.success) {
        aviso.fallo('imagen_documento', r.error)
        return
      }
      if (r.data.estado === 'sin_plantilla') {
        setImagenOmitida(true)
        return
      }
      router.refresh()
    })
  }

  function imagenRespondida() {
    setImagenContestadaAhora(true)
    setErrorImagen(false)
    router.refresh()
  }

  const sexoItems = [
    { value: 'F', label: tNino('sexo_opciones.F') },
    { value: 'M', label: tNino('sexo_opciones.M') },
    { value: 'X', label: tNino('sexo_opciones.X') },
    { value: null, label: tNino('sexo_opciones.no_contesta') },
  ]
  const omitirImagen = imagenSinPlantilla || imagenOmitida

  return (
    <div className="space-y-6">
      {/* Filiación + dirección */}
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
          {/* Nombre editable por el tutor (PR-4c-2): la RPC `actualizar_identidad_nino_tutor`
              ya incluye `p_nombre` (COALESCE = preservar). Mismo camino whitelisteado. */}
          <FormField
            control={form.control}
            name="nombre"
            render={({ field }) => (
              <FormItem>
                <FormLabel className={CLASE_OBLIGATORIO}>{tNino('fields.nombre')}</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="primer_apellido"
            render={({ field }) => (
              <FormItem>
                <FormLabel className={CLASE_OBLIGATORIO}>
                  {tNino('fields.primer_apellido')}
                </FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="segundo_apellido"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{tNino('fields.segundo_apellido')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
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
                <FormLabel className={CLASE_OBLIGATORIO}>
                  {tNino('fields.fecha_nacimiento')}
                </FormLabel>
                <FormControl>
                  <Input type="date" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="sexo"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{tNino('fields.sexo')}</FormLabel>
                <Select items={sexoItems} value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder={tNino('fields.sexo_placeholder')} />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {sexoItems.map((item) => (
                      <SelectItem key={String(item.value)} value={item.value}>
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
            name="nacionalidad"
            render={({ field }) => (
              <FormItem>
                <FormLabel className={CLASE_OBLIGATORIO}>{t('menor.nacionalidad')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="lugar_nacimiento"
            render={({ field }) => (
              <FormItem>
                <FormLabel className={CLASE_OBLIGATORIO}>{t('menor.lugar_nacimiento')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="dni"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('menor.dni')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
                </FormControl>
                <p className="text-muted-foreground text-xs">{t('menor.dni_ayuda')}</p>
                <FormMessage />
              </FormItem>
            )}
          />
          {/* Fase 7: la tarjeta sanitaria, obligatoria; vale la de cualquier comunidad o aseguradora. */}
          <FormField
            control={form.control}
            name="sip"
            render={({ field }) => (
              <FormItem>
                <FormLabel className={CLASE_OBLIGATORIO}>{t('menor.sip')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} data-testid="menor-sip" />
                </FormControl>
                <p className="text-muted-foreground text-xs">{t('menor.sip_ayuda')}</p>
                <FormMessage />
              </FormItem>
            )}
          />
          <h3 className="border-t pt-4 text-sm font-semibold">{t('menor.direccion_titulo')}</h3>
          <FormField
            control={form.control}
            name="direccion_calle"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('menor.direccion_calle')}</FormLabel>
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
                  <FormLabel>{t('menor.direccion_cp')}</FormLabel>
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
                <FormLabel>{t('menor.direccion_ciudad')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="direccion_provincia"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('menor.direccion_provincia')}</FormLabel>
                <FormControl>
                  <Input {...field} value={field.value ?? ''} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </form>
      </Form>

      {/* Foto del niño. La subida depende del consentimiento de imagen, que se otorga JUSTO
          debajo: se bloquea el botón mientras falte y se dice por qué, en vez de dejar que
          el usuario suba la foto entera para recibir un 403 quince segundos después. */}
      <section className="space-y-3 border-t pt-4">
        <h3 className="text-sm font-semibold">{t('imagen.foto_titulo')}</h3>
        <SubirFotoNino
          ninoId={ninoId}
          locale={locale}
          initialUrl={fotoInicialUrl}
          alt={ninoNombre}
          bloqueado={!imagenOk}
          motivoBloqueo={
            puedeConsentirImagen
              ? t('imagen.foto_requiere_autorizacion')
              : t('imagen.solo_tutor_legal')
          }
        />
      </section>

      {/* Autorización de imagen — acuse por checkbox SIEMPRE disponible (vía B). Si el centro
          tiene plantilla, se puede además instanciar/abrir/firmar el documento real. */}
      <section className="space-y-3 border-t pt-4" data-testid="alta-imagen-autorizacion">
        <h3
          className={
            puedeConsentirImagen
              ? `text-sm font-semibold ${CLASE_OBLIGATORIO}`
              : 'text-sm font-semibold'
          }
        >
          {t('imagen.autorizacion_titulo')}
        </h3>
        {!puedeConsentirImagen ? (
          <p className="text-muted-foreground text-sm" data-testid="alta-imagen-solo-tutor-legal">
            {t('imagen.solo_tutor_legal')}
          </p>
        ) : imagenPanel ? (
          <FirmarAutorizacionPanel
            autorizacionId={imagenPanel.autorizacionId}
            tipo="autorizacion_imagenes"
            firmable={imagenPanel.firmable}
            roster={imagenPanel.roster}
            currentUserId={currentUserId}
            currentUserNombre={currentUserNombre}
            presencial={modoDireccion}
          />
        ) : (
          !omitirImagen && (
            <div className="space-y-2">
              <p className="text-muted-foreground text-sm">{t('imagen.cargar_ayuda')}</p>
              <Button type="button" onClick={instanciarImagen} disabled={pendingImagen}>
                {pendingImagen ? t('wizard.guardando') : t('imagen.cargar')}
              </Button>
            </div>
          )
        )}
        {puedeConsentirImagen &&
          (modoDireccion ? (
            <RespuestaImagenPapel
              ninoId={ninoId}
              tutores={tutoresImagenPapel}
              onRespondido={imagenRespondida}
              onFallo={(clave) => aviso.fallo('imagen', clave)}
            />
          ) : (
            <RespuestaImagenAlta
              ninoId={ninoId}
              respuestaInicial={miRespuestaImagen}
              onRespondido={imagenRespondida}
              onFallo={(clave) => aviso.fallo('imagen', clave)}
            />
          ))}
        {errorImagen && (
          <p className="text-destructive text-sm" data-testid="imagen-sin-respuesta">
            {t('obligatorios.imagen_sin_respuesta')}
          </p>
        )}
      </section>

      <AvisoGuardado aviso={aviso.aviso} />
      <div className="flex justify-between border-t pt-4">
        <Button type="button" variant="outline" onClick={onBack}>
          {t('wizard.atras')}
        </Button>
        <Button type="button" onClick={() => void siguiente()} disabled={pendingSiguiente}>
          {pendingSiguiente ? t('wizard.guardando') : t('wizard.siguiente')}
        </Button>
      </div>
    </div>
  )
}
