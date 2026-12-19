'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { modoDeFecha } from '@/features/asistencia/lib/modo-fecha'

import { upsertSueno } from '../actions/upsert-sueno'
import type { FilaSiesta, SiestaState } from '../queries/get-siesta'
import type { CantidadSueno } from '../schemas/agenda-diaria'

import { CabeceraDelDia, CentroCerrado, ListaDelDia, type ValorDelDia } from './ListaDelDia'
import { useGuardar } from './use-guardar'

interface Props {
  aulaId: string
  fecha: string
  locale: string
  estado: SiestaState
}

/** Siesta (decisión del 2026-12-19): sin pestañas ni menú, todos los niños del aula, un clic guarda. */
export function SiestaCliente({ aulaId, fecha, locale, estado }: Props) {
  const tTarjetas = useTranslations('teacher.aula.tarjetas')
  const router = useRouter()
  const modo = modoDeFecha(fecha)

  return (
    <div className="space-y-4">
      <CabeceraDelDia
        titulo={tTarjetas('siesta')}
        fecha={fecha}
        modo={modo}
        locale={locale}
        alCambiarDia={(nueva) =>
          router.push(`/${locale}/teacher/aula/${aulaId}/siesta?fecha=${nueva}`)
        }
      />
      {estado.kind === 'centro_cerrado' ? (
        <CentroCerrado tipo={estado.tipo} />
      ) : (
        <TablaDeLaSiesta filas={estado.filas} fecha={fecha} soloLectura={modo !== 'hoy'} />
      )}
    </div>
  )
}

function TablaDeLaSiesta({
  filas,
  fecha,
  soloLectura,
}: {
  filas: FilaSiesta[]
  fecha: string
  soloLectura: boolean
}) {
  const tTarjetas = useTranslations('teacher.aula.tarjetas')
  const tLista = useTranslations('agenda.lista_del_dia')
  const { pending, guardar } = useGuardar()
  const [valores, setValores] = useState<Record<string, ValorDelDia | undefined>>(() =>
    Object.fromEntries(filas.map((f) => [f.nino.id, f.siesta ?? undefined]))
  )

  function apuntar(ninoId: string, valor: ValorDelDia) {
    const antes = valores[ninoId]
    const poner = (v: ValorDelDia | undefined) => setValores((prev) => ({ ...prev, [ninoId]: v }))
    poner(valor)
    guardar(
      () =>
        upsertSueno(ninoId, fecha, {
          cantidad: valor.cantidad as CantidadSueno,
          observaciones: valor.comentario,
        }),
      () => poner(antes)
    )
  }

  return (
    <div className="space-y-3" aria-busy={pending}>
      <ListaDelDia
        prefijo="siesta"
        escala="siesta"
        tipo="sueno"
        titulo={tTarjetas('siesta')}
        filas={filas}
        valores={valores}
        apuntar={apuntar}
        soloLectura={soloLectura}
        pending={pending}
        vacio={tLista('sin_ninos')}
      />
    </div>
  )
}
