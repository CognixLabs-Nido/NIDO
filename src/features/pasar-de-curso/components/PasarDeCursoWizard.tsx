'use client'

import { useState, useTransition } from 'react'

import { AlertTriangleIcon, ChevronDownIcon, ChevronRightIcon } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { useFormatter, useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

import { asignarAulaPropuesta } from '../actions/asignar-aula-propuesta'
import { confirmarRollover } from '../actions/confirmar-rollover'
import { copiarConfigCurso } from '../actions/copiar-config-curso'
import { darDeBajaMatriculaAjena } from '../actions/dar-de-baja-matricula-ajena'
import { descartarPropuesta } from '../actions/descartar-propuesta'
import { marcarFinaliza } from '../actions/marcar-finaliza'
import { proponerMatriculas } from '../actions/proponer-matriculas'
import type { MatriculaAjena } from '../queries/get-sin-resolver'
import type { EstadoRollover, FilaRollover, ResultadoPropuesta } from '../types'

interface Props {
  estado: EstadoRollover
  preview: ResultadoPropuesta
  filas: FilaRollover[]
  /**
   * Matrículas del curso que se cierra cuyo niño ya es de otro centro: bloquean el cierre y Dirección no
   * lee al niño. Se enseñan con su aula y su fecha, y se dan de baja (`20270214120000`).
   */
  ajenas: MatriculaAjena[]
  planificados: { id: string; nombre: string }[]
  /** La admin del centro: confirma (cierra el curso). Una directora prepara, pero no confirma. */
  puedeConfirmar: boolean
}

/** Destinos no-aula del `<select>` por fila. */
const FINALIZA = '__finaliza__'
const SIN_MARCAR = '__sin_marcar__'

export function PasarDeCursoWizard({
  estado,
  preview,
  filas,
  ajenas,
  planificados,
  puedeConfirmar,
}: Props) {
  const t = useTranslations('admin.pasarDeCurso')
  const tErrors = useTranslations()
  const router = useRouter()
  const pathname = usePathname()
  const [pending, start] = useTransition()

  const cursoId = estado.cursoDestino.id
  const yaConfirmado = estado.cursoDestino.estado !== 'planificado'
  const aulas = estado.aulasDestino.map((a) => ({ id: a.aula_id, nombre: a.nombre }))

  // Ocupación persistida (pendientes) por aula → aforo.
  const ocupacion = new Map<string, number>()
  for (const p of estado.pendientes) ocupacion.set(p.aula_id, (ocupacion.get(p.aula_id) ?? 0) + 1)

  // F-3-A: miembros de "Finaliza" y niños aún sin destino (bloquean confirmar).
  const finalizados = filas.filter((f) => f.accion === 'finaliza')
  const sinResolver = filas.filter((f) => f.accion === 'sin_resolver').length
  // Las matrículas de niños que ya no son del centro bloquean el cierre igual que un niño sin destino.
  const bloquean = sinResolver + ajenas.length

  const run = (fn: () => Promise<{ success: boolean; error?: string }>, okMsg: string) =>
    start(async () => {
      const r = await fn()
      if (r.success) {
        toast.success(okMsg)
        router.refresh()
      } else {
        toast.error(tErrors(r.error ?? 'rollover.errors.proponer_fallo'))
      }
    })

  return (
    <div className="space-y-6">
      {planificados.length > 1 && (
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('curso_destino')}</span>
          <select
            className="border-border bg-background rounded-md border px-2 py-1 text-sm"
            value={cursoId}
            onChange={(e) => router.push(`${pathname}?curso=${e.target.value}`)}
          >
            {planificados.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* Paso 1 — copiar configuración */}
      <Card className="space-y-3 p-4">
        <h2 className="text-foreground font-semibold">{t('paso_config')}</h2>
        <p className="text-muted-foreground text-sm">
          {t('aulas_configuradas', { n: estado.aulasDestino.length })}
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={pending || yaConfirmado}
          onClick={() =>
            run(
              () => copiarConfigCurso({ curso_destino_id: cursoId, incluir_personal: true }),
              t('config_copiada')
            )
          }
        >
          {t('copiar_config')}
        </Button>
      </Card>

      {/* Paso 2 — proponer matrículas */}
      <Card className="space-y-3 p-4">
        <h2 className="text-foreground font-semibold">{t('paso_proponer')}</h2>
        <p className="text-muted-foreground text-sm">
          {t('resumen_propuesta', {
            pendientes: estado.pendientes.length,
            porGenerar: preview.propuestas.length,
            graduados: preview.graduados.length,
            revisar: preview.requiereEleccion.length,
          })}
        </p>
        <Button
          size="sm"
          disabled={pending || yaConfirmado || estado.aulasDestino.length === 0}
          onClick={() =>
            run(() => proponerMatriculas({ curso_destino_id: cursoId }), t('propuestas_generadas'))
          }
        >
          {t('proponer')}
        </Button>
      </Card>

      {/* Ocupación por destino (aulas + Finaliza) */}
      {estado.aulasDestino.length > 0 && (
        <Card className="space-y-2 p-4">
          <h2 className="text-foreground font-semibold">{t('por_aula')}</h2>
          <ul className="space-y-1 text-sm">
            {estado.aulasDestino.map((a) => {
              const n = ocupacion.get(a.aula_id) ?? 0
              const exceso = n > a.capacidad
              return (
                <li key={a.aula_id} className="flex items-center gap-2">
                  <span className="text-foreground">{a.nombre}</span>
                  <Badge variant={exceso ? 'destructive' : 'secondary'}>
                    {n} / {a.capacidad}
                  </Badge>
                  {exceso && <AlertTriangleIcon className="text-destructive size-4" />}
                </li>
              )
            })}
          </ul>
          {/* F-3-A: "Finaliza" como destino más (sin aforo, solo recuento + miembros). */}
          <FinalizaContenedor
            miembros={finalizados}
            aulas={aulas}
            cursoId={cursoId}
            disabled={pending || yaConfirmado}
            onDone={() => router.refresh()}
          />
        </Card>
      )}

      {/* Paso 3 — tabla de revisión (1 fila por niño) */}
      <Card className="space-y-3 p-4">
        <h2 className="text-foreground font-semibold">{t('paso_revisar')}</h2>
        {filas.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('sin_ninos')}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('col_nino')}</TableHead>
                <TableHead>{t('col_aula_actual')}</TableHead>
                <TableHead>{t('col_aula_propuesta')}</TableHead>
                <TableHead>{t('col_accion')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.map((fila) => (
                <FilaTabla
                  key={fila.nino_id}
                  fila={fila}
                  aulas={aulas}
                  cursoId={cursoId}
                  disabled={pending || yaConfirmado}
                  onDone={() => router.refresh()}
                />
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Matrículas de niños que ya no son del centro: bloquean el cierre y se dan de baja aquí. */}
      {!yaConfirmado && ajenas.length > 0 && (
        <MatriculasAjenas ajenas={ajenas} disabled={pending} onDone={() => router.refresh()} />
      )}

      {/* Confirmar / descartar */}
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <Button
          size="sm"
          variant="ghost"
          disabled={pending || yaConfirmado || estado.pendientes.length + finalizados.length === 0}
          onClick={() =>
            run(() => descartarPropuesta({ curso_destino_id: cursoId }), t('descartada'))
          }
        >
          {t('descartar')}
        </Button>
        <div className="flex items-center gap-3">
          {!yaConfirmado && sinResolver > 0 && (
            <span className="text-destructive text-sm">
              {t('faltan_destino', { n: sinResolver })}
            </span>
          )}
          {!yaConfirmado && ajenas.length > 0 && (
            <span className="text-destructive text-sm">
              {t('faltan_ajenas', { n: ajenas.length })}
            </span>
          )}
          {!yaConfirmado && !puedeConfirmar ? (
            <span className="text-muted-foreground text-sm">{t('confirmar_solo_admin')}</span>
          ) : (
            <Button
              disabled={pending || yaConfirmado || bloquean > 0}
              onClick={() =>
                run(() => confirmarRollover({ curso_destino_id: cursoId }), t('confirmado'))
              }
            >
              {yaConfirmado ? t('ya_confirmado') : t('confirmar')}
            </Button>
          )}
        </div>
      </Card>
    </div>
  )
}

/**
 * Una matrícula cuyo niño ya no es del centro: sin su nombre (Dirección no lo lee), con el aula y la fecha
 * de alta, y el botón que la da de baja.
 */
function MatriculasAjenas({
  ajenas,
  disabled,
  onDone,
}: {
  ajenas: MatriculaAjena[]
  disabled: boolean
  onDone: () => void
}) {
  const t = useTranslations('admin.pasarDeCurso')
  const tErrors = useTranslations()
  const format = useFormatter()
  const [pending, start] = useTransition()

  const darDeBaja = (matriculaId: string) =>
    start(async () => {
      const r = await darDeBajaMatriculaAjena({ matricula_id: matriculaId })
      if (r.success) {
        toast.success(t('ajena_baja_hecha'))
        onDone()
      } else {
        toast.error(tErrors(r.error ?? 'rollover.errors.baja_ajena_fallo'))
      }
    })

  return (
    <Card className="border-destructive space-y-3 p-4">
      <h2 className="text-foreground flex items-center gap-2 font-semibold">
        <AlertTriangleIcon className="text-destructive size-4" />
        {t('ajenas_titulo')}
      </h2>
      <p className="text-muted-foreground text-sm">{t('ajenas_explicacion')}</p>
      <ul className="space-y-2">
        {ajenas.map((a) => (
          <li key={a.matricula_id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-foreground text-sm">
              {t('ajena_fila', {
                aula: a.aula,
                // La fecha de alta es un día, sin hora: medianoche UTC leída en UTC no cambia de día.
                fecha: format.dateTime(new Date(`${a.fecha_alta}T00:00:00Z`), {
                  dateStyle: 'long',
                  timeZone: 'UTC',
                }),
              })}
            </span>
            <Button
              size="sm"
              variant="destructive"
              disabled={disabled || pending}
              onClick={() => darDeBaja(a.matricula_id)}
            >
              {t('ajena_dar_baja')}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function nombreNino(item: { nombre: string; apellidos: string | null }): string {
  return `${item.nombre} ${item.apellidos ?? ''}`.trim()
}

/** Contenedor "Finaliza": recuento + lista desplegable de miembros, cada uno reasignable a un aula. */
function FinalizaContenedor({
  miembros,
  aulas,
  cursoId,
  disabled,
  onDone,
}: {
  miembros: FilaRollover[]
  aulas: { id: string; nombre: string }[]
  cursoId: string
  disabled: boolean
  onDone: () => void
}) {
  const t = useTranslations('admin.pasarDeCurso')
  const tErrors = useTranslations()
  const [abierto, setAbierto] = useState(false)
  const [pending, start] = useTransition()

  const reasignar = (ninoId: string, aulaId: string) =>
    start(async () => {
      const r = await asignarAulaPropuesta({
        curso_destino_id: cursoId,
        nino_id: ninoId,
        aula_id: aulaId,
      })
      if (r.success) {
        toast.success(t('asignada'))
        onDone()
      } else {
        toast.error(tErrors(r.error ?? 'rollover.errors.asignar_fallo'))
      }
    })

  return (
    <div className="border-border/60 border-t pt-2">
      <button
        type="button"
        className="flex items-center gap-1.5 text-sm"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
      >
        {abierto ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />}
        <span className="text-foreground font-medium">{t('finaliza_titulo')}</span>
        <Badge variant="secondary">{miembros.length}</Badge>
      </button>
      {abierto &&
        (miembros.length === 0 ? (
          <p className="text-muted-foreground mt-2 pl-6 text-sm">{t('finaliza_vacio')}</p>
        ) : (
          <ul className="mt-2 space-y-1 pl-6 text-sm">
            {miembros.map((m) => (
              <li key={m.nino_id} className="flex items-center gap-2">
                <span className="text-foreground">{nombreNino(m)}</span>
                <select
                  className="border-border bg-background ml-auto rounded-md border px-2 py-1 text-sm"
                  value={SIN_MARCAR}
                  disabled={disabled || pending}
                  onChange={(e) => reasignar(m.nino_id, e.target.value)}
                >
                  <option value={SIN_MARCAR} disabled>
                    {t('reasignar_aula')}
                  </option>
                  {aulas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        ))}
    </div>
  )
}

function FilaTabla({
  fila,
  aulas,
  cursoId,
  disabled,
  onDone,
}: {
  fila: FilaRollover
  aulas: { id: string; nombre: string }[]
  cursoId: string
  disabled: boolean
  onDone: () => void
}) {
  const t = useTranslations('admin.pasarDeCurso')
  const tErrors = useTranslations()
  const [pending, start] = useTransition()

  // Valor del <select>: aula real (continua), FINALIZA, o placeholder no seleccionable.
  const valor =
    fila.accion === 'continua'
      ? (fila.aula_propuesta_id ?? SIN_MARCAR)
      : fila.accion === 'finaliza'
        ? FINALIZA
        : SIN_MARCAR

  const cambiar = (nuevo: string) =>
    start(async () => {
      const r =
        nuevo === FINALIZA
          ? await marcarFinaliza({ curso_destino_id: cursoId, nino_id: fila.nino_id })
          : await asignarAulaPropuesta({
              curso_destino_id: cursoId,
              nino_id: fila.nino_id,
              aula_id: nuevo,
            })
      if (r.success) {
        toast.success(nuevo === FINALIZA ? t('marcado_finaliza') : t('asignada'))
        onDone()
      } else {
        toast.error(tErrors(r.error ?? 'rollover.errors.asignar_fallo'))
      }
    })

  return (
    <TableRow>
      <TableCell className="font-medium">{nombreNino(fila)}</TableCell>
      <TableCell className="text-muted-foreground">
        {fila.aula_actual_nombre ?? t('sin_aula')}
      </TableCell>
      <TableCell>
        <select
          className="border-border bg-background rounded-md border px-2 py-1 text-sm"
          value={valor}
          disabled={disabled || pending}
          onChange={(e) => cambiar(e.target.value)}
        >
          {/* Placeholder no seleccionable para "sin marcar". */}
          {fila.accion === 'sin_resolver' && (
            <option value={SIN_MARCAR} disabled>
              {t('sin_marcar')}
            </option>
          )}
          {aulas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nombre}
            </option>
          ))}
          <option value={FINALIZA}>{t('opcion_finaliza')}</option>
        </select>
      </TableCell>
      <TableCell>
        {fila.accion === 'finaliza' ? (
          <Badge variant="secondary">{t('finaliza')}</Badge>
        ) : fila.accion === 'sin_resolver' ? (
          <Badge variant="destructive">{t('sin_resolver')}</Badge>
        ) : (
          <Badge variant="outline">{t('continua')}</Badge>
        )}
      </TableCell>
    </TableRow>
  )
}
