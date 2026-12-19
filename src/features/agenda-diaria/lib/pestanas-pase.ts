import { momentoComidaEnum } from '../schemas/agenda-diaria'

/**
 * Las cinco pestañas del pase: los cuatro momentos y la siesta (decisión 7 del 2026-12-18).
 *
 * Viven aquí, fuera de `PaseRapidoCliente.tsx`, porque las lee la página de SERVIDOR para validar `?momento=`.
 * Un valor que no es componente, importado desde un módulo `'use client'`, no llega como array al servidor: la
 * página caía con `TypeError` al abrir la dirección que la propia app genera al cambiar de día (decisión del
 * 2026-12-19, el crash del pase rápido).
 */
export const PESTANAS_PASE = [...momentoComidaEnum.options, 'siesta'] as const
export type PestanaPase = (typeof PESTANAS_PASE)[number]
