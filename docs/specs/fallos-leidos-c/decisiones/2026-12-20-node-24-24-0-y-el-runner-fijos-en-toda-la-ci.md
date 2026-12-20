# 2026-12-20 · Node 24.24.0 y el runner, fijos en toda la CI

Decisión del responsable, literal:

> «A, fijando node 24.24.0 en los seis setup-node. Y de paso fija también el runner: hoy unos workflows van en
> ubuntu-latest y otros en ubuntu-24.04, y esa es la causa de raíz —dos imágenes distintas—. Con el runner y el
> node fijos, la CI deja de depender de cuándo GitHub mueve ubuntu-latest, y subir node pasa a ser un cambio
> que alguien decide, que es justo lo que queremos.
>
> B no, porque un rango devuelve el ruido en el lock, que era el motivo de todo esto. Y C tampoco: un aviso que
> nadie mira es lo que ya teníamos.
>
> Pantallas pasa de node 24.22.3 a 24.24.0. Eso lo mide su propio check: si algo cambia ahí, mejor verlo ahora
> que el día que GitHub lo mueva solo.»

## Lo que lo motivó (medido el 2026-12-20)

- El run 50675991586 (rama `mut/sentry-simulacro`, con `devEngines` en npm 11.21.3) se cayó en
  `actions/setup-node`, en su `npm config get cache`: `EBADDEVENGINES … "11.21.3" does not match "11.19.1"`.
- `node-version: 24` coge el node que trae la imagen. En los runs del 2026-12-20: `ubuntu-latest` (imagen
  `ubuntu-26.04`) trae node 24.24.0 con npm 11.21.3; `ubuntu-24.04` trae node 24.22.3 con npm 11.19.1.

## Lo que obliga

- `node-version: 24.24.0` en todos los `actions/setup-node` (ci-main, los tres de ci-pr, pantallas, rls-local y
  el simulacro).
- Un solo runner en todos los jobs: `ubuntu-24.04`. No `ubuntu-26.04`: en ella `playwright install chromium`
  contesta «Playwright does not support chromium on ubuntu26.04-x64» (run 50423338475, 2026-12-19), y Pantallas
  no puede correr ahí.
- Descartados: el rango de versiones de npm (B) y `onFail: warn` (C).
