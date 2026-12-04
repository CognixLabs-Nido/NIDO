# 2026-11-30 · El export de una persona es del centro desde el que se pide

Decisión del responsable, literal:

> «Cambio el orden: antes de la facturación, el export. Las 11 lecturas que cruzan son todas el mismo sitio
> —/export/usuario/[id] sin filtro de centro— y lo que sale por ahí son datos personales de un centro por la puerta de
> otro. Es la regla de Jose y además es el artículo 15, así que va primero y es corto.
>
> Lo quiero así:
>
> - El export de una persona devuelve solo lo del centro desde el que se pide. Quien dirija dos centros tendrá que
>   salir y entrar en el otro, que es literalmente lo que dijo Jose.
> - /export/me no cambia: son los datos propios de la persona y es legítimo.
> - Mídelo antes: con Dirección de A y B, qué sale hoy por cada una de las 11 lecturas y qué sale después. Control
>   positivo: con Dirección de un solo centro, el export sigue devolviendo exactamente lo mismo que hoy, sin perder
>   nada; si pierde algo, has roto el artículo 15 por el otro lado.
> - Control negativo por cada defensa.
> - Y que el guard de lecturas-entre-centros baje de 29 a 18, con el número exacto, para que nadie las reintroduzca
>   sin darse cuenta.
>
> Después, la facturación cruzada con la regla del mes completo.»

La regla de Jose que lo funda: `2026-11-30-los-centros-no-se-cruzan.md`.

## Qué se hace

Medido el 2026-11-30, dos frases de arriba no podían cumplirse al pie de la letra, y el responsable las corrigió
el mismo día (cada corrección en su fichero):

- el control positivo: `2026-11-30-el-export-de-una-persona-control-positivo-menos-lo-de-otro-centro.md`;
- «/export/me no cambia» y «18»: `2026-11-30-el-export-propio-se-construye-centro-por-centro.md` (19);
- el alcance: `2026-11-30-el-export-por-centro-un-solo-pr-con-sus-dos-migraciones.md`;
- y una condición: `2026-11-30-el-articulo-15-se-entrega-entero.md`.

1. Medir antes, con una persona con datos en A y en B y Dirección de los dos: qué devuelve hoy cada una de las 11
   lecturas del export de esa persona pedido desde A, y la foto de hoy con Dirección de un solo centro.
2. El export de una persona por la ruta de Dirección se acota al centro desde el que se pide (el de la sesión, no uno
   que mande el navegador).
3. Control negativo de cada defensa, y el guard de lecturas entre centros con el número exacto.

## Hecho

PR #564 (`fix/export-por-centro`). Migraciones `20270216120000_fix_export_de_una_persona_por_centro` y
`20270217120000_fix_consentimientos_no_cruzan_de_centro`, aplicadas por Jose el 2026-12-01 y verificadas en producción en
solo lectura (md5 de las tres funciones, la policy, el registro).

- La base: `export_datos_sujeto(tipo, sujeto, p_centro_id)`; quien pide es responsable de ese centro con la persona con rol
  vivo en él, y cada una de las nueve secciones con centro da solo las de ese centro. El niño y el tutor de otro centro, 42501.
- La app: las diez lecturas de sesión del export, por el alcance que devuelve la base; la ruta toma el centro de la sesión.
- El guard de lecturas entre centros, con el número exacto: 19.
- Tests (`src/test/rls/export-por-centro.rls.test.ts`): «la admin de A y de B, desde A: todo lo de A y nada de B, sección por sección», «la misma admin, desde B»,
  «las nueve secciones de la base, desde cada centro», «lo bloqueado y sus consultas, desde cada centro» (`privado.datos_bloqueados` y `privado.consultas_datos_bloqueados`, con dos niños purgados), «niño de B pedido desde A», «el tutor de una familia de B pedido
  desde A», «la ruta del export de una persona» (cuatro casos); `roles-de-otros.rls.test.ts` y
  `check-lecturas-por-centro.test.ts` (19).
- Cada defensa, con su control negativo por mutación en la CI (una rama por mutación, predicciones escritas antes): el resultado, en el PR #564.
