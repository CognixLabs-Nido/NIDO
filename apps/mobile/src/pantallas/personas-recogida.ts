import type { PersonaAutorizada, PersonaEnEdicion } from '../api/familia'

/** El adjunto que se firma (`adjuntoFirmaSchema` de la web): la foto del DNI atada a su persona por `metadata.dni`. */
export interface AdjuntoParaFirmar {
  bucket: 'recogida-adjuntos'
  path: string
  hash: string
  metadata: { tipo: 'dni_recogida'; dni: string }
}

const valida = (p: PersonaEnEdicion) => p.nombre.trim().length > 0 && p.dni.trim().length > 0

/** Las personas que se firman: con nombre y DNI, recortados, y sin la foto (va aparte, en `adjuntos`). */
export function personasParaFirmar(personas: PersonaEnEdicion[]): PersonaAutorizada[] {
  return personas.filter(valida).map(({ dni_foto: _foto, ...p }) => ({
    ...p,
    nombre: p.nombre.trim(),
    dni: p.dni.trim(),
  }))
}

/**
 * Las fotos del DNI de las personas que se firman (`adjuntosDeEdicion` de la web): una por persona con foto, atada a su
 * DNI. El servidor vuelve a mirar que cada una cuelga del niño que firma (`adjuntosDelNino`) y la RLS de Storage.
 */
export function adjuntosParaFirmar(personas: PersonaEnEdicion[]): AdjuntoParaFirmar[] {
  return personas.filter(valida).flatMap((p) =>
    p.dni_foto
      ? [
          {
            bucket: 'recogida-adjuntos' as const,
            path: p.dni_foto.path,
            hash: p.dni_foto.hash,
            metadata: { tipo: 'dni_recogida' as const, dni: p.dni.trim() },
          },
        ]
      : []
  )
}
