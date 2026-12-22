'use client'

import { useEffect, useState } from 'react'

import { EyeIcon, Loader2Icon, UploadIcon } from 'lucide-react'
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
 * Sube el fondo de la ficha o del mandato (punto 9), en dos pasos. Primero la vista previa: la ruta `vista-previa`
 * compone la ficha o el mandato sobre el fichero con datos inventados y el diálogo la enseña. Solo después se
 * puede guardar, por la ruta que lo comprueba, calcula el hash y registra (decisión
 * `2026-12-22-fondo-se-tapa-y-la-admin-ve-la-vista-previa.md`: un fondo con otra maqueta se ve torcido antes de
 * guardarlo). Cambiar de fichero quita la vista previa.
 *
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
  const [preparando, setPreparando] = useState(false)
  const [rechazo, setRechazo] = useState<string | null>(null)
  /** La vista previa del fichero elegido, como URL `blob:`. Sin ella no se guarda. */
  const [vista, setVista] = useState<string | null>(null)

  // La URL de la vista previa se suelta al cambiarla o al cerrar.
  useEffect(() => {
    if (!vista) return
    return () => URL.revokeObjectURL(vista)
  }, [vista])

  function abrir(o: boolean) {
    if (o) {
      setFichero(null)
      setRechazo(null)
    }
    setVista(null)
    setOpen(o)
  }

  function formulario(f: File): FormData {
    const form = new FormData()
    form.append('file', f)
    form.append('centro_id', centroId)
    form.append('tipo', tipo)
    return form
  }

  async function verVistaPrevia() {
    if (!fichero) return
    setRechazo(null)
    setVista(null)
    if (fichero.size > MAX_BYTES) {
      setRechazo(tRoot('plantillas_fondo.errors.tamano'))
      return
    }
    setPreparando(true)
    try {
      const res = await fetch(`/${locale}/admin/plantillas-fondo/vista-previa`, {
        method: 'POST',
        body: formulario(fichero),
      })
      if (res.ok && res.headers.get('content-type')?.startsWith('application/pdf')) {
        setVista(URL.createObjectURL(await res.blob()))
        return
      }
      const data = (await res.json()) as Respuesta
      setRechazo(
        tRoot(
          data.success ? 'plantillas_fondo.errors.vista_previa' : data.error,
          data.success ? {} : (data.params ?? {})
        )
      )
    } catch {
      setRechazo(tRoot('plantillas_fondo.errors.vista_previa'))
    } finally {
      setPreparando(false)
    }
  }

  async function subir(ev: React.FormEvent) {
    ev.preventDefault()
    if (!fichero || !vista) return
    setRechazo(null)
    setSubiendo(true)
    try {
      const res = await fetch(`/${locale}/admin/plantillas-fondo/subir`, {
        method: 'POST',
        body: formulario(fichero),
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
      <DialogContent className={vista ? 'sm:max-w-[860px]' : 'sm:max-w-[480px]'}>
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
              disabled={subiendo || preparando}
              onChange={(e) => {
                setFichero(e.target.files?.[0] ?? null)
                setRechazo(null)
                setVista(null)
              }}
            />
            <p className="text-muted-foreground text-xs">{t('fichero_ayuda')}</p>
          </div>
          {vista && (
            <div className="space-y-1.5" data-testid="fondo-vista-previa">
              <p className="text-sm">{t('vista_previa_ayuda')}</p>
              <iframe
                src={vista}
                title={t('vista_previa_titulo')}
                className="h-[60vh] w-full rounded border"
              />
              <a href={vista} target="_blank" rel="noreferrer" className="text-xs underline">
                {t('vista_previa_abrir')}
              </a>
            </div>
          )}
          {rechazo && (
            <p role="alert" className="text-destructive text-sm" data-testid="fondo-rechazo">
              {rechazo}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t('cancelar')}
            </Button>
            {vista ? (
              <Button type="submit" disabled={subiendo} aria-busy={subiendo}>
                {subiendo && <Loader2Icon className="mr-1 size-4 animate-spin" />}
                {t('guardar_tras_ver')}
              </Button>
            ) : (
              <Button
                type="button"
                disabled={preparando || !fichero}
                aria-busy={preparando}
                onClick={() => void verVistaPrevia()}
              >
                {preparando ? (
                  <Loader2Icon className="mr-1 size-4 animate-spin" />
                ) : (
                  <EyeIcon className="mr-1 size-4" />
                )}
                {t('ver_vista_previa')}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
