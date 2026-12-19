import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { PROTECTED_PREFIXES, requiredRolesFor } from '../proxy-roles'

/**
 * El proxy (middleware Next.js) decide a qué prefijos puede acceder cada rol
 * antes de que se ejecuten los layouts/pages del árbol. Si el proxy rechaza,
 * la respuesta es un 307 → `/forbidden` sin entrar siquiera a ejecutar el
 * código del layout.
 *
 * Estos tests son la red de seguridad contra regresiones del bug post-F5
 * `fix/admin-access-teacher-asistencia`: el admin tiene que poder entrar a
 * `/teacher/*` (es "super-profe") y los layouts internos ya estaban escritos
 * para aceptarlo. El proxy es la única capa que hay que mantener sincronizada.
 */
describe('proxy — mapa de prefijos protegidos', () => {
  it('PROTECTED_PREFIXES incluye los 3 espacios con sus roles esperados', () => {
    const map = new Map<string, ReadonlyArray<string>>()
    for (const { prefix, roles } of PROTECTED_PREFIXES) {
      map.set(prefix.source, roles)
    }
    expect(map.get('^\\/admin(\\/.*)?$')).toEqual(['admin', 'directora'])
    expect(map.get('^\\/teacher(\\/.*)?$')).toEqual(['profe', 'admin', 'directora'])
    expect(map.get('^\\/family(\\/.*)?$')).toEqual(['tutor_legal', 'autorizado'])
  })

  it('admin y profe entran en /teacher, el calendario, el aula y CADA subpágina del aula que existe', () => {
    // Las subpáginas del aula se leen de la carpeta, no se escriben a mano: una lista escrita se quedó probando
    // `/comida`, una ruta borrada, en verde sin medir nada (decisión del 2026-12-19).
    const CARPETA_AULA = 'src/app/[locale]/teacher/aula/[id]'
    const subpaginas = readdirSync(CARPETA_AULA, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(CARPETA_AULA, d.name, 'page.tsx')))
      .map((d) => d.name)
    // Premisa: la carpeta es la de hoy (las ocho tarjetas y su agenda), no una vacía.
    expect(subpaginas).toEqual(
      expect.arrayContaining(['agenda', 'asistencia', 'comedor', 'siesta', 'servicios'])
    )
    const aulaId = '53489738-e934-435e-9543-3881a5d151d8'
    const rutas: Array<[string, string]> = [
      ['/teacher', 'src/app/[locale]/teacher/page.tsx'],
      ['/teacher/calendario', 'src/app/[locale]/teacher/calendario/page.tsx'],
      [`/teacher/aula/${aulaId}`, `${CARPETA_AULA}/page.tsx`],
      ...subpaginas.map((n): [string, string] => [
        `/teacher/aula/${aulaId}/${n}`,
        `${CARPETA_AULA}/${n}/page.tsx`,
      ]),
    ]
    for (const [ruta, pagina] of rutas) {
      expect(existsSync(pagina), `${ruta} tiene su página (${pagina})`).toBe(true)
      const roles = requiredRolesFor(ruta)
      expect(roles, `proxy debería permitir ${ruta}`).not.toBeNull()
      expect(roles, `proxy debería incluir 'admin' para ${ruta}`).toContain('admin')
      expect(roles, `proxy debería incluir 'profe' para ${ruta}`).toContain('profe')
    }
  })

  it('rol profe sigue teniendo acceso a /teacher', () => {
    const roles = requiredRolesFor('/teacher/aula/abc/asistencia')
    expect(roles).toContain('profe')
  })

  it('roles tutor/autorizado NO tienen acceso a /teacher (regresión)', () => {
    const roles = requiredRolesFor('/teacher/aula/abc/asistencia')
    expect(roles).not.toContain('tutor_legal')
    expect(roles).not.toContain('autorizado')
  })

  it('/admin es solo de Dirección, admin o directora (no profe ni tutor)', () => {
    const roles = requiredRolesFor('/admin/aulas')
    expect(roles).toEqual(['admin', 'directora'])
  })

  it('profe NO entra a /admin/autorizaciones: su ruta es /teacher/autorizaciones', () => {
    // `/admin` es de Dirección. La profe vive en /teacher/autorizaciones bajo el
    // layout de teacher. Colgarla de /admin la bloqueaba (el layout admin redirige
    // a quien no es Dirección) → era la causa raíz del fallo de acceso de la profe.
    for (const ruta of ['/admin/autorizaciones', '/admin/autorizaciones/abc-123']) {
      const roles = requiredRolesFor(ruta)
      expect(roles, ruta).toEqual(['admin', 'directora'])
    }
  })

  it('profe puede entrar a /teacher/autorizaciones (lista y detalle)', () => {
    for (const ruta of ['/teacher/autorizaciones', '/teacher/autorizaciones/abc-123']) {
      const roles = requiredRolesFor(ruta)
      expect(roles, ruta).toContain('profe')
      expect(roles, ruta).toContain('admin')
      expect(roles, ruta).not.toContain('tutor_legal')
    }
  })

  it('/family sigue requiriendo solo tutor_legal o autorizado', () => {
    const roles = requiredRolesFor('/family/calendario')
    expect(roles).toEqual(['tutor_legal', 'autorizado'])
  })

  it('rutas no protegidas (públicas o desconocidas) devuelven null', () => {
    expect(requiredRolesFor('/')).toBeNull()
    expect(requiredRolesFor('/login')).toBeNull()
    expect(requiredRolesFor('/messages')).toBeNull()
  })
})
