# 2026-12-31 · El menú inferior lleva iconos: el icono arriba y la palabra debajo

- **Fecha:** 2026-12-31
- **Quién decide:** el responsable, tras instalar la app en su móvil.
- **Completa a:** `2026-12-28-el-boton-de-perfil-siempre-y-lo-que-cae-de-cada-menu.md` (los cinco sitios no cambian).

Literal:

> «Lo que pide para la próxima: el menú inferior con ICONOS, no solo texto. Como en sus otras apps: icono arriba
> y la palabra debajo, en los cinco botones y en los tres roles. Elige iconos que se entiendan sin leer —el de
> Perfil con el avatar, como ya habíamos dicho— y que sea la misma familia de iconos en toda la app.
>
> Entra en el tramo 2 y seguimos.»

## Lo que obliga

- Cada sitio del menú inferior, en familia, profesora y Dirección, lleva su icono encima de la palabra.
- Una sola familia de iconos en toda la app: Ionicons, de `@expo/vector-icons` (la versión que fija el SDK 58,
  `^15.0.2`, con `expo-font` declarada). Las tres rayas de la cabecera también salen de ella; ningún carácter suelto.
- El activo, con el icono lleno y el color primario; los demás, con el de contorno.
- Perfil: el avatar, `person-circle`.
- Es una dependencia nueva que la spec del PR 2 no tenía (comportamiento 6): se añade allí.

## Lo que NO cubre

- Los iconos en las líneas del menú de las tres rayas: no se han pedido.
- La foto del avatar de cada persona en el botón de Perfil: llega en el tramo 3, con la subida del avatar (C4), y el
  icono queda de respaldo. Decisión aparte: `2026-12-31-el-boton-de-perfil-ensenara-la-foto-cuando-haya-avatar.md`.
