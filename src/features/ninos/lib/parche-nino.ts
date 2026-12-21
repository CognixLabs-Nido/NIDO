import { normalizarDni, normalizarSip, textoONull } from '@/features/cambios-pendientes/lib/diff'
import type { TablesUpdate } from '@/types/db'

import type { PartesNinoTutor } from '../schemas/nino'

/**
 * Lo que escribe la Dirección en la ficha del niño desde las pantallas del alta (fase 5b), con su
 * sesión (`ninos_admin_all`). Es la misma regla que aplica `actualizar_identidad_nino_tutor` a la
 * tutora: NULL (o ausente) deja lo que hay, vacío lo borra, el DNI sin espacios, puntos ni guiones
 * y en mayúsculas, los apellidos en pareja y el texto de «otro» solo con «otro». Si las dos vías
 * escribieran distinto, el mismo formulario guardaría cosas distintas según quién lo rellena.
 *
 * Desde el 2026-12-21 cada pantalla guarda su parte (`partesNinoTutor`): una parte que no llega no
 * entra en el parche, como en la función de la base, donde llega a NULL. Función pura: se prueba sola
 * contra la tabla de la función de la base.
 */
export function parcheNinoDireccion(d: PartesNinoTutor): TablesUpdate<'ninos'> {
  const p: TablesUpdate<'ninos'> = {}
  const id = d.identidad
  if (id) {
    p.nombre = id.nombre
    p.primer_apellido = id.primer_apellido.trim()
    p.segundo_apellido = textoONull(id.segundo_apellido ?? '')
    p.fecha_nacimiento = id.fecha_nacimiento
    p.nacionalidad = id.nacionalidad.trim()
    p.lugar_nacimiento = textoONull(id.lugar_nacimiento)
    // Como en la función: el sexo NULL es «preservar», no «borrar».
    if (id.sexo != null) p.sexo = id.sexo
    if (id.dni != null) p.dni = normalizarDni(id.dni)
    // Fase 7: obligatoria en el formulario; se guarda normalizada, como la deja la función.
    p.sip = normalizarSip(id.sip)
  }
  if (d.idioma_principal) p.idioma_principal = d.idioma_principal
  const f = d.familia
  if (f) {
    p.hermanos_total = f.hermanos_total
    p.hermanos_lugar = f.hermanos_lugar
    if (f.observaciones_familia != null)
      p.observaciones_familia = textoONull(f.observaciones_familia)
    if (f.como_nos_conocio != null) {
      const como = textoONull(f.como_nos_conocio)
      p.como_nos_conocio = como
      p.como_nos_conocio_otro = como === 'otro' ? textoONull(f.como_nos_conocio_otro ?? '') : null
    }
  }
  return p
}
