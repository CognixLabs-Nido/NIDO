'use client'

import { useCallback, useRef, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DatosPedagogicosForm } from '@/features/datos-pedagogicos/components/DatosPedagogicosForm'
import { upsertDatosPedagogicos } from '@/features/datos-pedagogicos/actions/upsert-datos-pedagogicos'
import { datosPedagogicosInputSchema } from '@/features/datos-pedagogicos/schemas/datos-pedagogicos'
import { actualizarNinoTutor } from '@/features/ninos/actions/actualizar-nino-tutor'

import { AvisoGuardado, CLAVE_SIN_CONEXION, useAvisoGuardado } from './AvisoGuardado'

import type { DatosPedagogicosInput } from '@/features/datos-pedagogicos/schemas/datos-pedagogicos'

type Idioma = 'es' | 'en' | 'va'

interface Props {
  locale: string
  ninoId: string
  /** El idioma principal guardado, o NULL si nadie lo ha contestado. */
  idiomaInicial: string | null
  datosPedagogicosInicial: DatosPedagogicosInput | null
  /** `false`: no se pudieron leer; no se ofrece el formulario, que pisaría lo guardado. */
  datosPedagogicosLeidos: boolean
  onNext: () => void
  onBack: () => void
}

// Sin contestar (NULL), se PROPONE el castellano, a la vista y cambiable: «cuando inicias el alta seleccionas el
// idioma. Pero el castellano es el principal» (Jose, 2026-12-03). Lo que se guarda es lo que la persona confirma
// al guardar este paso; la columna ya no lo rellena sola.
function idiomaValido(v: string | null): Idioma {
  return v === 'en' || v === 'va' ? v : 'es'
}

/**
 * Paso 4 del alta — **Datos pedagógicos e idiomas** (decisión del 2026-12-21, el orden de las pantallas;
 * hasta entonces iban dentro de «Datos del menor»): el cuestionario pedagógico (reusa
 * `DatosPedagogicosForm`) y el idioma principal del niño.
 *
 * «Siguiente» guarda lo de esta pantalla (el punto 7): los pedagógicos si se tocaron y el idioma, que va
 * por `actualizarNinoTutor` con solo esa parte. Nada de aquí lo exige el cierre; lo que frena es lo
 * tecleado que no vale (p. ej. alimentación «otra» sin nota), que se dice en vez de guardarse roto.
 */
export function PasoPedagogicos({
  locale,
  ninoId,
  idiomaInicial,
  datosPedagogicosInicial,
  datosPedagogicosLeidos,
  onNext,
  onBack,
}: Props) {
  const t = useTranslations('alta')
  const tNino = useTranslations('admin.ninos')
  const tPed = useTranslations('pedagogico')
  const [pending, startSiguiente] = useTransition()
  const [idioma, setIdioma] = useState<Idioma>(idiomaValido(idiomaInicial))
  const aviso = useAvisoGuardado('pedagogicos')

  // Datos pedagógicos elevados del sub-form, que no tiene botón propio en el alta. `dirty` = se tocó algo
  // (si no, no se crea fila: el cuestionario es opcional).
  const pedagogicoRef = useRef<{ valores: DatosPedagogicosInput | null; dirty: boolean }>({
    valores: null,
    dirty: false,
  })
  const onPedagogicoCambio = useCallback((valores: DatosPedagogicosInput, dirty: boolean) => {
    pedagogicoRef.current = { valores, dirty }
  }, [])

  function siguiente() {
    aviso.limpiar()
    const ped = pedagogicoRef.current
    const pedParse =
      ped.dirty && ped.valores ? datosPedagogicosInputSchema.safeParse(ped.valores) : null
    // Lo tecleado que no vale es un dato, no un fallo: no va a Sentry ni se guarda roto.
    const pedInvalido =
      pedParse && !pedParse.success
        ? (pedParse.error.issues[0]?.message ?? 'pedagogico.validation.invalid')
        : null

    startSiguiente(async () => {
      try {
        const r = await actualizarNinoTutor({ nino_id: ninoId, idioma_principal: idioma })
        if (!r.success) {
          aviso.fallo('idioma', r.error)
          return
        }
        if (ped.dirty && ped.valores && !pedInvalido) {
          const p = await upsertDatosPedagogicos(locale, ped.valores)
          if (!p.success) {
            aviso.fallo('pedagogicos', p.error)
            return
          }
        }
        if (pedInvalido) {
          toast.success(t('obligatorios.guardado_parcial'))
          aviso.falta(pedInvalido)
          return
        }
        toast.success(t('identidad.guardado'))
        onNext()
      } catch {
        aviso.fallo('excepcion', CLAVE_SIN_CONEXION)
      }
    })
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <Label htmlFor="alta-idioma-principal">{tNino('fields.idioma_principal')}</Label>
        <Select
          value={idioma}
          onValueChange={(v) => setIdioma(idiomaValido(typeof v === 'string' ? v : null))}
        >
          <SelectTrigger id="alta-idioma-principal" data-testid="alta-idioma-principal">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="es">Español</SelectItem>
            <SelectItem value="en">English</SelectItem>
            <SelectItem value="va">Valencià</SelectItem>
          </SelectContent>
        </Select>
      </section>

      <section className="space-y-3 border-t pt-4">
        {datosPedagogicosLeidos ? (
          <DatosPedagogicosForm
            ninoId={ninoId}
            locale={locale}
            initial={datosPedagogicosInicial}
            onCambio={onPedagogicoCambio}
            ocultarGuardar
          />
        ) : (
          <p className="text-destructive text-sm" role="alert" data-testid="pedagogicos-no-leidos">
            {tPed('no_leidos_alta')}
          </p>
        )}
      </section>

      <AvisoGuardado aviso={aviso.aviso} />
      <div className="flex justify-between border-t pt-4">
        <Button type="button" variant="outline" onClick={onBack}>
          {t('wizard.atras')}
        </Button>
        <Button type="button" onClick={siguiente} disabled={pending}>
          {pending ? t('wizard.guardando') : t('wizard.siguiente')}
        </Button>
      </div>
    </div>
  )
}
