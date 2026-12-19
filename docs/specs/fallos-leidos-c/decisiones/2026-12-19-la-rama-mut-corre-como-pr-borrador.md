# 2026-12-19 · La rama `mut/` corre como PR borrador contra main

Decisión del responsable, literal:

> «La rama mut/ como PR borrador contra main para que corra el job, y la cierras y borras al acabar: bien
> pensado, adelante.»

## Lo que obliga

- La rama `mut/` se abre como PR borrador contra main, porque `pantallas.yml` aún no está en main y solo
  corre en un PR. Al acabar, se cierra el PR y se borra la rama; el censo de `mut/` queda en 0.
