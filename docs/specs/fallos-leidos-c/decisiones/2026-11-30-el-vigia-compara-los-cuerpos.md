# 2026-11-30 · El vigía compara el cuerpo de todas las funciones con producción

Decisión del 2026-11-30, tras encontrar 87 migraciones antiguas (de 20260514142245 a 20260831130000) con
`BEGIN;`/`COMMIT;` propios: un ensayo que las metiera dentro de su transacción pudo dejarlas aplicadas antes
de tiempo. Literal:

«1 · No midas solo las 27 candidatas: cierra la clase entera. Dices que la CI ya compara
columnas y firmas con producción, pero el CUERPO de las funciones no lo vigila nada. Y ya
tenemos un check que se llama "Vigía de producción (solo lectura)". Que ese vigía compare
el md5 normalizado del cuerpo de TODAS las funciones del repo con el de producción, y se
ponga rojo si alguna difiere. Eso cierra de una vez lo de las 87, y además caza cualquier
función que alguien toque a mano en el panel en el futuro, que es el mismo agujero por otra
puerta. Hazlo en su propio PR corto, y dame la primera lectura: si alguna función de
producción no coincide con el repo, quiero saber cuál antes que nada.»

## Hecho

La premisa era falsa: el vigía ya lo hacía. `scripts/vigia/huella.sql` saca, para cada función de `public`,
`privado` y `vigia` (todas las del repo están en esos tres esquemas), el md5 de su cuerpo normalizado (sin
`\r`, sin comentarios `--`, espacios colapsados). `.github/workflows/nocturna.yml`, paso «b. Catálogo», lo
compara cada noche con una BD efímera construida desde el repo y se pone rojo si alguno difiere, si sobra o si
falta; el control negativo del paso siguiente cambia el cuerpo de `public.hoy_madrid()` en la efímera y exige
que se vea.

Lo que faltaba era el denominador: «Sin deriva de catálogo» no decía sobre cuántos cuerpos. Desde este PR
`scripts/vigia/comparar-huellas.mjs` imprime cuántos objetos de cada tipo hay por lado y sale con 2 si una
huella no trae ningún cuerpo de función.

Primera lectura: la nocturna lanzada a mano el 2026-11-30 sobre main (run 46391680031), paso «b. Catálogo» en
verde: ninguna función de producción difiere del repo; la única diferencia es la ya conocida (bucket
`cartilla-vacunas`). Con denominador, en el vigía de este mismo PR (2026-11-30): `funcion.cuerpo` 500 en
producción y 500 en la efímera, y «Sin deriva de catálogo».
