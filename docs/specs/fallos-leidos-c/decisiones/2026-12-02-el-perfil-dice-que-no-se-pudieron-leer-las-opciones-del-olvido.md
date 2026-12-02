# 2026-12-02 · El perfil dice «no se pudo leer» cuando fallan las opciones del olvido

Medido (m20, O1/O2): si falla opciones_olvido, getOpcionesOlvido da [] y, sin peticiones, la sección «Borrado de
datos» desaparece del perfil sin decir nada; con peticiones, salen 0 opciones sin aviso. Jose, literal:

«Perfil:

- getOpcionesOlvido devuelve null cuando falla y la pantalla dice «no se pudo leer».
  Control negativo por cada una de las dos lecturas.»

## Hecho

(pendiente)
