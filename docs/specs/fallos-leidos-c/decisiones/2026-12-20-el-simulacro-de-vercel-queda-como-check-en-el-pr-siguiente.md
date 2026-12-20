# 2026-12-20 · El simulacro de Vercel se queda como check permanente, en el PR siguiente al #590

Decisión del responsable, literal:

> «El simulacro sí se queda como check permanente, pero en el PR siguiente, no en el #590, para no
> engordarlo. Y declarado en listo.py desde el primer commit, que ya nos pasó una vez. La razón para
> quedárselo: hemos estado ciegos y lo que nos ha descubierto no lo vigilaba nada; el día que alguien toque
> la versión del SDK o la forma de capturar, ese check es el único que lo nota.»

## Lo que obliga

- El #590 no lleva el simulacro.
- El PR siguiente lo trae como check de la CI (desde la rama de medida `mut/sentry-receptor`), y su primer
  commit lo declara en `scripts/listo.py`.
