# 2026-12-03 · ¿Ha cambiado alguna vez la versión de términos o privacidad? Medido, sin abrirlo

Petición de Jose, literal:

«3 · Y de ahí sale una cosa que quiero medida, sin abrirla: necesitaReconsentimiento existe y
no lo llama nadie. ¿Ha cambiado alguna vez la versión de privacidad o la de términos en
producción? Si nunca ha cambiado, no ha mordido y lo apuntas con el dato. Si cambió, hay
familias operando con un consentimiento de una versión vieja y nadie se lo ha pedido, y eso
es un trabajo propio que ordenamos después.»

## El dato (2026-12-03)

- Código: `CONSENT_VERSIONS.terminos` y `.privacidad` valen `'v1.0'` desde que existen (66bbd1a1, #88, 2026-06-14);
  `git log -L` no da ningún otro cambio de esas dos líneas.
- Producción (solo lectura, control 25006): en `consentimientos` solo hay `v1.0` para los dos tipos (7 filas de cada
  uno, 7 usuarios, del 2026-06-23 al 2026-10-10). La caché de `usuarios`: 7 con `v1.0`/`v1.0`, 3 con NULL/NULL.
- Nunca ha cambiado: `necesitaReconsentimiento` sin llamadores no ha mordido.

Para que no muerda en silencio el día que cambie: `src/test/guards/version-de-consentimientos.test.ts` fija las dos
versiones en `v1.0` y, si se suben, se pone rojo diciendo que nadie pide el re-consentimiento.

Visto de paso al medir, sin abrirlo: los 3 de la caché NULL no tienen NINGUNA fila de términos ni de privacidad. Son
el superusuario (2026-05-13, sin rol vivo), una profe (2026-05-15, antes de #88) y una admin de centro (2026-10-19).

## Hecho

Medido (arriba). El guard `src/test/guards/version-de-consentimientos.test.ts` entró en el #571 (2dfc628c, mergeado
el 2026-12-03). Lo visto de paso no se abrió, como se pidió. Un rol vivo sin acuse lo trata
`2026-12-03-la-puerta-del-acuse-al-entrar.md`: esa cuenta no se toca, y la puerta le pide el acuse al entrar.
