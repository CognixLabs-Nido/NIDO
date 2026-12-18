'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { AsistenciaDayPicker } from '@/features/asistencia/components/AsistenciaDayPicker'
import { modoDeFecha } from '@/features/asistencia/lib/modo-fecha'
import { cn } from '@/lib/utils'
import { nombreCompleto } from '@/shared/lib/nombre-completo'

import { upsertComida } from '../actions/upsert-comida'
import { upsertSueno } from '../actions/upsert-sueno'
import { hoyMadrid } from '../lib/fecha'
import type { FilaPaseRapido, MenuDelPase, PaseRapidoState } from '../queries/get-pase-rapido'
import type { CantidadComida, CantidadSueno, MomentoComida } from '../schemas/agenda-diaria'

import { ComentarioDeLaFila } from './ComentarioDeLaFila'
import { EscalaCinco } from './escala/EscalaCinco'
import { MOMENTOS } from './SeccionComidas'
import { useGuardar } from './use-guardar'

/** Las cinco pestañas del pase: los cuatro momentos y la siesta (decisión 7 del 2026-12-18). */
export const PESTANAS_PASE = [...MOMENTOS, 'siesta'] as const
export type PestanaPase = (typeof PESTANAS_PASE)[number]

type Valor = { cantidad: CantidadComida | CantidadSueno; comentario: string | null }
type Valores = Record<string, Partial<Record<PestanaPase, Valor>>>

interface Props {
  aulaId: string
  fecha: string
  locale: string
  pestanaInicial: PestanaPase
  estado: PaseRapidoState
}

function valoresIniciales(filas: FilaPaseRapido[]): Valores {
  return Object.fromEntries(
    filas.map((f) => [f.nino.id, { ...f.comidas, ...(f.siesta ? { siesta: f.siesta } : {}) }])
  )
}

/**
 * El pase rápido del aula: una pestaña por momento y la siesta, un niño por fila, cinco símbolos y el comentario.
 * Cada clic guarda, como en la pantalla del niño (decisión 5 del 2026-12-18), con las mismas acciones: una fila por
 * niño y momento en la base, así que lo apuntado aquí y allí es lo mismo. Los ausentes salen al final y atenuados.
 */
export function PaseRapidoCliente({ aulaId, fecha, locale, pestanaInicial, estado }: Props) {
  const t = useTranslations('agenda')
  const tTipos = useTranslations('calendario.tipos')
  const router = useRouter()
  const modo = modoDeFecha(fecha)
  const [pestana, setPestana] = useState<PestanaPase>(pestanaInicial)

  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('momento') !== pestana) {
      url.searchParams.set('momento', pestana)
      window.history.replaceState(window.history.state, '', url.toString())
    }
  }, [pestana])

  return (
    <div className="space-y-4">
      <header className="space-y-3">
        <h1 className="text-h2 text-foreground">{t('pase_rapido.title')}</h1>
        <div role="tablist" aria-label={t('pase_rapido.pestanas')} className="flex flex-wrap gap-2">
          {PESTANAS_PASE.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={p === pestana}
              data-testid={`tab-pase-${p}`}
              onClick={() => setPestana(p)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
                p === pestana
                  ? 'border-primary-500 bg-primary-100 text-primary-800'
                  : 'border-border bg-card text-foreground hover:bg-muted'
              )}
            >
              {p === 'siesta' ? t('secciones.suenos') : t(`momento_opciones.${p}`)}
            </button>
          ))}
        </div>
        <AsistenciaDayPicker
          fecha={fecha}
          hoy={hoyMadrid()}
          modo={modo}
          locale={locale}
          onChange={(nueva) =>
            router.push(
              `/${locale}/teacher/aula/${aulaId}/pase-rapido?fecha=${nueva}&momento=${pestana}`
            )
          }
        />
      </header>

      {estado.kind === 'centro_cerrado' ? (
        <Card>
          <CardContent className="space-y-1 text-center">
            <h3 className="text-foreground font-semibold">
              {t('pase_rapido.centro_cerrado.title')}
            </h3>
            <p className="text-muted-foreground text-sm">
              {t('pase_rapido.centro_cerrado.descripcion', { tipo: tTipos(estado.tipo) })}
            </p>
          </CardContent>
        </Card>
      ) : (
        <TablaDelPase
          key={pestana}
          estado={estado}
          pestana={pestana}
          fecha={fecha}
          soloLectura={modo !== 'hoy'}
        />
      )}
    </div>
  )
}

