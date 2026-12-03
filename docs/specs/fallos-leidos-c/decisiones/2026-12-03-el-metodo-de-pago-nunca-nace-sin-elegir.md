# 2026-12-03 · El método de pago: automático con mandato; si no, lo elige Dirección (efectivo o transferencia)

Literal:

«2 · Método de pago — la A: automático. Si la familia tiene mandato SEPA firmado, queda
domiciliada; si no, lo elige Dirección entre efectivo y transferencia. Nunca nace con un
valor que nadie ha elegido.»

Caso: `familias.metodo_pago` (defecto 'efectivo'); `crear_o_anadir_a_familia` no lo manda.

## Medición (2026-12-03)

- `crear_o_anadir_a_familia` crea la familia solo con (centro_id, etiqueta): el método sale del DEFAULT
  'efectivo'. `registrar_mandato_sepa` la pasa a 'sepa' si nadie lo eligió a mano (`NOT metodo_pago_manual`),
  pero solo mientras ninguna matrícula de la familia esté activada.
- Dirección ya lo elige en la ficha (`fijarMetodoPagoFamilia`: sepa, efectivo, cheque_guarderia,
  transferencia; lo marca `metodo_pago_manual`).
- `recibos.metodo` YA admite NULL (el recibo esporádico sin método lo usa). El motor y las tres funciones que
  crean carcasas (`anadir_cargo_puntual`, `resolver_devolucion`, `resolver_sobrante_cheque`) copian el de la
  ficha.
- Producción: 3 familias vivas. Dos 'sepa' (con mandato). Una 'efectivo' sin elegir: sin mandato, sin
  recibos, matrícula sin activar (un alta a medias). Pasarla a «sin elegir» no deshace nada.
- Diseño: `familias.metodo_pago` admite NULL («sin elegir») y pierde el DEFAULT; la familia nace así; el
  mandato firmado la domicilia si estaba sin elegir, por cualquier camino (la firma digital del tutor y la
  presencial de Dirección, y aunque la matrícula ya esté activada: no hay elección de nadie que pisar); si no,
  Dirección lo elige en la ficha. Aprobar un mandato propuesto (`decidir_mandato_propuesto`, la familia ya
  validada) también la domicilia si estaba sin elegir (medido el 2026-12-03: era la única otra función que activa
  un mandato, y no tocaba el método). La ficha conserva las opciones que ya tenía (cheque guardería incluido):
  quitar una no se ha decidido.

## Hecho

En `20270226120000_fix_lo_que_queda_censo_c` (PR #572): `familias.metodo_pago` sin DEFAULT y con NULL («sin elegir»); `registrar_mandato_sepa` y `decidir_mandato_propuesto` domicilian a la familia sin método; la familia de producción que nació «efectivo» sin elegir vuelve a NULL. En la app, `MetodoPagoFicha` con «sin elegir» y su aviso. Test: `metodo-pago-familia.rls.test.ts`; mutado en la CI (C4), 3 rojos.
