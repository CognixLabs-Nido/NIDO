import type { EstadoCentro } from './get-contexto-centro'
import type { CentroDelUsuario, Rol } from './resolver'
import type { AmbitoEvento } from '@/features/eventos/types'

/**
 * Qué lee y qué pinta cada pantalla según quién mira (decisión del 2026-12-21, «las 57 pasan a una función por área»:
 * «para las 10 de lectura y las 16 de pantalla, la decisión sale del rol que da esa función, con una función con
 * nombre por pantalla»). Cada función recibe el rol que devolvió la puerta de la página (`puertas-de-area.ts`), así que
 * ninguna pantalla vuelve a comparar el rol a mano. Las mide `__tests__/lo-que-ve-cada-rol.test.ts`, rol por rol, y el
 * guard `decisiones-de-rol-desde-la-funcion.test.ts` exige que ninguna página escriba la condición.
 *
 * Nada de esto es una barrera: lo que la base no deja leer, no llega (RLS). Es lo que la pantalla pide y enseña.
 */

const esDelPersonal = (rol: Rol) => rol === 'admin' || rol === 'profe'
const esDeLaFamilia = (rol: Rol) => rol === 'tutor_legal' || rol === 'autorizado'

/**
 * Las listas del formulario de crear de Citas y Recordatorios (a quién se dirige): los niños y las aulas, el personal;
 * las profes, solo Dirección. La familia no crea: no se le lee nada.
 */
export function listasParaCrear(rol: Rol): { ninos: boolean; aulas: boolean; profes: boolean } {
  return { ninos: esDelPersonal(rol), aulas: esDelPersonal(rol), profes: rol === 'admin' }
}

/**
 * Mensajes (`/messages`). Dirección no conversa con las familias por niño (no participa en los hilos profe↔familia):
 * lee la lista de tutores de su pestaña y, en supervisión, las conversaciones del centro. Los demás leen sus niños y
 * su hilo con Dirección. Publican anuncios el personal; la vista de un solo hijo y el aviso de push, como siempre.
 */
export function pantallaDeMensajes(rol: Rol): {
  esDireccion: boolean
  esFamilia: boolean
  publicaAnuncios: boolean
  avisoPush: boolean
  lee: { ninos: boolean; adminFamilia: boolean; tutoresDeDireccion: boolean; supervision: boolean }
} {
  const esDireccion = rol === 'admin'
  return {
    esDireccion,
    esFamilia: esDeLaFamilia(rol),
    publicaAnuncios: esDelPersonal(rol),
    // El banner de push sale a la profe y a la familia; Dirección lo tiene en su perfil.
    avisoPush: !esDireccion,
    lee: {
      ninos: !esDireccion,
      adminFamilia: !esDireccion,
      tutoresDeDireccion: esDireccion,
      supervision: esDireccion,
    },
  }
}

/** El anuncio nuevo: Dirección elige ámbito (centro o aula); la profe, solo sus aulas. */
export function anunciaAlCentro(rol: 'admin' | 'profe'): boolean {
  return rol === 'admin'
}

/**
 * El calendario del personal (`/teacher/calendario`): Dirección crea eventos en los tres ámbitos y lee todos los niños
 * del centro; la profe, solo de aula, y las aulas que le tocan.
 */
export function calendarioDelPersonal(rol: 'admin' | 'profe'): {
  esDireccion: boolean
  leeNinos: boolean
  ambitos: AmbitoEvento[]
} {
  const esDireccion = rol === 'admin'
  return {
    esDireccion,
    leeNinos: esDireccion,
    ambitos: esDireccion ? ['centro', 'aula', 'nino'] : ['aula'],
  }
}

/** El calendario del área de la familia: Dirección lo ve como Dirección; la familia, como familia. */
export function calendarioDeFamilia(rol: 'tutor_legal' | 'autorizado' | 'admin'): {
  esAdmin: boolean
  esFamilia: boolean
} {
  return { esAdmin: rol === 'admin', esFamilia: esDeLaFamilia(rol) }
}

/** La agenda del aula: los vínculos de los tutores, solo para Dirección (su selector de tutor al escribir). */
export function agendaDelAulaLeeVinculos(rol: 'admin' | 'profe'): boolean {
  return rol === 'admin'
}

/**
 * Los centros donde quien mira es Dirección, para dejar la dirección en su perfil. El superusuario no tiene filas de
 * Dirección (ADR-0061): no deja nada.
 */
export function centrosDeDireccion(
  centros: ReadonlyArray<CentroDelUsuario>,
  esSuperusuario: boolean
): CentroDelUsuario[] {
  return esSuperusuario ? [] : centros.filter((c) => c.rol === 'admin')
}

/** Si quien mira es superusuario, en los dos estados que lo dicen (con centro activo o eligiendo centro). */
export function esSuperusuarioDelEstado(estado: EstadoCentro): boolean {
  if (estado.tipo === 'activo') return estado.contexto.esSuperusuario
  if (estado.tipo === 'elegir') return estado.esSuperusuario
  return false
}

/**
 * La pantalla de Dirección (`/admin/direccion`): traspasa solo quien tiene la fila de admin (el superusuario gestiona,
 * pero no traspasa), y en la fila propia sale «dejar la dirección».
 */
export function accionesDeDireccion(
  miembros: ReadonlyArray<{ usuarioId: string; rol: 'admin' | 'directora' }> | null,
  yoId: string | undefined
): { soyLaAdmin: boolean; esYo: (m: { usuarioId: string }) => boolean } {
  const esYo = (m: { usuarioId: string }) => yoId !== undefined && m.usuarioId === yoId
  return { soyLaAdmin: !!miembros?.some((m) => m.rol === 'admin' && esYo(m)), esYo }
}

/**
 * Los exports de la ficha del niño en Dirección: el de la admin del centro del niño, y desde ese centro (2026-11-30,
 * «los centros no se cruzan»); a una directora la base le daría un export recortado. La persona entera, de todos sus
 * centros, solo el superusuario.
 */
export function exportsDeLaFicha(
  estado: EstadoCentro,
  centroDelNino: string,
  contextoEnElCentroDelNino: { esResponsable: boolean } | null
): { comoDireccion: boolean; entera: boolean } {
  const activo = estado.tipo === 'activo' ? estado.contexto : null
  return {
    comoDireccion:
      activo?.centroId === centroDelNino && (contextoEnElCentroDelNino?.esResponsable ?? false),
    entera: activo?.esSuperusuario ?? false,
  }
}
