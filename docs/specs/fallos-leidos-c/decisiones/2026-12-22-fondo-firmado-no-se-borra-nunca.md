# 2026-12-22 · Un fondo que nombra una firma no se borra nunca: medido, con su control negativo

- **Fecha:** 2026-12-22
- **Quién decide:** el responsable.

Literal:

> Y una cosa que señalas tú y quiero medida, no escrita: «un fondo que nombre alguna firma no se puede borrar
> nunca». Hoy hay un barrido nocturno de ficheros huérfanos sobre los buckets. Mide si ese barrido, o la
> retención, pueden llegar a ese bucket, y ciérralo con su control negativo: si el barrido lo alcanza, el test
> se pone rojo. Un fondo borrado deja una ficha firmada que ya no se puede componer, y eso es un documento
> legal que desaparece.

## Lo que obliga

- Medir (no suponer) si el barrido de huérfanos o la retención pueden alcanzar el bucket del fondo.
- Un test que se pone rojo si el barrido o la retención lo alcanzan, con su mutación vista en rojo.
