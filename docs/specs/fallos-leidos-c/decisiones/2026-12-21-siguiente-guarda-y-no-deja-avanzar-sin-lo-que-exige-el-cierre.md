# 2026-12-21 · «Siguiente» guarda lo de su pantalla y no deja avanzar sin lo que exige el cierre

Decisión del responsable, literal:

> «Y después, el punto 7, que es el que bloquea. Lo mediste y la causa está clara: la pantalla deja avanzar sin
> guardar lo obligatorio y solo el paso 10 lo dice, por bloques y sin señalar el campo. Jose confirma que no le
> salió ningún aviso rojo: la pantalla le dejó pasar sin decirle nada.
> Arréglalo como propusiste: «Siguiente» guarda siempre lo de su pantalla y no deja avanzar sin lo que el cierre
> va a exigir, señalando el campo que falta y no el bloque. Eso cierra de paso el 2 y el 4, el SIP y el DNI
> marcados como obligatorios.
> Dos cosas más en el mismo PR:
> · Hoy un guardado que falla no deja rastro en ninguna parte. Eso es la forma (3): que vaya a Sentry y que lo vea
> quien lo sufre.
> · Dime si el alta a medias de Jose puede seguir desde donde está o hay que empezar otra.
> El resto de la lista, sin tocar.»

## Lo que obliga

- En cada paso del alta, «Siguiente» guarda lo que hay en su pantalla. No hay otro botón de guardar a media página:
  el «Guardar datos» del paso del menor desaparece.
- Un paso no deja avanzar mientras falte algo que el cierre del alta (`comprobarAlta` y la base) va a exigir y que se
  rellena en esa pantalla. Se señala el campo, no el bloque: el error va debajo del campo o del documento que falta.
- Los campos que el cierre exige llevan la marca de obligatorio, también el SIP del niño y el DNI de los tutores
  (número e imagen): son los puntos 2 y 4 de la lista de Jose.
- Lo que el cierre exige de un tutor sale de una sola regla (`camposQueFaltanTutor`), que usan el formulario y el
  gate. Lo del niño, del esquema del formulario, con un test que comprueba que cubre lo que exige el gate.
- Un guardado del alta que falla va a Sentry (`logger.error`, sin datos personales: el paso, qué se guardaba y la
  clave del error) y se queda escrito en la pantalla de quien lo sufre hasta que vuelve a intentarlo, no solo en un
  aviso que se va.
- El resto de los nueve puntos de Jose no se toca en este PR.
