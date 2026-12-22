# 2026-12-22 · El mandato no guarda en su fila qué fondo se usó; la ficha sí

- **Fecha:** 2026-12-22
- **Quién decide:** el responsable.

Literal:

> «No. El PDF del mandato se compone una vez, se guarda, y su sha256 ya entra en el sello; como el fondo va
> dentro de ese PDF, queda atado sin guardarlo aparte. Añadir la columna solo traería permisos por columna, tres
> funciones y el export, sin una sola comprobación nueva. Corrige esa frase para el mandato y déjala para la
> ficha, que sí se recompone en cada descarga.»

## Lo que obliga

- `mandatos_sepa` no gana columna. El mandato v4 se compone al firmar, se guarda en el bucket y su
  `documento_sha256` entra en el sello; el fondo queda atado por ir dentro de ese PDF.
- `firmas_ficha` sí guarda el fondo usado, porque la ficha se recompone en cada descarga y la descarga comprueba
  su sha256.
- Corrige la frase «la firma guarda el sha256 del fondo usado» de
  `2026-12-22-fondo-sin-subir-se-firma-con-v1-y-v3.md`, que escribí yo como consecuencia y no era literal del
  responsable.
