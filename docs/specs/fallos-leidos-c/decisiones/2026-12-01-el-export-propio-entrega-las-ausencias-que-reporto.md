# 2026-12-01 · El export propio entrega las ausencias que la persona reportó, leídas en el servidor

Medido en la CI del PR #564 (2026-12-01): el export de la persona por el superusuario traía las ausencias que
ella reportó y su propio `/export/me` no, porque `ausencia_select` solo deja ver una ausencia a la familia con
`puede_ver_agenda` sobre un vínculo vivo y no mira quién la reportó. Tres salidas propuestas: (1) leerlas en el
servidor, con el servicio, como los mandatos; (2) una rama `reportada_por = auth.uid()` en la policy; (3) dejarlo
como hoy. Literal:

«Opción 1, y por esta razón: el artículo 15 se cumple entregándole sus datos en su
exportación, no dándole visibilidad en pantalla sobre un niño con el que ya no tiene
vínculo. La 2 abriría eso y es precisamente lo que estamos cerrando. Y me gusta que use el
mismo mecanismo que ya existe para los mandatos, en vez de inventar otro.

Dos controles que quiero en el mismo test:

- Negativo: una ausencia del mismo niño reportada por OTRA persona no sale en su export. El
  filtro es "la reportó ella", no "es de un niño que conoció".
- Positivo: el resto de su export no cambia ni una fila respecto a hoy, y las pantallas no
  cambian nada para nadie.

Y confírmame que el superusuario y ella acaban viendo exactamente el mismo conjunto de
ausencias suyas, porque esa diferencia es la que te hizo dejar el test rojo y es la que
tiene que desaparecer.

Con eso, CI y listo.sh.»

## Hecho

PR #564. Las ausencias que la persona reportó se leen con el servicio, como los mandatos, tras autorizar
`export_datos_sujeto` y dentro de su alcance; la policy `ausencia_select` no cambia.

- Tests (`src/test/rls/export-por-centro.rls.test.ts`): el negativo, «una ausencia del mismo niño reportada por otra persona no sale en el export de nadie de P»
  (ella, el superusuario y la Dirección desde A); el positivo, «/export/me: … lo de hoy y las ausencias que reportó» (el
  resto, fila a fila contra `hoy()`; con su sesión sigue sin verlas); y «el superusuario exporta a la persona entera: lo mismo
  que ella recibe», con el mismo conjunto de ausencias nombrado.
- Cada defensa, con su control negativo por mutación en la CI (una rama por mutación, predicciones escritas antes): el resultado, en el PR #564.
