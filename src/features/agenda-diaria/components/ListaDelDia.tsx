'use client'

import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { AsistenciaDayPicker } from '@/features/asistencia/components/AsistenciaDayPicker'
import type { modoDeFecha } from '@/features/asistencia/lib/modo-fecha'
import { cn } from '@/lib/utils'
import { nombreCompleto } from '@/shared/lib/nombre-completo'

import { hoyMadrid } from '../lib/fecha'
import type { NinoDelDia, TipoDia } from '../queries/leer-aula-del-dia'
import type { CantidadComida, CantidadSueno } from '../schemas/agenda-diaria'

import { ComentarioDeLaFila } from './ComentarioDeLaFila'
import { EscalaCinco } from './escala/EscalaCinco'

export type ValorDelDia = { cantidad: CantidadComida | CantidadSueno; comentario: string | null }

export interface FilaDeLaLista {
  nino: NinoDelDia
  alergiaGrave: boolean
  ausente: boolean
  /** Solo en Comedor: nadie ha dicho si come sólidos. */
  sinDatosPedagogicos?: boolean
}

/** El título de la pantalla, sus pestañas si las tiene, y el día (Comedor y Siesta, decisión del 2026-12-19). */
export function CabeceraDelDia({
  titulo,
  fecha,
  modo,
  locale,
  alCambiarDia,
  children,
}: {
  titulo: string
  fecha: string
  modo: ReturnType<typeof modoDeFecha>
  locale: string
  alCambiarDia: (nueva: string) => void
  children?: ReactNode
}) {
  return (
    <header className="space-y-3">
      <h1 className="text-h2 text-foreground">{titulo}</h1>
      {children}
      <AsistenciaDayPicker
        fecha={fecha}
        hoy={hoyMadrid()}
        modo={modo}
        locale={locale}
        onChange={alCambiarDia}
      />
    </header>
  )
}

export function CentroCerrado({ tipo }: { tipo: TipoDia }) {
  const t = useTranslations('agenda.lista_del_dia.centro_cerrado')
  const tTipos = useTranslations('calendario.tipos')
  return (
    <Card>
      <CardContent className="space-y-1 text-center">
        <h3 className="text-foreground font-semibold">{t('title')}</h3>
        <p className="text-muted-foreground text-sm">{t('descripcion', { tipo: tTipos(tipo) })}</p>
      </CardContent>
    </Card>
  )
}

/**
 * Un niño por fila, cinco símbolos y el comentario. Cada clic guarda (decisión 5 del 2026-12-18), con las mismas
 * acciones que la agenda del niño: lo apuntado aquí y allí es lo mismo. Los ausentes salen al final y atenuados.
 *
 * `prefijo` y `escala` dan los `data-testid`: `${prefijo}-fila-<niño>`, `${prefijo}-todo-a-quien-falta`, la escala
 * `${escala}-<niño>` y su comentario `${escala}-comentario-<niño>`.
 */
export function ListaDelDia({
  prefijo,
  escala,
  tipo,
  titulo,
  filas,
  valores,
  apuntar,
  soloLectura,
  pending,
  vacio,
}: {
  prefijo: 'comedor' | 'siesta'
  escala: string
  tipo: 'comida' | 'sueno'
  titulo: string
  filas: FilaDeLaLista[]
  valores: Record<string, ValorDelDia | undefined>
  apuntar: (ninoId: string, valor: ValorDelDia) => void
  soloLectura: boolean
  pending: boolean
  vacio: string
}) {
  const t = useTranslations('agenda')
  const tLista = useTranslations('agenda.lista_del_dia')
  const faltan = filas.filter((f) => !f.ausente && !valores[f.nino.id])
  const todo = tipo === 'sueno' ? 'toda' : 'todo'

  return (
    <>
      {soloLectura && (
        <p className="text-muted-foreground text-sm" data-testid={`${prefijo}-solo-lectura`}>
          {tLista('solo_lectura')}
        </p>
      )}
      {filas.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid={`${prefijo}-sin-ninos`}>
          {vacio}
        </p>
      ) : (
        <>
          {!soloLectura && faltan.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              data-testid={`${prefijo}-todo-a-quien-falta`}
              onClick={() => {
                for (const f of faltan) apuntar(f.nino.id, { cantidad: todo, comentario: null })
              }}
            >
              {tLista('todo_a_quien_falta', { valor: t(`cantidad_${tipo}_opciones.${todo}`) })}
            </Button>
          )}
          <ul className="divide-border divide-y rounded-lg border" aria-label={titulo}>
            {filas.map((f) => {
              const v = valores[f.nino.id]
              const nombre = nombreCompleto(f.nino)
              return (
                <li
                  key={f.nino.id}
                  data-testid={`${prefijo}-fila-${f.nino.id}`}
                  data-ausente={f.ausente || undefined}
                  className={cn(
                    'grid gap-2 p-2 md:grid-cols-[minmax(10rem,1fr)_auto_minmax(10rem,1fr)] md:items-center',
                    f.ausente && 'opacity-50'
                  )}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-foreground font-medium">{nombre}</span>
                    {f.ausente && <Badge variant="secondary">{tLista('ausente')}</Badge>}
                    {f.alergiaGrave && (
                      <Badge variant="destructive">{tLista('alergia_grave')}</Badge>
                    )}
                    {f.sinDatosPedagogicos && (
                      <Badge variant="warm">{t('comedor.sin_datos_badge')}</Badge>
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
                    testId={`${escala}-${f.nino.id}`}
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
                    testId={`${escala}-comentario-${f.nino.id}`}
                  />
                </li>
              )
            })}
          </ul>
        </>
      )}
    </>
  )
}
