# 2026-12-30 · La spec del PR 2 queda aprobada tal como está

- **Fecha:** 2026-12-30
- **Quién decide:** el responsable.
- **Sigue a:** `2026-12-30-el-pr-2-arranca-familia-entera.md`. Aprueba `docs/specs/app-movil-familia.md`.

Literal:

> «Spec aprobada tal como está, con los cuatro tramos en ese orden y las siete dependencias. Bien sacar a una
> función los cuatro cierres que estaban en la página: es lo mismo que hicimos con las 59, y por la misma
> razón —una decisión de acceso escrita en la pantalla no la ve nadie—.»

## Lo que obliga

- Los cuatro tramos, en el orden de la spec.
- Las siete dependencias de la spec, solo en `apps/mobile`.
- Los cuatro cierres que viven en una página (informe, autorización, ficha del niño, calendario) pasan a una
  función compartida por la página y la ruta de la API.
