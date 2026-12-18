# 2026-12-19 · El PR siguiente al #584, en orden, y los dos guards de las migraciones a 60 s

Decisión del usuario, pasada el 19-12-2026, al preguntarle si `audit-log-eventos-directos` y `reserva-cola` (leen
las 303 migraciones dentro de un `it` de 15 s) subían también a 60 s en el #584. Literal:

> «audit-log-eventos-directos y reserva-cola van en el PR siguiente, no en este: el #584 ya está verde y
> esos dos no han fallado nunca, así que no pagamos otra vuelta de CI por ellos. Pero van en su primer
> commit, con el «Hecho» del #584, para que no se queden fuera.
>
> Ese PR siguiente, en orden:
> 1 · El «Hecho» del #584, los dos guards a 60 s, y las dos cosas que medí antes y no doy por cerradas:
> si una profesora ve al resto del personal con sus aulas, y si puede ver el menú del día. Eso sigue
> sin respuesta desde ayer y son de la prueba de Jose, así que van primero.
> 2 · Las 3 premisas que no prueban lo que dicen, las dos de «no pisa» y la vecina de la ficha médica.
> 3 · Las 59 decisiones de acceso que se toman en la página en vez de en una función medida, con su
> censo y con los huecos del censo escritos.»

Lo que obliga:

- El primer commit del PR siguiente lleva el «Hecho» del #584 y sube a 60 s (`TOPE_DEL_ARBOL`) los dos guards que leen
  las migraciones: `audit-log-eventos-directos` y `reserva-cola`.
- En ese mismo primer bloque van las dos medidas de la prueba de Jose que siguen abiertas: si una profesora ve al resto
  del personal con sus aulas, y si puede ver el menú del día.
- Después, en este orden: las 3 premisas que no prueban lo que dicen (las dos de «no pisa» y la vecina de la ficha
  médica), y las 59 decisiones de acceso que se toman en la página, con su censo y los huecos del censo escritos.
