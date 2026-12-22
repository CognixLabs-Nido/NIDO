# 2026-12-22 · El fondo de la ficha se baja en un módulo aparte, solo con `download`; la regla de la 10c no se toca

- **Fecha:** 2026-12-22
- **Quién decide:** el responsable.

Literal:

> «Sí: módulo aparte, solo con download y la comprobación del sha256, y el test ampliado a ese módulo
> prohibiéndole las URL firmadas, las públicas y la subida. La regla de la 10c no se toca: lo que decidió
> entonces sigue valiendo, y lo nuevo entra con el permiso mínimo y vigilado.»

## Lo que obliga

- La ruta de la copia firmada, su lectura y las plantillas siguen sin Storage ni cliente de servicio
  (`ficha-pdf/__tests__/plantillas.test.ts`, intacto en lo que ya prohibía).
- Un módulo aparte baja el fondo con el que se firmó, del bucket `plantillas-fondo`, solo con `download`, y
  comprueba su sha256 contra el de la firma: si no coincide, lanza y no se compone nada.
- El mismo test barre ese módulo y le prohíbe `createSignedUrl`, `getPublicUrl` y `.upload(`.
