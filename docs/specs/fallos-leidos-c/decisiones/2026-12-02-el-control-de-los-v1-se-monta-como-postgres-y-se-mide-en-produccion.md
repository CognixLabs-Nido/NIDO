# 2026-12-02 · El control de getMandatosPorRefirmar: (a) la fila v1 como postgres, con su motivo y su premisa primero; (b) medido en producción

(Escrita fuera del repo el 2026-12-02 y copiada aquí al cerrarse lo que describía; entra con el PR del mandato, #567.)

Literal:

«Las dos, (a) y (b).

La (b) porque es la única medida real: los tres mandatos de producción son v1 y ése es el
lector que ve los datos de verdad. Sin eso no sé si ese lector sigue funcionando para lo
único que existe.

Y la (a) con el motivo escrito en el propio test, porque es la excepción legítima a mi
regla: ese estado existe en producción y ninguna sesión puede crearlo porque v1 está
cerrado. Lo que no es negociable es el aserto de premisa «la lista no está vacía». Sin él,
ese control pasaba comparando vacío con vacío, que es exactamente el fallo que llevamos
meses persiguiendo: un cero leído como «está bien». Que ese aserto vaya primero y que se
ponga rojo si la premisa no se montó.

Y bien que el clasificador te parara con la clave: ese no es tu carril. El paso 0 lo corre
Jose.»

## Hecho

- (a) a58ef547: familia D con un v1 activo creado como postgres (`insertarMandatoV1Existente`), con el motivo de la excepción en la cabecera del test; el primer aserto exige que la lista sea la de D. Que se ponga rojo sin la fila lo mide la mutación M9.
- (b) 2026-12-02, producción, solo lectura (`~/nido-logs/19/mandato/v1-prod/`): como la admin del centro, el lector da 2 filas con el mismo md5 que la consulta de siempre como postgres; la misma sesión recibe 42501 al pedir `titular`.

Cerrada por el #567 (2607ef66, mergeado el 2026-12-02).
