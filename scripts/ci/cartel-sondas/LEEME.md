# Sondas del cartel: un crash no se ve como una lectura fallida

Páginas que revientan a propósito, para medir en Pantallas (`e2e/pantallas/cartel-crash-o-lectura.spec.ts`) que,
en un build de producción, el `error.tsx` común, `LimiteSeccion` y quien recoge el rechazo de una acción
distinguen una lectura caída de un fallo del programa (decisiones del 2026-12-20 en
`docs/specs/fallos-leidos-c/decisiones/`). **No viven en `src/app`**: `pantallas.yml` copia `sonda.cartel` a
`src/app/[locale]/sonda.cartel` justo antes del build, así que producción no las tiene nunca (como las sondas de
Sentry, `scripts/ci/sentry-sondas/LEEME.md`).

El punto del nombre es a propósito: el matcher de `src/proxy.ts` no corre en rutas con punto, así que no piden
sesión. Van dentro de `[locale]` para que las recoja el `error.tsx` de verdad (el de la raíz de `[locale]`).

- `lectura/page.tsx`, `crash/page.tsx`: la página entera, con una `LecturaFallida` o con un `TypeError`.
- `seccion-lectura/page.tsx`, `seccion-crash/page.tsx`: lo mismo dentro de un `LimiteSeccion`, con un texto al
  lado que tiene que seguir viéndose.
- `accion/page.tsx`: una acción que revienta en el servidor (un `TypeError` o una `LecturaFallida`); la página
  pinta lo que decide `rechazoEsFalloDelPrograma`, la regla de NinoAgendaCard, y si el rechazo traía `digest`.
