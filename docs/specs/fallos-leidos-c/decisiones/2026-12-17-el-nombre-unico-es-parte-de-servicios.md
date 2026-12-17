# 2026-12-17 · El nombre único es «Parte de servicios» (en: «Service log»; va: «Part de serveis»)

Literal (decisión pasada por el usuario el 2026-12-17):

«3 · El nombre único es «Parte de servicios», en plural. Razón: «Servicios» a secas choca con
el concepto de servicio del alta y las cuotas —comedor, matinera—, que tú mismo dices que
está bien y es otra cosa. En inglés «Service log» y en valenciano «Part de serveis». Las 24
claves, la novena del export si nombra la pantalla, y el barrido de la regla 12 en los 15
ficheros de comentarios y documentación.
La URL /servicios la dejas como está: no vale la pena otra redirección por esto.

Los puntos 4 y 5 son spec y van después. Empieza por el 1.»

## Hecho (2026-12-17, PR de la rama `feat/anos-de-nacimiento-y-parte-de-servicios`)

- `e5f091a0`: 7 de las 8 claves que nombran el parte, más la del export (`export.doc.secciones.servicios_diarios`),
  dicen «Parte de servicios» / «Service log» / «Part de serveis»: 17 textos (el inglés ya decía «service log» en
  varios). Se quedan con la forma corta `parte_servicio.guardar` («Guardar parte») y `errors.sin_permiso` («este
  parte»), dentro de la propia pantalla. La URL `/servicios` no se toca.
- Barrido de la regla 12: 34 líneas en 22 ficheros (docs, ADR-0050/0052/0063, arquitectura, follow-ups, progress,
  comentarios y nombres de test); también el tercer nombre, «pase de servicios». No se tocan las migraciones aplicadas
  ni las decisiones literales.
- El cero, con su comando: `grep -rniE "parte de servicio([^s]|$)|pase de servicios|servicios diarios|daily
services|part de servei([^s]|$)|serveis diaris" messages src e2e docs --exclude-dir=decisiones` → 5, todos
  excepciones: 3 regex del guard, el enum de `parte-servicio.ts:7` (comedor/matinera/vespertina, un servicio de
  verdad) y el mensaje de la base en `guardar-pase-servicios.test.ts:87` (migración aplicada; la app lo traduce a
  `errors.mes_cerrado`: si llegara a la pantalla, saldría el nombre viejo).
- Guard en `pase-servicios-keys.test.ts`; control negativo P5 (el título a «Parte de servicio»: 2 rojos, los dos en es).
