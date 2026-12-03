'use client'

/**
 * Doble del `Select` de base-ui para los tests de jsdom, donde el real no se puede conducir (portales y
 * pointer events; ver GestionarPersonalDialog.test.tsx). Uso: `vi.mock('@/components/ui/select', () =>
 * import('@/test/mocks/select-nativo'))`.
 *
 * Cada `Select` pinta un `<select>` nativo con el `data-testid` de su `SelectTrigger`, sus `SelectItem` como
 * opciones, y una opción vacía con el placeholder de su `SelectValue` mientras no hay valor. Así un test puede
 * afirmar que un campo SALE EN BLANCO (forma 4 del censo C, 2026-12-03) y elegir con `fireEvent.change`.
 */
import type { ReactNode } from 'react'

function texto(n: ReactNode): string {
  if (n === null || n === undefined || typeof n === 'boolean') return ''
  if (typeof n === 'string' || typeof n === 'number') return String(n)
  if (Array.isArray(n)) return n.map(texto).join('')
  return ''
}

/** Las partes se recorren a mano: el `<select>` nativo solo admite `<option>` dentro. */
function partes(
  children: ReactNode,
  out: { testId?: string; placeholder?: string; items: [string, string][] }
) {
  const visitar = (n: ReactNode) => {
    if (Array.isArray(n)) return n.forEach(visitar)
    if (!n || typeof n !== 'object' || !('props' in n)) return
    const el = n as { type: unknown; props: Record<string, unknown> }
    if (el.type === SelectTrigger) out.testId = el.props['data-testid'] as string | undefined
    if (el.type === SelectValue) out.placeholder = el.props.placeholder as string | undefined
    if (el.type === SelectItem)
      out.items.push([String(el.props.value), texto(el.props.children as ReactNode)])
    visitar(el.props.children as ReactNode)
  }
  visitar(children)
  return out
}

export function Select({
  value,
  onValueChange,
  children,
  disabled,
}: {
  value?: string | null
  onValueChange?: (v: string) => void
  children?: ReactNode
  disabled?: boolean
  items?: unknown
}) {
  const p = partes(children, { items: [] })
  return (
    <select
      data-testid={p.testId}
      value={value ?? ''}
      disabled={disabled}
      onChange={(e) => onValueChange?.(e.target.value)}
    >
      {(value === null || value === undefined || value === '') && (
        <option value="">{p.placeholder ?? ''}</option>
      )}
      {p.items.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  )
}

export function SelectTrigger(_: {
  children?: ReactNode
  'data-testid'?: string
  className?: string
}) {
  return null
}
export function SelectValue(_: { placeholder?: string; children?: ReactNode }) {
  return null
}
export function SelectContent(_: { children?: ReactNode }) {
  return null
}
export function SelectItem(_: { value: string; children?: ReactNode }) {
  return null
}
export function SelectGroup({ children }: { children?: ReactNode }) {
  return <>{children}</>
}
export function SelectLabel(_: { children?: ReactNode }) {
  return null
}
export function SelectSeparator() {
  return null
}
export function SelectScrollUpButton() {
  return null
}
export function SelectScrollDownButton() {
  return null
}
