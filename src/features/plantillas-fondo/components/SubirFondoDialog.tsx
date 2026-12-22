'use client'

import { useState } from 'react'

import { Loader2Icon, UploadIcon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'

import type { TipoFondo } from '../lib/comprobar'

interface Props {
  locale: string
  centroId: string
  tipo: TipoFondo
  /** Ya hay uno: el botón dice «sustituir». */
  hayVigente: boolean
}

type Respuesta =
  | { success: true }
  | { success: false; error: string; params?: Record<string, number> }

/** Tope en el navegador, el mismo que la app y el bucket (10 MB). */
const MAX_BYTES = 10 * 1024 * 1024

/**
 * Sube el fondo de la ficha o del mandato (punto 9), por la ruta que lo comprueba, calcula el hash y registra.
 * Si se rechaza, el motivo se queda escrito en el diálogo, con lo que se esperaba y lo que llegó (decisión del
 * 2026-12-22): un aviso que desaparece no deja leer dos medidas.
 */
export function SubirFondoDialog({ locale, centroId, tipo, hayVigente }: Props) {
  const t = useTranslations('plantillas_fondo.pantalla')
  const tRoot = useTranslations()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [fichero, setFichero] = useState<File | null>(null)
  const [subiendo, setSubiendo] = useState(false)
  const [rechazo, setRechazo] = useState<string | null>(null)

  function abrir(o: boolean) {
    if (o) {
      setFichero(null)
      setRechazo(null)
    }
    setOpen(o)
  }

  async function subir(ev: React.FormEvent) {
    ev.preventDefault()
    if (!fichero) return
    setRechazo(null)
    if (fichero.size > MAX_BYTES) {
      setRechazo(tRoot('plantillas_fondo.errors.tamano'))
      return
    }
    setSubiendo(true)
    try {
      const form = new FormData()
      form.append('file', fichero)
      form.append('centro_id', centroId)
      form.append('tipo', tipo)
      const res = await fetch(`/${locale}/admin/plantillas-fondo/subir`, {
        method: 'POST',
        body: form,
      })
      const data = (await res.json()) as Respuesta
      if (!data.success) {
        setRechazo(tRoot(data.error, data.params ?? {}))
        return
      }
      toast.success(t('subida_ok'))
      setOpen(false)
      router.refresh()
    } catch {
      setRechazo(tRoot('plantillas_fondo.errors.subida'))
    } finally {
      setSubiendo(false)
    }
  }

  const id = `fondo-fichero-${tipo}`
  return (
    <Dialog open={open} onOpenChange={abrir}>
      <DialogTrigger
        render={
          <Button size="sm" variant={hayVigente ? 'outline' : 'default'}>
            <UploadIcon className="mr-1 size-4" />
            {hayVigente ? t('sustituir') : t('subir')}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{t(`titulo_${tipo}`)}</DialogTitle>
          <DialogDescription>{t('subir_ayuda')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={subir} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={id}>{t('fichero')}</Label>
            <input
              id={id}
              type="file"
              accept="application/pdf"
              className="text-sm"
              disabled={subiendo}
              onChange={(e) => {
                setFichero(e.target.files?.[0] ?? null)
                setRechazo(null)
              }}
            />
            <p className="text-muted-foreground text-xs">{t('fichero_ayuda')}</p>
          </div>
          {rechazo && (
            <p role="alert" className="text-destructive text-sm" data-testid="fondo-rechazo">
              {rechazo}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t('cancelar')}
            </Button>
            <Button type="submit" disabled={subiendo || !fichero} aria-busy={subiendo}>
              {subiendo && <Loader2Icon className="mr-1 size-4 animate-spin" />}
              {hayVigente ? t('sustituir') : t('subir')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
