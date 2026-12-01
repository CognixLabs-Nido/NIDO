# 2026-12-01 · La línea del centro viejo puede nombrar al niño que se fue; el nombre se congela; la tanda no se cae entera

Decisión del responsable, literal:

> «Sí a la excepción, tal como la describes: una línea de A puede nombrar a ese niño solo si
> hay una salida registrada de A y solo si la familia del recibo es la que dejó allí. Lo
> demás sigue prohibido. Es obligatorio para cumplir la decisión de Jose: si A tiene que
> cobrar el 100%, A tiene que poder emitir esa línea.
>
> Tres condiciones.
>
> 1 · El nombre no se lee, se congela. No quiero un recibo de A con el nombre en blanco ni
> leyendo la tabla de niños, que ya es de B. La línea del recibo guarda el nombre tal como
> era en el momento de la salida y lo muestra desde ahí. Un recibo es un documento histórico,
> no una vista: eso además es coherente con la decisión que ya tenemos de conservar el nombre
> en lo fiscal. Mide qué ve la directora de A en ese recibo, y que sea el nombre que tenía,
> no un hueco.
>
> 2 · Que la tanda no se caiga entera. Lo que has medido es un defecto propio y gordo: un
> problema con un niño y NINGUNA familia del centro recibe recibo. Eso tiene que acabarse
> aquí: la tanda emite lo que puede y deja dicho con nombre y apellidos qué niño no pudo
> facturarse y por qué, donde la directora lo vea. Nunca un silencio, y nunca un cero.
>
> 3 · Controles negativos de la excepción, uno por cada pata: una línea de A que nombra a un
> niño de B sin salida registrada, rechazada; una línea de A con la familia equivocada,
> rechazada; y el control positivo de que las líneas normales no cambian.
>
> Con eso me das el md5 nuevo y su ensayo, con todos los controles del lado de A medidos
> —los que se te quedaron en el 23514 no cuentan.»

## Qué se hace

En la migración del cobro cruzado (20270218120000), antes de dársela a Jose:

1. La coherencia de centro de `lineas_recibo.nino_id` admite al niño de otro centro solo con una salida registrada de
   ese centro y con la familia del recibo igual a la que dejó allí.
2. El nombre del niño en esa línea se congela al salir y la pantalla del recibo lo enseña desde la línea.
3. `generar_recibos_mes`: el fallo de una familia no tumba la tanda; queda escrito, con el nombre y apellidos de cada
   niño y el motivo, donde la Dirección lo ve.
4. Ensayo con los controles de las dos patas de la excepción, el positivo de las líneas normales y todos los del lado
   de A medidos.

## Hecho

- Migración 20270218120000 (sin aplicar; commit local): la rama `nino_id` de `privado.lineas_recibo_centro_coherente`
  admite al niño de otro centro solo con salida de ESTE centro y la familia del recibo igual a la que dejó;
  `lineas_recibo.nino_nombre` lo congela el trigger `lineas_recibo_zy_nombre_congelado` (lo que traiga la fila se
  ignora); la purga lo borra de `salidas_de_centro` y de `recibos_no_generados`, no de las líneas emitidas.
  `generar_recibos_mes`: un bloque por familia; lo que falla queda en `recibos_no_generados` por niño (nombre y
  apellidos, código y motivo) y el panel del mes lo enseña; el aviso de «generar» lo cuenta.
- Ensayo en producción terminado en RAISE (2026-12-01, `~/nido-logs/19/cobro/linea/`), LF = CRLF (65 líneas):
  E1/E1b (niño de B sin salida) y E2 (familia equivocada) rechazadas con 23514; E+ pasa con «kM Ensayo»; las líneas
  normales siguen con `nino_nombre` NULL, también si la fila trae uno falso. Sus mutaciones (NE0, NE1, NN1, NN2), rojas.
  Lo que ve la directora de A en el recibo de la familia que dejó kM: «kM Ensayo» en cada línea, con su ficha ya no
  legible. F1 (sin la excepción): 5 recibos emitidos y kM y kM2 en el aviso, que ve dA y no dB; F2 (sin el bloque): la
  tanda entera en 23514, el defecto de antes. Purga: `[borrado]` en salidas, el nombre se queda en las líneas; sin el
  trigger, se quedaba.