function TablaDelPase({
  estado,
  pestana,
  fecha,
  soloLectura,
}: {
  estado: Extract<PaseRapidoState, { kind: 'listo' }>
  pestana: PestanaPase
  fecha: string
  soloLectura: boolean
}) {
  const t = useTranslations('agenda')
  const { pending, guardar } = useGuardar()
  const [valores, setValores] = useState<Valores>(() => valoresIniciales(estado.filas))
  const esSiesta = pestana === 'siesta'
  const tipo = esSiesta ? 'sueno' : 'comida'
  const menuId = estado.menu.kind === 'menu' ? estado.menu.menu.id : null

  // En las comidas, solo quien come sólidos (o de quien nadie lo ha dicho, marcado). En la siesta, todos.
  const filas = esSiesta ? estado.filas : estado.filas.filter((f) => f.comeSolidos)
  const sinDatos = esSiesta ? [] : filas.filter((f) => f.sinDatosPedagogicos)

  function apuntar(ninoId: string, valor: Valor) {
    const antes = valores[ninoId]?.[pestana]
    const poner = (v: Valor | undefined) =>
      setValores((prev) => ({ ...prev, [ninoId]: { ...prev[ninoId], [pestana]: v } }))
    poner(valor)
    guardar(
      () =>
        esSiesta
          ? upsertSueno(ninoId, fecha, {
              cantidad: valor.cantidad as CantidadSueno,
              observaciones: valor.comentario,
            })
          : upsertComida(
              ninoId,
              fecha,
              {
                momento: pestana as MomentoComida,
                cantidad: valor.cantidad as CantidadComida,
                descripcion: valor.comentario,
              },
              menuId
            ),
      () => poner(antes)
    )
  }

  const faltan = filas.filter((f) => !f.ausente && !valores[f.nino.id]?.[pestana])
  const todo = esSiesta ? 'toda' : 'todo'

  return (
    <div className="space-y-3" aria-busy={pending}>
      {!esSiesta && <MenuArriba menu={estado.menu} momento={pestana as MomentoComida} />}
      {!esSiesta && estado.sinComprobarSolidos.length > 0 && (
        <div
          role="alert"
          data-testid="aviso-sin-comprobar-solidos"
          className="border-destructive/40 bg-destructive/10 text-foreground rounded-md border p-3 text-sm"
        >
          {t('pase_rapido.sin_comprobar_solidos', {
            nombres: estado.sinComprobarSolidos.map((n) => nombreCompleto(n)).join(', '),
          })}
        </div>
      )}
      {sinDatos.length > 0 && (
        <div
          role="status"
          data-testid="aviso-sin-datos-pedagogicos"
          className="border-accent-warm-300 bg-accent-warm-100 text-accent-warm-800 rounded-md border p-3 text-sm"
        >
          {t('pase_rapido.sin_datos_pedagogicos', {
            nombres: sinDatos.map((f) => nombreCompleto(f.nino)).join(', '),
          })}
        </div>
      )}
      {soloLectura && (
        <p className="text-muted-foreground text-sm" data-testid="pase-solo-lectura">
          {t('pase_rapido.solo_lectura')}
        </p>
      )}

      {filas.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="pase-sin-ninos">
          {estado.filas.length === 0
            ? t('pase_rapido.sin_ninos')
            : t('pase_rapido.sin_ninos_solidos')}
        </p>
      ) : (
        <>
          {!soloLectura && faltan.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              data-testid="pase-todo-a-quien-falta"
              onClick={() => {
                for (const f of faltan) apuntar(f.nino.id, { cantidad: todo, comentario: null })
              }}
            >
              {t('pase_rapido.todo_a_quien_falta', {
                valor: t(`cantidad_${tipo}_opciones.${todo}`),
              })}
            </Button>
          )}
          <ul
            className="divide-border divide-y rounded-lg border"
            aria-label={t('pase_rapido.title')}
          >
            {filas.map((f) => {
              const v = valores[f.nino.id]?.[pestana]
              const nombre = nombreCompleto(f.nino)
              return (
                <li
                  key={f.nino.id}
                  data-testid={`pase-fila-${f.nino.id}`}
                  data-ausente={f.ausente || undefined}
                  className={cn(
                    'grid gap-2 p-2 md:grid-cols-[minmax(10rem,1fr)_auto_minmax(10rem,1fr)] md:items-center',
                    f.ausente && 'opacity-50'
                  )}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-foreground font-medium">{nombre}</span>
                    {f.ausente && <Badge variant="secondary">{t('pase_rapido.ausente')}</Badge>}
                    {f.alergiaGrave && (
                      <Badge variant="destructive">{t('pase_rapido.alergia_grave')}</Badge>
                    )}
                    {!esSiesta && f.sinDatosPedagogicos && (
                      <Badge variant="warm">{t('pase_rapido.sin_datos_badge')}</Badge>
                    )}
                  </div>
                  <EscalaCinco
                    tipo={tipo}
                    valor={(v?.cantidad ?? null) as never}
                    etiqueta={nombre}
                    disabled={soloLectura}
                    onElegir={(cantidad: CantidadComida | CantidadSueno) =>
                      apuntar(f.nino.id, { cantidad, comentario: v?.comentario ?? null })
                    }
                    testId={`pase-${pestana}-${f.nino.id}`}
                  />
                  <ComentarioDeLaFila
                    key={`${v ? 1 : 0}`}
                    valor={v?.comentario ?? null}
                    hayCantidad={Boolean(v)}
                    disabled={soloLectura}
                    etiqueta={t('comentario.de', { momento: nombre })}
                    onGuardar={(comentario) =>
                      v && apuntar(f.nino.id, { cantidad: v.cantidad, comentario })
                    }
                    testId={`pase-comentario-${pestana}-${f.nino.id}`}
                  />
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

/** El menú del momento, arriba, si lo hay; si no, una línea que lo dice. Nunca bloquea (decisión 2). */
function MenuArriba({ menu, momento }: { menu: MenuDelPase; momento: MomentoComida }) {
  const t = useTranslations('agenda.pase_rapido.menu')
  if (menu.kind !== 'menu')
    return (
      <p className="text-muted-foreground text-sm" data-testid="pase-menu-ausente">
        {t(menu.kind)}
      </p>
    )
  const m = menu.menu
  const texto =
    momento === 'comida'
      ? [m.comida_primero, m.comida_segundo, m.comida_postre].filter(Boolean).join(' · ')
      : momento === 'desayuno'
        ? m.desayuno
        : momento === 'media_manana'
          ? m.media_manana
          : m.merienda
  return (
    <div
      className="bg-primary-50 border-primary-200 rounded-2xl border p-3 text-sm"
      data-testid="pase-menu"
    >
      <span className="text-muted-foreground">{t('titulo')}: </span>
      <span className="text-foreground">{texto || t('vacio')}</span>
    </div>
  )
}
