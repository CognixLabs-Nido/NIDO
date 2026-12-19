'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

import { modoDeFecha } from '@/features/asistencia/lib/modo-fecha'
import { cn } from '@/lib/utils'
import { nombreCompleto } from '@/shared/lib/nombre-completo'

import { upsertComida } from '../actions/upsert-comida'
import { MOMENTOS_COMEDOR } from '../lib/momentos-comedor'
import type { ComedorState, FilaComedor, MenuDelComedor } from '../queries/get-comedor'
import type { CantidadComida, MomentoComida } from '../schemas/agenda-diaria'

import { CabeceraDelDia, CentroCerrado, ListaDelDia, type ValorDelDia } from './ListaDelDia'
import { useGuardar } from './use-guardar'

type Valores = Record<string, Partial<Record<MomentoComida, ValorDelDia>>>

interface Props {
  aulaId: string
  fecha: string
  locale: string
  momentoInicial: MomentoComida
  estado: ComedorState
}

function valoresIniciales(filas: FilaComedor[]): Valores {
  return Object.fromEntries(filas.map((f) => [f.nino.id, { ...f.comidas }]))
}

/**
 * Comedor (decisión del 2026-12-19): una pestaña por momento —desayuno, media mañana, comida y merienda—, el menú del
 * momento arriba y un niño por fila. Solo salen los que comen sólidos, y los que nadie ha dicho, marcados.
 */
export function ComedorCliente({ aulaId, fecha, locale, momentoInicial, estado }: Props) {
  const t = useTranslations('agenda')
  const tTarjetas = useTranslations('teacher.aula.tarjetas')
  const router = useRouter()
  const modo = modoDeFecha(fecha)
  const [momento, setMomento] = useState<MomentoComida>(momentoInicial)

  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('momento') !== momento) {
      url.searchParams.set('momento', momento)
      window.history.replaceState(window.history.state, '', url.toString())
    }
  }, [momento])

  return (
    <div className="space-y-4">
      <CabeceraDelDia
        titulo={tTarjetas('comedor')}
        fecha={fecha}
        modo={modo}
        locale={locale}
        alCambiarDia={(nueva) =>
          router.push(`/${locale}/teacher/aula/${aulaId}/comedor?fecha=${nueva}&momento=${momento}`)
        }
      >
        <div role="tablist" aria-label={t('comedor.momentos')} className="flex flex-wrap gap-2">
          {MOMENTOS_COMEDOR.map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={m === momento}
              data-testid={`tab-comedor-${m}`}
              onClick={() => setMomento(m)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
                m === momento
                  ? 'border-primary-500 bg-primary-100 text-primary-800'
                  : 'border-border bg-card text-foreground hover:bg-muted'
              )}
            >
              {t(`momento_opciones.${m}`)}
            </button>
          ))}
        </div>
      </CabeceraDelDia>

      {estado.kind === 'centro_cerrado' ? (
        <CentroCerrado tipo={estado.tipo} />
      ) : (
        <TablaDelComedor
          key={momento}
          estado={estado}
          momento={momento}
          fecha={fecha}
          soloLectura={modo !== 'hoy'}
        />
      )}
    </div>
  )
}

function TablaDelComedor({
  estado,
  momento,
  fecha,
  soloLectura,
}: {
  estado: Extract<ComedorState, { kind: 'listo' }>
  momento: MomentoComida
  fecha: string
  soloLectura: boolean
}) {
  const t = useTranslations('agenda.comedor')
  const tTarjetas = useTranslations('teacher.aula.tarjetas')
  const tLista = useTranslations('agenda.lista_del_dia')
  const { pending, guardar } = useGuardar()
  const [valores, setValores] = useState<Valores>(() => valoresIniciales(estado.filas))
  const menuId = estado.menu.kind === 'menu' ? estado.menu.menu.id : null

  // Solo quien come sólidos (o de quien nadie lo ha dicho, marcado).
  const filas = estado.filas.filter((f) => f.comeSolidos)
  const sinDatos = filas.filter((f) => f.sinDatosPedagogicos)

  function apuntar(ninoId: string, valor: ValorDelDia) {
    const antes = valores[ninoId]?.[momento]
    const poner = (v: ValorDelDia | undefined) =>
      setValores((prev) => ({ ...prev, [ninoId]: { ...prev[ninoId], [momento]: v } }))
    poner(valor)
    guardar(
      () =>
        upsertComida(
          ninoId,
          fecha,
          {
            momento,
            cantidad: valor.cantidad as CantidadComida,
            descripcion: valor.comentario,
          },
          menuId
        ),
      () => poner(antes)
    )
  }

  return (
    <div className="space-y-3" aria-busy={pending}>
      <MenuArriba menu={estado.menu} momento={momento} />
      {estado.sinComprobarSolidos.length > 0 && (
        <div
          role="alert"
          data-testid="aviso-sin-comprobar-solidos"
          className="border-destructive/40 bg-destructive/10 text-foreground rounded-md border p-3 text-sm"
        >
          {t('sin_comprobar_solidos', {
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
          {t('sin_datos_pedagogicos', {
            nombres: sinDatos.map((f) => nombreCompleto(f.nino)).join(', '),
          })}
        </div>
      )}
      <ListaDelDia
        prefijo="comedor"
        escala={`comedor-${momento}`}
        tipo="comida"
        titulo={tTarjetas('comedor')}
        filas={filas}
        valores={Object.fromEntries(filas.map((f) => [f.nino.id, valores[f.nino.id]?.[momento]]))}
        apuntar={apuntar}
        soloLectura={soloLectura}
        pending={pending}
        vacio={estado.filas.length === 0 ? tLista('sin_ninos') : t('sin_ninos_solidos')}
      />
    </div>
  )
}

/** El menú del momento, arriba, si lo hay; si no, una línea que lo dice. Nunca bloquea (decisión 2 del 2026-12-18). */
function MenuArriba({ menu, momento }: { menu: MenuDelComedor; momento: MomentoComida }) {
  const t = useTranslations('agenda.comedor.menu')
  if (menu.kind !== 'menu')
    return (
      <p className="text-muted-foreground text-sm" data-testid="comedor-menu-ausente">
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
      data-testid="comedor-menu"
    >
      <span className="text-muted-foreground">{t('titulo')}: </span>
      <span className="text-foreground">{texto || t('vacio')}</span>
    </div>
  )
}
