# 2026-12-22 · La ficha v2 y el mandato v4 sobre el fondo van en un PR nuevo desde main

- **Fecha:** 2026-12-22
- **Quién decide:** el responsable.
- **Sustituye en parte a:** [2026-12-22-fondo-la-pantalla-entra-en-este-pr.md](2026-12-22-fondo-la-pantalla-entra-en-este-pr.md),
  en lo de que la ficha v2 y el mandato v4 iban en el mismo PR que la pantalla.

Literal:

> «El #597 ya está mergeado y la migración 20270305120000 aplicada en producción. Así que la pieza 2 NO va en el
> #597: abre un PR nuevo desde main.»

> «El .gitignore con docs/plantillas/ sigue sin commitear en la copia de Jose. Recógelo en el primer commit del
> PR de la pieza 2, que si no se pierde en un pull.»

## Lo que obliga

- La pantalla del fondo quedó sola en el #597. La composición (ficha v2, mandato v4, la migración que los
  elige y la comprobación del hash al descargar) va en un PR propio con base main.
- El primer commit de ese PR lleva `docs/plantillas/` en `.gitignore`.
