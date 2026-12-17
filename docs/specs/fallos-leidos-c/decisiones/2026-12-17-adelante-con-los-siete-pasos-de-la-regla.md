# 2026-12-17 · Adelante con los siete pasos de la regla «ninguna matrícula viva en un centro sin curso activo»

Literal (decisión pasada por el usuario el 2026-12-17):

«Adelante con los siete pasos tal como los has escrito.

El número despeja la duda: 1, y es tu propio test. La regla no prohíbe nada que el sistema
produzca, solo el hueco que acabas de medir. Y tu explicación de por qué sale tan bajo —un
centro solo está sin curso activo antes de su primer «Activar», y después la puerta de este
mismo PR impide que se quede sin él— déjala escrita en la decisión, porque es lo que justifica
la regla.

Cuando tengas el md5 final y el ensayo, me lo pasas y se lo doy a Jose.»

## Los siete pasos (tal como se escribieron)

1. La predicción.
2. La regla en la migración, con su comprobación previa.
3. PA3 invertido: espera el rechazo.
4. La pantalla: si se intenta proponer un niño en un centro sin curso activo, dice que primero hay
   que activar el curso, no un error técnico.
5. La spec al día y el md5 nuevo.
6. La rama subida para que corra la CI.
7. El ensayo en producción con el md5 final y la descripción del PR al día.

## Lo que justifica la regla

El número de tests vecinos que meten una matrícula viva en un centro sin curso activo es 1, y es
PA3, el test que mide el defecto (leído el 2026-12-17; producción: 0 de 4 matrículas vivas).

Sale tan bajo porque un centro solo está sin curso activo antes de su primer «Activar», y después
la puerta de este mismo PR impide que se quede sin él: `cerrar_curso` cierra uno y activa el
siguiente en el mismo paso. La regla no prohíbe nada que el sistema produzca; solo cierra el hueco
medido en PA3.

## Hecho

Los siete pasos:

1. La predicción, escrita antes (primer-activar/PREDICCIONES.md).
2. y 3. c69e75a4: la regla con su comprobación previa, PA3 invertido y PA4.
3. f472b595: la pantalla.
4. La spec y rls-policies.md al día; md5 final ab7a61bb1d01d515d8337f8c5e25f73e.
5. La rama subida; CI del #575 sobre c69e75a4: 9 checks en verde, y PA1, PA2, PA3 y PA4 «passed» por su nombre en
   el informe del shard 3 (rls-shard-3.json, run 49934911605).
6. Ensayo 3 contra producción sobre ese md5, terminado en RAISE, igual a la predicción (profe-centro/ensayo3); la
   descripción del PR al día.
