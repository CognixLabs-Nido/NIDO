# 2026-12-20 · El lock regenerado desde 79af496a y `devEngines` con npm 11.21.3 van en el PR del simulacro

Decisión del responsable, literal:

> «Sí a las dos: el lock regenerado desde 79af496a (solo las 44 entradas de ruido, sin tocar versiones) y
> devEngines con npm 11.21.3, los dos en el PR del simulacro. Bien medido lo de que npx desde un npm 10 también
> falla: ponlo en la spec, porque es justo lo que intentaría alguien que se encuentre el rojo.»

Sustituye a lo que obligaba «El lock se regenera siempre con npm 11.21.3» para el #590: el #590 se mergeó
(2026-12-20 20:02:40Z) con el lock de npm 10 antes de cambiarlo.

## Lo que obliga

- En el PR del simulacro, `package-lock.json` = el que genera npm 11.21.3 desde `package.json` y
  `package-lock.json` de `79af496a` con
  `install --package-lock-only --save-exact --ignore-scripts @sentry/nextjs@11.28.0`. Frente a main solo cambian
  las 44 entradas de ruido; ninguna `version`, `resolved` ni `integrity`.
- En `package.json`:
  `"devEngines": { "packageManager": { "name": "npm", "version": "11.21.3", "onFail": "error" } }`.

## Si te sale `EBADDEVENGINES`

Tu npm no es el 11.21.3 y npm se niega a instalar o regenerar el lock (medido el 2026-12-20: npm 10.9.8 con
`install --package-lock-only` y con `npm ci`, c=1).

**`npx npm@11.21.3 install …` desde un npm 10 también falla**, con el mismo error y diciendo que tu versión es la
10: `devEngines` lee la versión de `npm_config_user_agent`, y esa variable la pone el `npx` de fuera, que es el
npm 10. Lo que sí funciona es un npm 11.21.3 instalado de verdad, por ejemplo `npm install -g npm@11.21.3` (o
uno descargado y llamado directamente, sin `npx` delante).

### Medido al ponerlo (2026-12-20): no es solo `install`

Con `devEngines` en `package.json` y npm 10.9.8, en este repo falla **cualquier** orden de npm, no solo
`install` y `ci`: `npm run`, `npx` (también `npx prettier`), `npm exec` y `npm ls`, todas con c=1. Los binarios
llamados directamente siguen funcionando (`node_modules/.bin/prettier`, c=0). Y `"11.21.3"` es una versión
exacta: un npm 11.21.4 también fallaría.
