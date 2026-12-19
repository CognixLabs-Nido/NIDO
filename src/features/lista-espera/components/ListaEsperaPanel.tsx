'use client'

import {
  ClipboardPenIcon,
  FileUserIcon,
  GripVerticalIcon,
  MailIcon,
  PencilIcon,
  PlayIcon,
  Trash2Icon,
  UserPlusIcon,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { EmptyState } from '@/shared/components/EmptyState'

import { IDIOMAS_CORREO, type IdiomaCorreo } from '@/features/auth/schemas/invitation'
import { parentescoEnum } from '@/features/vinculos/schemas/vinculo'

import { completarEnDireccion } from '../actions/completar-direccion'
import { descartarProspecto } from '../actions/descartar-prospecto'
import { invitarAlAlta } from '../actions/invitar-al-alta'
import { reordenarListaEspera } from '../actions/reordenar-lista-espera'
import { resolverProspecto } from '../lib/acciones-prospecto'
import { fechaDeNacimiento } from '../lib/fecha-de-nacimiento'
import { superaCapacidad, type AulaConOcupacion } from '../lib/ocupacion'
import type { ProspectoListItem } from '../queries/get-lista-espera'

import { ProspectoFormDialog } from './ProspectoFormDialog'

interface CursoOpcion {
  id: string
  nombre: string
}

interface Props {
  cursos: CursoOpcion[]
  cursoSeleccionadoId: string
  prospectos: ProspectoListItem[]
  /** Aulas del curso ACTIVO con ocupación (para fijar aula + aviso de capacidad al invitar). */
  aulas: AulaConOcupacion[]
  locale: string
}

export function ListaEsperaPanel({
  cursos,
  cursoSeleccionadoId,
  prospectos,
  aulas,
  locale,
}: Props) {
  const t = useTranslations('admin.admisiones')
  const tErrors = useTranslations()
  const router = useRouter()
  const pathname = usePathname()
  const [pending, start] = useTransition()

  // Orden local optimista; se re-sincroniza con el servidor sin useEffect
  // (patrón "ajustar estado en render" — apto para React Compiler).
  const [orden, setOrden] = useState(prospectos)
  const [prev, setPrev] = useState(prospectos)
  if (prospectos !== prev) {
    setPrev(prospectos)
    setOrden(prospectos)
  }

  const [dragId, setDragId] = useState<string | null>(null)

  const persistirOrden = (lista: ProspectoListItem[]) =>
    start(async () => {
      const r = await reordenarListaEspera({
        curso_academico_id: cursoSeleccionadoId,
        orden: lista.map((p) => p.id),
      })
      if (r.success) {
        router.refresh()
      } else {
        toast.error(tErrors(r.error))
        setOrden(prospectos) // revertir
        // Si la lista cambió por debajo (`orden_desfasado`), lo que hay pintado ya no es la verdad.
        router.refresh()
      }
    })

  const onDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) return setDragId(null)
    const from = orden.findIndex((p) => p.id === dragId)
    const to = orden.findIndex((p) => p.id === targetId)
    if (from === -1 || to === -1) return setDragId(null)
    const nuevo = [...orden]
    const [movido] = nuevo.splice(from, 1)
    nuevo.splice(to, 0, movido!)
    setOrden(nuevo)
    setDragId(null)
    persistirOrden(nuevo)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('curso')}</span>
          <select
            className="border-border bg-background rounded-md border px-2 py-1 text-sm"
            value={cursoSeleccionadoId}
            onChange={(e) => router.push(`${pathname}?curso=${e.target.value}`)}
          >
            {cursos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        {/* U-5 (D7): UN solo botón de alta. Antes había dos ("Añadir niño nuevo" +
            "Añadir hijo a familia existente") y había que acertar la puerta; ahora el
            servidor resuelve por el email del tutor cuál de los dos casos es. */}
        <ProspectoFormDialog
          cursoId={cursoSeleccionadoId}
          trigger={<Button size="sm">{t('nuevo')}</Button>}
        />
      </div>

      <Card className="p-0">
        {orden.length === 0 ? (
          <EmptyState
            icon={<UserPlusIcon strokeWidth={1.75} />}
            title={t('vacio')}
            description={t('vacio_desc')}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                <TableHead>{t('fields.nombre_nino')}</TableHead>
                <TableHead>{t('fields.anio_nacimiento')}</TableHead>
                <TableHead>{t('fields.contacto')}</TableHead>
                <TableHead>{t('estado')}</TableHead>
                <TableHead className="text-right">{t('acciones')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orden.map((p) => (
                <TableRow
                  key={p.id}
                  draggable={!pending}
                  onDragStart={() => setDragId(p.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => onDrop(p.id)}
                  className={dragId === p.id ? 'opacity-50' : undefined}
                >
                  <TableCell className="text-muted-foreground cursor-grab active:cursor-grabbing">
                    <GripVerticalIcon className="size-4" />
                  </TableCell>
                  <TableCell className="font-medium">{p.nombre_nino}</TableCell>
                  <TableCell>
                    <AnioDeNacimiento fecha={p.fecha_nacimiento} locale={locale} />
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    <div>{p.email_tutor ?? '—'}</div>
                    <div>{p.telefono_tutor ?? ''}</div>
                  </TableCell>
                  <TableCell>
                    <FilaBadge prospecto={p} />
                  </TableCell>
                  <TableCell>
                    {/* Decisión 2026-12-19: cada acción dice con palabras lo que hace; un icono que solo
                        se explica al pasar el ratón no sirve en una tablet. */}
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <FilaAcciones
                        prospecto={p}
                        aulas={aulas}
                        locale={locale}
                        disabled={pending}
                      />
                      <ProspectoFormDialog
                        cursoId={cursoSeleccionadoId}
                        prospecto={p}
                        trigger={
                          <Button size="sm" variant="ghost">
                            <PencilIcon className="size-4" />
                            {t('editar')}
                          </Button>
                        }
                      />
                      <DescartarBoton id={p.id} nombre={p.nombre_nino} disabled={pending} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  )
}

/**
 * La columna «Año de nacimiento» (decisión 2026-12-19): el año, que decide a qué aula va el niño, en
 * grande y en negrita; debajo, la fecha completa en el formato del idioma. Sin fecha válida, «—».
 */
function AnioDeNacimiento({ fecha, locale }: { fecha: string | null; locale: string }) {
  const partida = fechaDeNacimiento(fecha, locale)
  if (!partida) return <span className="text-muted-foreground">—</span>
  return (
    <div className="leading-tight">
      <div className="text-foreground text-lg font-bold tabular-nums">{partida.anio}</div>
      <div className="text-muted-foreground text-xs">{partida.completa}</div>
    </div>
  )
}

/**
 * U-4 · badge de estado REAL de la fila. Antes pintaba solo `lista_espera.estado`
 * (`En espera` / `Invitado`), que tras promover no decía nada del alta. Ahora, con niño
 * enlazado, muestra en qué punto está su matrícula: en curso / pendiente de validar /
 * matriculado. La decisión la toma la pieza pura, no el componente.
 */
function FilaBadge({ prospecto }: { prospecto: ProspectoListItem }) {
  const t = useTranslations('admin.admisiones')
  const { badge } = resolverProspecto({
    estado: prospecto.estado,
    ninoId: prospecto.nino_id,
    estadoMatricula: prospecto.estado_matricula,
  })
  // Sólido = el alta llegó a su fin (matriculado); suave = en marcha; contorno = sin promover.
  const variant =
    badge === 'matriculado' ? 'default' : badge === 'en_espera' ? 'outline' : 'secondary'
  return <Badge variant={variant}>{t(`estados.${badge}`)}</Badge>
}

/**
 * U-4 (D4) · acciones de la fila según el mapeo estado→acciones. **Ninguna fila queda muda**:
 * un prospecto ya promovido ofrece "Reanudar alta" (abre `/alta/[ninoId]`), y uno sin promover
 * sigue con Invitar/Completar. El enlace NO lleva flag de modo: si quien pulsa es la Dirección
 * (admin del centro sin vínculo con el niño), la propia ruta lo RE-DERIVA server-side y entra
 * en modo Dirección — nunca se decide desde la URL.
 */
function FilaAcciones({
  prospecto,
  aulas,
  locale,
  disabled,
}: {
  prospecto: ProspectoListItem
  aulas: AulaConOcupacion[]
  locale: string
  disabled: boolean
}) {
  const t = useTranslations('admin.admisiones')
  const { acciones } = resolverProspecto({
    estado: prospecto.estado,
    ninoId: prospecto.nino_id,
    estadoMatricula: prospecto.estado_matricula,
  })

  return (
    <>
      {acciones.map((accion) => {
        switch (accion) {
          case 'invitar':
            return (
              <InvitarBoton
                key={accion}
                id={prospecto.id}
                necesitaParentesco={prospecto.necesita_parentesco}
                aulas={aulas}
                locale={locale}
                disabled={disabled}
              />
            )
          case 'completar':
            return (
              <CompletarBoton
                key={accion}
                id={prospecto.id}
                aulas={aulas}
                locale={locale}
                disabled={disabled}
              />
            )
          // `Button` de este repo NO soporta `asChild`: el patrón para un enlace con aspecto
          // de botón es aplicar `buttonVariants` al `Link` (igual que `MensajeComposer`).
          case 'reanudar':
            return (
              <Link
                key={accion}
                href={`/${locale}/alta/${prospecto.nino_id}`}
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
              >
                <PlayIcon className="size-4" />
                {t('reanudar')}
              </Link>
            )
          case 'ver_ficha':
            return (
              <Link
                key={accion}
                href={`/${locale}/admin/ninos/${prospecto.nino_id}`}
                className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
              >
                <FileUserIcon className="size-4" />
                {t('ver_ficha')}
              </Link>
            )
        }
      })}
    </>
  )
}

/**
 * Botón "Invitar". Hueco 1 (alta del 2.º hijo, opción A de Jose): pide el PARENTESCO solo si el
 * tutor ya tiene cuenta pero ningún vínculo del que heredarlo — `necesitaParentesco`, calculado
 * en la lista con la misma lectura que la acción — o si la acción lo exige al promover
 * (`parentesco_requerido`: cuenta detectada por email en ese momento). En el resto de casos el
 * parentesco se hereda (o lo da el tutor en el wizard) y el campo no aparece.
 */
function InvitarBoton({
  id,
  necesitaParentesco,
  aulas,
  locale,
  disabled,
}: {
  id: string
  necesitaParentesco: boolean
  aulas: AulaConOcupacion[]
  locale: string
  disabled: boolean
}) {
  const t = useTranslations('admin.admisiones')
  const tParentesco = useTranslations('vinculo.parentesco')
  const tIdioma = useTranslations('auth.invitation.idioma_correo')
  const tErrors = useTranslations()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [aulaId, setAulaId] = useState('')
  // Revelado por la acción (`parentesco_requerido`) aunque la lista no lo marcara.
  const [parentescoRevelado, setParentescoRevelado] = useState(false)
  const [parentesco, setParentesco] = useState('')
  const [descripcion, setDescripcion] = useState('')
  // Idioma del correo de invitación: castellano salvo que la Dirección elija otro.
  const [idioma, setIdioma] = useState<IdiomaCorreo>('es')
  const [pending, start] = useTransition()

  const aulaSel = aulas.find((a) => a.aulaId === aulaId)
  const exceso = aulaSel ? superaCapacidad(aulaSel.ocupacion, aulaSel.capacidad) : false
  const pideParentesco = necesitaParentesco || parentescoRevelado
  const requiereDescripcion = parentesco === 'otro'
  const listo =
    !!aulaId && (!pideParentesco || (!!parentesco && (!requiereDescripcion || !!descripcion)))

  const reset = () => {
    setAulaId('')
    setParentesco('')
    setDescripcion('')
    setIdioma('es')
  }

  const invitar = () =>
    start(async () => {
      try {
        const r = await invitarAlAlta(
          pideParentesco
            ? {
                id,
                aulaId,
                parentesco: parentesco as (typeof parentescoEnum.options)[number],
                descripcionParentesco: requiereDescripcion ? descripcion : null,
                idioma,
              }
            : { id, aulaId, idioma },
          locale
        )
        if (r.success) {
          if (r.data.resultado === 'colision') {
            // La RPC detectó el email ya en el centro con otro perfil → avisar, NO invitar.
            toast.error(
              tErrors('listaEspera.errors.colision_email_familia', {
                nombre: r.data.nombreExistente ?? '—',
              })
            )
            return
          }
          // Censo C: el alta está hecha pero el prospecto no salió de la cola (`sacarDeLaCola`).
          if (r.data.sigueEnCola) toast.warning(tErrors('listaEspera.errors.sigue_en_cola'))
          if (r.data.resultado === 'vinculado') {
            // FIX A: el tutor ya tenía cuenta → hijo vinculado directamente (sin invitación).
            toast.success(t('vinculado_invitar'))
            setOpen(false)
            reset()
            router.refresh()
            return
          }
          toast.success(t('invitado'))
          setOpen(false)
          reset()
          router.refresh()
        } else if (
          r.error === 'admin.admisiones.anadirHijo.errors.parentesco_requerido' &&
          !pideParentesco
        ) {
          // La cuenta del tutor apareció al promover (detección por email) y no tiene vínculo
          // del que heredar: en vez de un callejón, se revela el campo para rellenar y reenviar.
          setParentescoRevelado(true)
          toast.error(t('invitar_dialog.parentesco_revelado'))
        } else {
          toast.error(tErrors(r.error))
        }
      } catch {
        // Rejección de la server action (timeout de función serverless, red): antes muda.
        toast.error(tErrors('auth.invitation.errors.servicio_cuentas_no_disponible'))
      }
    })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {/* Las dos que dan de alta se distinguen de un vistazo (decisión 2026-12-19): esta, llena y con
          el sobre, avisa a la familia por correo; la de «en su nombre», con contorno y el portapapeles,
          la rellena la Dirección. */}
      <Button size="sm" variant="default" disabled={disabled} onClick={() => setOpen(true)}>
        <MailIcon className="size-4" />
        {t('invitar')}
      </Button>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{t('invitar_dialog.title')}</DialogTitle>
        </DialogHeader>

        {aulas.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('invitar_dialog.sin_aulas')}</p>
        ) : (
          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{t('invitar_dialog.aula_label')}</span>
              <select
                className="border-border bg-background w-full rounded-md border px-2 py-2 text-sm"
                value={aulaId}
                onChange={(e) => setAulaId(e.target.value)}
              >
                <option value="">{t('invitar_dialog.aula_placeholder')}</option>
                {aulas.map((a) => (
                  <option key={a.aulaId} value={a.aulaId}>
                    {a.nombre} ({a.ocupacion}/{a.capacidad})
                  </option>
                ))}
              </select>
            </label>

            {exceso && aulaSel && (
              <p className="text-destructive text-sm">
                {t('invitar_dialog.exceso', { capacidad: aulaSel.capacidad })}
              </p>
            )}

            {pideParentesco && (
              <>
                <p className="text-muted-foreground text-sm">
                  {t('invitar_dialog.parentesco_ayuda')}
                </p>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">
                    {t('completar_dialog.parentesco_label')}
                  </span>
                  <select
                    className="border-border bg-background w-full rounded-md border px-2 py-2 text-sm"
                    value={parentesco}
                    onChange={(e) => setParentesco(e.target.value)}
                  >
                    <option value="">{t('completar_dialog.parentesco_placeholder')}</option>
                    {parentescoEnum.options.map((p) => (
                      <option key={p} value={p}>
                        {tParentesco(p)}
                      </option>
                    ))}
                  </select>
                </label>
                {requiereDescripcion && (
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium">
                      {t('completar_dialog.descripcion_label')}
                    </span>
                    <input
                      type="text"
                      maxLength={120}
                      className="border-border bg-background w-full rounded-md border px-2 py-2 text-sm"
                      value={descripcion}
                      onChange={(e) => setDescripcion(e.target.value)}
                    />
                  </label>
                )}
              </>
            )}

            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{tIdioma('label')}</span>
              <select
                className="border-border bg-background w-full rounded-md border px-2 py-2 text-sm"
                value={idioma}
                onChange={(e) => setIdioma(e.target.value as IdiomaCorreo)}
              >
                {IDIOMAS_CORREO.map((i) => (
                  <option key={i} value={i}>
                    {tIdioma(i)}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
                {t('cancel')}
              </Button>
              <Button
                variant={exceso ? 'destructive' : 'default'}
                onClick={invitar}
                disabled={pending || !listo}
              >
                {exceso ? t('invitar_dialog.confirmar_exceso') : t('invitar_dialog.invitar')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/**
 * Botón «Rellenar el alta en su nombre» (antes «Completar (Dirección)»; PR-3a; U-1): la Dirección
 * PROMOCIONA el prospecto a alta real en nombre del tutor, sin invitación (salvo a una cuenta que ya
 * existe fuera de este centro: `altaInvitandoCuentaExistente`). Pide aula (como invitar) + nombre/apellidos del tutor +
 * email + parentesco. NO pide contraseña (D2): la cuenta se crea con una aleatoria interna; el
 * tutor fija la suya con «He olvidado la contraseña». Al confirmar, `completarEnDireccion` crea
 * cuenta + rol + vínculo + niño + matrícula PENDIENTE, y llevamos al WIZARD (`/alta/[ninoId]`) en
 * modo Dirección para completar acuses/autorizaciones → gate → matrícula lista (ya NO a la ficha).
 */
function CompletarBoton({
  id,
  aulas,
  locale,
  disabled,
}: {
  id: string
  aulas: AulaConOcupacion[]
  locale: string
  disabled: boolean
}) {
  const t = useTranslations('admin.admisiones')
  const tParentesco = useTranslations('vinculo.parentesco')
  const tErrors = useTranslations()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [aulaId, setAulaId] = useState('')
  const [nombre, setNombre] = useState('')
  const [apellidos, setApellidos] = useState('')
  const [email, setEmail] = useState('')
  const [parentesco, setParentesco] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [pending, start] = useTransition()

  const aulaSel = aulas.find((a) => a.aulaId === aulaId)
  const exceso = aulaSel ? superaCapacidad(aulaSel.ocupacion, aulaSel.capacidad) : false
  const requiereDescripcion = parentesco === 'otro'
  // apellidos-no-null: es el texto de la casilla del formulario (`useState('')`), no una columna.
  const listo =
    !!aulaId &&
    !!nombre.trim() &&
    !!apellidos.trim() &&
    !!email &&
    !!parentesco &&
    (!requiereDescripcion || !!descripcion)

  const reset = () => {
    setAulaId('')
    setNombre('')
    setApellidos('')
    setEmail('')
    setParentesco('')
    setDescripcion('')
  }

  const completar = () =>
    start(async () => {
      try {
        const r = await completarEnDireccion(
          {
            id,
            aulaId,
            nombreTutor: nombre,
            apellidosTutor: apellidos,
            email,
            parentesco: parentesco as (typeof parentescoEnum.options)[number],
            descripcionParentesco: requiereDescripcion ? descripcion : null,
          },
          locale as 'es' | 'en' | 'va'
        )
        if (r.success) {
          if (r.data.resultado === 'colision') {
            // Email ya en el centro con otros datos → aviso; Dirección corrige (no navega).
            toast.error(
              tErrors('listaEspera.errors.colision_email_familia', {
                nombre: r.data.nombreExistente ?? '—',
              })
            )
            return
          }
          // Censo C: el alta está hecha pero el prospecto no salió de la cola (`sacarDeLaCola`).
          if (r.data.sigueEnCola) toast.warning(tErrors('listaEspera.errors.sigue_en_cola'))
          if (r.data.resultado === 'vinculado') {
            // FIX A: el tutor ya tenía cuenta → hijo vinculado a su familia (sin contraseña).
            // U-1: la promoción está hecha; la Dirección completa el alta en el wizard (modo
            // Dirección) igual que en el alta nueva → no se queda a medias en la ficha.
            toast.success(t('vinculado_completar'))
            setOpen(false)
            reset()
            router.push(`/${locale}/alta/${r.data.ninoId}`)
            return
          }
          // U-1: promoción OK (cuenta nueva + niño + matrícula PENDIENTE) → al WIZARD en modo
          // Dirección para acuses/autorizaciones y finalizar (matrícula lista). Ya NO a la ficha.
          toast.success(t('completado'))
          setOpen(false)
          reset()
          router.push(`/${locale}/alta/${r.data.ninoId}`)
        } else {
          toast.error(tErrors(r.error))
        }
      } catch {
        // Rejección de la server action (timeout de función serverless, red): antes se
        // tragaba en el useTransition → botón mudo (BUG 1). Ahora se avisa.
        toast.error(tErrors('auth.invitation.errors.servicio_cuentas_no_disponible'))
      }
    })

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) reset()
      }}
    >
      <Button size="sm" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
        <ClipboardPenIcon className="size-4" />
        {t('completar')}
      </Button>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>{t('completar_dialog.title')}</DialogTitle>
        </DialogHeader>

        {aulas.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('invitar_dialog.sin_aulas')}</p>
        ) : (
          <div className="space-y-4">
            {/* Decisión 2026-12-19: decía «No se envía ningún email», y si el correo ya tiene cuenta en
                NIDO fuera de este centro sale un aviso (`altaInvitandoCuentaExistente`). Cada caso, con lo
                que de verdad le llega al tutor. No se sabe cuál será hasta pulsar, y después tampoco se
                dice cuál fue: decir si un correo tiene cuenta sería el oráculo de D4. */}
            <div className="text-muted-foreground space-y-1.5 text-sm">
              <p>{t('completar_dialog.descripcion')}</p>
              <ul className="list-disc space-y-1 ps-5">
                <li>{t('completar_dialog.casos.sin_cuenta')}</li>
                <li>{t('completar_dialog.casos.cuenta_en_otro_centro')}</li>
                <li>{t('completar_dialog.casos.familia_del_centro')}</li>
              </ul>
            </div>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{t('invitar_dialog.aula_label')}</span>
              <select
                className="border-border bg-background w-full rounded-md border px-2 py-2 text-sm"
                value={aulaId}
                onChange={(e) => setAulaId(e.target.value)}
              >
                <option value="">{t('invitar_dialog.aula_placeholder')}</option>
                {aulas.map((a) => (
                  <option key={a.aulaId} value={a.aulaId}>
                    {a.nombre} ({a.ocupacion}/{a.capacidad})
                  </option>
                ))}
              </select>
            </label>

            {exceso && aulaSel && (
              <p className="text-destructive text-sm">
                {t('invitar_dialog.exceso', { capacidad: aulaSel.capacidad })}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">{t('completar_dialog.nombre_label')}</span>
                <input
                  type="text"
                  maxLength={80}
                  autoComplete="off"
                  className="border-border bg-background w-full rounded-md border px-2 py-2 text-sm"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">{t('completar_dialog.apellidos_label')}</span>
                <input
                  type="text"
                  maxLength={80}
                  autoComplete="off"
                  className="border-border bg-background w-full rounded-md border px-2 py-2 text-sm"
                  value={apellidos}
                  onChange={(e) => setApellidos(e.target.value)}
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{t('completar_dialog.email_label')}</span>
              <input
                type="email"
                autoComplete="off"
                className="border-border bg-background w-full rounded-md border px-2 py-2 text-sm"
                placeholder={t('completar_dialog.email_placeholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{t('completar_dialog.parentesco_label')}</span>
              <select
                className="border-border bg-background w-full rounded-md border px-2 py-2 text-sm"
                value={parentesco}
                onChange={(e) => setParentesco(e.target.value)}
              >
                <option value="">{t('completar_dialog.parentesco_placeholder')}</option>
                {parentescoEnum.options.map((p) => (
                  <option key={p} value={p}>
                    {tParentesco(p)}
                  </option>
                ))}
              </select>
            </label>

            {requiereDescripcion && (
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">
                  {t('completar_dialog.descripcion_label')}
                </span>
                <input
                  type="text"
                  maxLength={120}
                  className="border-border bg-background w-full rounded-md border px-2 py-2 text-sm"
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                />
              </label>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
                {t('cancel')}
              </Button>
              <Button
                variant={exceso ? 'destructive' : 'default'}
                onClick={completar}
                disabled={pending || !listo}
              >
                {t('completar_dialog.crear')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function DescartarBoton({
  id,
  nombre,
  disabled,
}: {
  id: string
  nombre: string
  disabled: boolean
}) {
  const t = useTranslations('admin.admisiones')
  const tErrors = useTranslations()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        size="sm"
        variant="ghost"
        className="text-destructive hover:text-destructive"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Trash2Icon className="size-4" />
        {t('borrar')}
      </Button>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>{t('borrar_title')}</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground text-sm">{t('borrar_confirma', { nombre })}</p>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('cancel')}
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await descartarProspecto({ id })
                if (r.success) {
                  toast.success(t('borrado'))
                  setOpen(false)
                  router.refresh()
                } else {
                  toast.error(tErrors(r.error))
                }
              })
            }
          >
            {t('borrar')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
