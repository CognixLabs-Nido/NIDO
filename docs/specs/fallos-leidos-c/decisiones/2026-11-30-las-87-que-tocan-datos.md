# 2026-11-30 · De las 87 migraciones con transacción propia: cuáles tocan datos

Decisión del 2026-11-30. El vigía cierra la deriva de catálogo de las 87, no lo que una de ellas pudiera haber
hecho a los DATOS al aplicarse dos veces (una en el ensayo con su `COMMIT` propio, otra a mano). Literal:

«4 · Queda un residuo de las 87 que tú mismo señalas: si alguna cambió datos al aplicarse
dos veces. Eso no lo cierra el vigía. Dime, en lectura corta, cuáles de las 27 candidatas
tocan datos —insert, update o delete— y si en producción hay rastro de doble aplicación. Si
ninguna toca datos, se acabó y lo apuntas; si alguna sí, lo miramos.»

## Hecho

Las candidatas eran 24 migraciones de 20 PRs (#233 a #281), no 27: el 27 que se dijo era un recuento mal hecho.
Se buscó INSERT, UPDATE, DELETE y TRUNCATE fuera de los cuerpos de función (lo que se ejecuta al aplicar; los
`DO` cuentan, y ninguna de las «sin DML» tiene `DO`). Control: las líneas de DML de esas 20 están dentro de
cuerpos `$function$` (comprobado a mano en las de una sola línea).

20 no tocan datos. Las 4 que sí, y por qué aplicarlas dos veces deja lo mismo que una:

- `20260821120000_phase_imagen_iu0_consent_por_nino`: su primera sentencia es `ADD COLUMN nino_id` sin
  `IF NOT EXISTS`, así que una segunda aplicación falla ahí y se deshace entera. Su DELETE (consentimientos de
  imagen sin niño) y su UPDATE (recalcula `puede_aparecer_en_fotos`) tampoco hacen nada la segunda vez.
- `20260821140000_phase_imagen_iu0_fuente_unica_consent_b2`: solo recalcula `ninos.puede_aparecer_en_fotos`
  con la función (el resto de su DML vive en un trigger).
- `20260826120000_phase_alta_u4_prospecto_nino`: rellena `lista_espera.nino_id` solo `WHERE nino_id IS NULL`
  y con un único niño que case.
- `20260830120000_phase_matriculas_activada_at`: sus dos UPDATE son `WHERE activada_at IS NULL`.

Rastro en producción: no se puede medir, porque `schema_migrations` tiene una fila por versión, sea cual sea
el número de aplicaciones. Tampoco hace falta: las cuatro son idempotentes y una aplicación temprana solo
adelantó el mismo efecto. Se acaba aquí.
