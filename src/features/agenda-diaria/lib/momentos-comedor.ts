import { momentoComidaEnum } from '../schemas/agenda-diaria'

/**
 * Las cuatro pestañas de Comedor: desayuno, media mañana, comida y merienda (decisión del 2026-12-19, «el aula pasa a
 * ocho tarjetas»: la siesta tiene su propia pantalla).
 *
 * Viven aquí, fuera de `ComedorCliente.tsx`, porque las lee la página de SERVIDOR para validar `?momento=`. Un valor
 * que no es componente, importado desde un módulo `'use client'`, no llega como array al servidor: la página caía con
 * `TypeError` al abrir la dirección que la propia app genera al cambiar de día (decisión del 2026-12-19).
 */
export const MOMENTOS_COMEDOR = momentoComidaEnum.options
