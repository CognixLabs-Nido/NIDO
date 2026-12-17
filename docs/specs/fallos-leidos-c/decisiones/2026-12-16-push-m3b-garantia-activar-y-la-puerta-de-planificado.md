# 2026-12-16 · Push, m3b, la garantía de baja-personal, «Activar» y la puerta de activo→planificado

Literal (decisión pasada por el usuario el 2026-12-16):

«Sí a las cuatro: sube los 7 commits, crea y lanza mut/profe-m3b, borra del remoto las 11
mut/profe-m1…m11 con su censo después, y abre el PR contra main.

Tres cosas de tu lista que no se quedan apuntadas:

1 · El test baja-personal › la garantía tiene el mismo hueco que acabas de encontrar en M3:
dice que mide algo que no mide. Arréglalo en este PR con el mismo montaje que has usado en
L4 —rol de profesora retirado pero otro rol vivo en el centro—. Un test que pasa por la razón
equivocada es peor que no tenerlo, y acaba de demostrarlo M3.

2 · «Activar» sin pasar a activas las matrículas pendientes del curso nuevo: mídelo. Si tras
pulsarlo el centro se queda sin ninguna matrícula activa, eso no es un cabo suelto, es que la
pantalla deja el centro vacío y nadie se entera. Dime qué pasa exactamente y con qué lo ve la
directora.

3 · Que pasar un curso de activo a planificado por la API no dispare el trigger es una puerta
por detrás de la defensa que acabas de poner. Mídela: quién puede hacerlo con una sesión real.
Si la alcanza alguien, se cierra aquí; si solo la alcanza el servicio, lo escribes con el
motivo y se acabó.

Lo del alias de correo en la spec ya subida: no añade exposición, el correo de Jose ya está en
la autoría de cada commit. No reescribas historial por eso.»

## Hecho

- Los commits subidos y el PR #575 abierto contra main.
- mut/profe-m3b corrida (run 49918155068): IGUAL a la predicción, 2 rojos (L4 y baja-personal › la garantía),
  premisas verdes, 0 fuera. Las 11 mut/profe-m1…m11 borradas del remoto; en el censo del 2026-12-17 ya no están.
- 1 · baja-personal › la garantía, con el rol de profesora retirado y otro rol vivo en el centro: b0fde1d3. M3b la
  pone roja («expected 1 to be +0»).
- 2 · «Activar» medido (sonda/profe-activar, run 49918828021): las pendientes del curso nuevo NO pasan a activas;
  el centro se queda con 0 activas y la directora ve el niño como pendiente en la lista.
- 3 · activo→planificado medido con sesión real: la directora y la admin lo hacen (B2, B4); la profe no (B1). La
  alcanza alguien, así que se cerró en este PR (decisión «cerrar las dos puertas»).
