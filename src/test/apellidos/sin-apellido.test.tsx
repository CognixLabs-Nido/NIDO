import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { NinoAgendaResumen } from '@/features/agenda-diaria/types'
import { NinoAgendaCard } from '@/features/agenda-diaria/components/NinoAgendaCard'
import { iniciales, nombreCompleto } from '@/shared/lib/nombre-completo'

/**
 * Un niño sin primer apellido tiene `ninos.apellidos` NULL (columna generada, 20270112120000). Los tipos
 * escritos a mano decían `apellidos: string`, y con eso una plantilla imprimía «Ana null» y
 * `apellidos.charAt(0)` tiraba la tarjeta del niño en la agenda del aula (decisión del 2026-12-17: «la
 * próxima vez que aparezca un apellidos: string hay que medir qué pasa, no suponerlo»). La clase la
 * vigila `scripts/check-apellidos-null.mjs`; aquí, el helper y la tarjeta que se caía. Fixtures ficticios.
 */
vi.mock('next-intl', () => ({ useTranslations: () => (k: string) => k }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/features/agenda-diaria/actions/fetch-agenda-del-dia', () => ({
  fetchAgendaDelDia: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/features/agenda-diaria/components/NinoAgendaPanel', () => ({
  NinoAgendaPanel: () => null,
}))
vi.mock('@/features/ninos/components/TarjetaSanitariaButton', () => ({
  TarjetaSanitariaButton: () => null,
}))
vi.mock('@/features/familias/components/LlamarFamiliaButton', () => ({
  LlamarFamiliaButton: () => null,
}))

function resumen(apellidos: string | null): NinoAgendaResumen {
  return {
    nino: { id: 'n-1', nombre: 'Ana', apellidos, fecha_nacimiento: '2025-01-01', foto_url: null },
    agenda_id: null,
    counts: { comidas: 0, biberones: 0, suenos: 0, deposiciones: 0 },
    alertas: { alergia_grave: false, medicacion: false },
  } as unknown as NinoAgendaResumen
}

function pintar(apellidos: string | null) {
  render(
    <NinoAgendaCard
      resumen={resumen(apellidos)}
      fecha="2026-12-17"
      locale="es"
      diaCerrado={false}
      expanded={false}
      onToggle={() => {}}
      refreshKey={0}
      rol="profe"
    />
  )
}

describe('nombreCompleto e iniciales', () => {
  it('con apellidos, el nombre entero; sin ellos, solo el nombre, nunca «null»', () => {
    expect(nombreCompleto({ nombre: 'Ana', apellidos: 'Demo Pruebas' })).toBe('Ana Demo Pruebas')
    expect(nombreCompleto({ nombre: 'Ana', apellidos: null })).toBe('Ana')
    expect(nombreCompleto({ nombre: 'Ana', apellidos: '' })).toBe('Ana')
  })

  it('las iniciales, sin apellidos la del nombre, y «?» sin nada', () => {
    expect(iniciales({ nombre: 'ana', apellidos: 'demo' })).toBe('AD')
    expect(iniciales({ nombre: 'Ana', apellidos: null })).toBe('A')
    expect(iniciales({ nombre: '', apellidos: null })).toBe('?')
  })
})

describe('NinoAgendaCard sin primer apellido', () => {
  it('premisa: con apellidos, la tarjeta pinta las dos iniciales', () => {
    pintar('Demo')
    expect(screen.getByText('AD')).toBeInTheDocument()
  })

  it('sin apellidos, la tarjeta sale con la inicial del nombre y sin «null»', () => {
    pintar(null)
    expect(screen.getByText('A')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('null')
  })
})
