# 2026-12-19 · El crash del pase rápido con `?momento=` se arregla en este PR, y antes se mide en producción

Decisión del responsable, literal:

> «1 · Sí, el pase rápido se arregla en este PR y es lo primero. Es un crash en la pantalla que acabamos de
> construir para Jose, en la ruta que la propia app genera al cambiar de día, y lleva en main desde el
> #583. Antes de arreglarlo, mide si está en producción ahora mismo: abre la dirección con ?momento= en
> producción y dime qué sale. No lo dejes en «sin medir», porque Jose la va a abrir.
> Y cuando esté arreglado, mide el menú dentro del pase, que es lo que no se pudo medir porque la
> página caía antes.»

## Lo que obliga

- Primero, medir en producción qué sale al abrir `/teacher/aula/<id>/pase-rapido?momento=…`.
- Después, el arreglo: `PESTANAS_PASE` y `PestanaPase` salen del fichero `'use client'` a uno que pueda
  importar la página de servidor.
- Con el arreglo, el job «Pantallas (app real)» mide el menú dentro del pase.
