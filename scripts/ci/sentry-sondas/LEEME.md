# Sondas del check «Sentry — el error de servidor llega antes de congelar»

Dos rutas que revientan a propósito. **No viven en `src/app`**: el workflow `sentry-simulacro.yml` las copia a
`src/app` justo antes del build de la CI, así que producción no las tiene nunca, ni detrás de una variable
(decisión del 2026-12-20, `docs/specs/fallos-leidos-c/decisiones/2026-12-20-el-simulacro-con-las-sondas-fuera-de-src-app.md`).

- `sonda.sentry/servidor/page.tsx`: un Server Component que lanza en el render. El punto del nombre es a
  propósito: el matcher de `src/proxy.ts` no corre en rutas con punto, así que no pide sesión y no hay que tocar
  el proxy. Lleva su `layout.tsx` porque `src/app` no tiene layout raíz.
- `api/sonda-sentry/route.ts`: un route handler que lanza (el matcher del proxy ya excluye `/api`).
- `sonda.sentry/dos-lecturas/page.tsx`: una petición con dos `LecturaFallida` distintas, cada una en su límite
  (decisión del 2026-12-20, «el digest distinto por lectura se mide en el simulacro»). En V0 tienen que llegar las
  dos al receptor, no la primera repetida.
