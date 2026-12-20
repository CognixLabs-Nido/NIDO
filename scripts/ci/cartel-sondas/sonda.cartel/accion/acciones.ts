'use server'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

// Sonda del cartel: solo existe en el build de Pantallas (scripts/ci/cartel-sondas/LEEME.md).
export async function accionQueRevienta(): Promise<string> {
  throw new TypeError('sonda-cartel-accion')
}

export async function accionQueNoLee(): Promise<string> {
  throw new LecturaFallida('sonda-cartel-accion', { message: 'sonda' })
}
