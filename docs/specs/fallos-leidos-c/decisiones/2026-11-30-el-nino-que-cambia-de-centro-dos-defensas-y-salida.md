# 2026-11-30 · El niño que cambia de centro con matrícula viva: dos defensas, y una salida si ya pasó

Fecha: 2026-11-30. Decisión del usuario, literal:

> «Sí a las dos defensas tal como las describes, y gracias por corregirme la premisa de la policy: tenía mal el
> razonamiento del WITH CHECK y tu versión es la correcta.
>
> Sí también a medir la facturación de B en el mismo ensayo. Eso es dinero y no se queda en una predicción.
>
> Y añade una cosa al mismo PR, porque si no dejamos una puerta cerrada sin llave: ese estado no solo hay que
> impedirlo, hay que poder SALIR de él. Hoy, si existe, el curso de A no se cierra nunca y Dirección de A no puede ni
> ver qué niño lo bloquea. Eso es la primera forma del censo en la pantalla de pasar de curso: un mensaje que no dice
> qué pasa.
>
> Quiero:
> - Que el mensaje diga qué niño bloquea el cierre. Si Dirección de A no puede leer a ese niño porque ya es de B, que
>   al menos diga que hay un niño que ya no pertenece al centro y sigue matriculado, con la fecha y el aula, para que
>   sepa de qué habla.
> - Y una salida real: Dirección de A puede dar de baja esa matrícula de su propio curso. La matrícula es de A, aunque
>   el niño ya no lo sea. Con eso el curso se cierra y nadie depende de que alguien devuelva al niño.
> - Control positivo: el cierre normal sigue funcionando igual.
>
> Todo en el mismo PR: impedir que se cree y poder salir si ya se creó. Y me das el md5 con su ensayo cuando esté.»

## Las dos defensas (las que describí y se aprobaron)

- WITH CHECK explícito en `ninos_admin_all`: `es_admin(centro_id) AND NOT privado.tiene_matricula_viva_en_otro_centro(id,
  centro_id)`. La función es SECURITY DEFINER (una subconsulta en la policy pasaría por la RLS de `matriculas`):
  matrícula activa o pendiente, sin borrar y sin fecha de baja, en un curso de otro centro.
- Trigger en `ninos`, la misma regla: cubre también service_role y las funciones SECURITY DEFINER; la policy cubre las
  sesiones. Control negativo de cada una por separado; control positivo: un niño sin matrícula viva sigue cambiando.

## La salida

- La pantalla de pasar de curso dice qué bloquea el cierre; si el niño ya no es del centro, sin su nombre: «un niño
  que ya no pertenece al centro sigue matriculado», con la fecha y el aula.
- Dirección del centro del CURSO da de baja esa matrícula (es de su curso aunque el niño ya no sea de su centro).
- Control positivo: el cierre normal sigue igual.

## Medir

La facturación de B (y de A) con el niño movido, en el mismo ensayo, antes del arreglo.

## Orden y seguridad

Commits locales hasta que Jose aplique la migración (el repo es público). El test permanente al CI, después.

## Hecho

(pendiente)
