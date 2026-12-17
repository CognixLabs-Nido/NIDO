# ADR-0052: Recibos a grano familia, ciclo borrador → confirmado y cierre de mes reabrible

## Estado

`accepted`. **Supera parcialmente a [ADR-0050](ADR-0050-modelo-cuotas-recibos-remesas-f12b.md)**:
sus decisiones C, D, F y H. La tabla de abajo da el estado de cada una.

Las decisiones se tomaron y se aplicaron entre el 2026-07-13 y el 2026-08-15; este ADR las
documenta después, el 2026-10-10.

**Fecha:** 2026-07-13 (F-4-0) → 2026-08-15 (R-5)
**Autores:** responsable + claude-code
**Fase del proyecto:** posterior a F12-B. Serie F-4 (recibos por familia), bloque B y serie R.

## Contexto

ADR-0050 (F12-B) montó el ciclo de cobro **por niño**:

- la asignación de cuotas era por niño y mes (`asignacion_cuota`);
- un motor de cierre, `cerrar_mes_cobros`, generaba recibos ya definitivos;
- el método de pago era por niño;
- el cierre de mes era **inmutable**: «`cierre_mensual` sin UPDATE/DELETE; no se reabre. Errores →
  recibos correctivos/esporádicos + devoluciones» (decisión F).

Con la familia como unidad (ADR-0051), ese modelo dejó de encajar:

- Una familia con dos hijos recibía dos recibos y el **descuento por hermanos** no tenía dónde
  calcularse.
- Las cuotas había que volver a asignarlas cada mes.
- La directora no tenía forma de **revisar los recibos antes de darlos por buenos**. Tampoco podía
  corregir un error después de confirmar: la única salida era un recibo esporádico de ajuste,
  que ensucia el mes (cabecera de R-5).
- Regenerar el mes **borraba lo escrito a mano**. `generar_recibos_mes` borraba el borrador entero
  y lo volvía a crear (cabecera de R-2).

Restricciones:

- **Datos:** 0 datos reales cuando se rehízo, así que el esquema se cambió sin backfill (F-4-0,
  F-4-1).
- **Dinero:** en céntimos enteros.
- **Migraciones:** van a mano por el SQL Editor.
- **IBAN:** solo se descifra en el servidor (ADR-0050, se mantiene).

## Opciones consideradas

> Son las disyuntivas que documentan las migraciones y los PRs de la serie. No hay un documento
> de diseño previo para el cambio de conjunto.

### Grano del recibo

- **Por niño** (ADR-0050). Más simple, pero no admite descuentos de familia y multiplica los
  recibos.
- **Por familia (elegida, F-4-1).** Un recibo regular por familia y mes, con las líneas de todos
  los hijos.

### Dónde se ancla el cierre del mes (decisión R8, F-4-3)

- Al generar los recibos.
- Al generar el fichero del banco. **Descartado:** el efectivo, el cheque guardería y la
  transferencia no generan fichero, así que esos meses no se cerrarían nunca.
- **Cuando ya no queda ningún borrador regular en el mes (elegida).** El cierre significa «mes
  íntegramente procesado».

### Cómo corregir un recibo ya confirmado (R-5)

- **Statu quo:** un esporádico de ajuste. Ensucia el mes.
- **Desconfirmar (elegida, «decisión de Jose (A)»):** el recibo vuelve a borrador, se edita y se
  confirma de nuevo. El candado sigue, pero tiene llave y la llave se ve.

### Qué pasa con lo escrito a mano al regenerar (R-2, R-3)

- **Borrar y reconstruir** (antes): lo manual se pierde.
- **`origen` en cada línea (elegida):** el motor solo vacía las automáticas y reutiliza el recibo,
  con el mismo id.
- Para una línea automática tocada a mano:
  - **Bloquear la edición.** Descartado, porque sería trabajo perdido.
  - **Convertirla en manual (elegida, B1).**

## Decisión

**Recibos a grano familia, con un ciclo borrador → confirmado por recibo, cierre de mes anclado a
«mes íntegramente procesado» y reabrible desconfirmando un recibo que no esté en ninguna remesa.**

### Esquema (F-4-0, F-4-1, F-4-2)

- **`recibos.familia_id NOT NULL`**, y `nino_id` pasa a ser informativo. Hay un único recibo regular
  por familia y mes, con un índice único parcial que deja fuera esporádicos, devoluciones y
  borrados.
- **`lineas_recibo.nino_id` admite NULL:** una línea sin niño es una línea familiar, como el
  descuento por hermanos, el saldo o un cargo de la familia.
- **`estado_recibo` gana `borrador`.**
  - El motor crea los recibos en `borrador`.
  - Confirmar es pasar de `borrador` a `pendiente_procesar`.
  - Los esporádicos nacen confirmados.
- **`metodo_pago` gana `cheque_guarderia`.**
- **`conceptos_cobro` tiene un modelo de valor único** (F-4-0):
  - `signo`: +1 cobro, −1 descuento;
  - `tipo_valor`: `fijo` → `importe_centimos`, `porcentaje` → `porcentaje_bp`;
  - `tipo_concepto`: la periodicidad;
  - `ambito`: niño o familia;
  - `concepto_base_id`, para los descuentos porcentuales. Desde PR-8 también puede ir en un
    descuento fijo, para que una familia pueda elegir porcentaje; un cobro no la lleva.

  Desaparecen `precio_mensual_centimos` y `precio_diario_centimos`.

- **La asignación es permanente:** `asignacion_concepto`, sin mes (F-4-2). La edición de cada mes
  vive en las líneas del borrador. Se borran `asignacion_cuota` y `aplicaciones_concepto`.

### Motor (F-4-3, B1, B2, R-2)

- **`generar_recibos_mes(centro, anio, mes)`** genera los borradores de cada familia.
  - Se puede volver a ejecutar: nunca regenera un recibo confirmado y un mes cerrado no se regenera.
  - Usa un advisory lock por centro y mes.
  - Se borra `cerrar_mes_cobros`.
- **Pases**, con los nombres de la migración:
  - PASE 1: cargos de cada niño;
  - ~~PASE 2: becas fijas, en negativo~~ (retirado en el PR-9, ver abajo);
  - PASE 1b: cargos de la familia;
  - PASE 3: descuentos, incluido el **de hermanos**: el que más paga es el primero y no lo recibe;
    si hay empate, decide `nino_id` ASC;
  - PASE 4: saldo a favor del mes anterior.
- **Importe por año de nacimiento (B1).** Precedencia: ajuste manual del niño, luego la tarifa por
  año (si el concepto tiene el flag y hay fila para ese año) y luego el importe base.
- **Beca de comedor v2 (B2).** Cada tramo separa el mes al que corresponde la beca del mes en que se
  aplica.
  - La beca solo descuenta cuota positiva y nunca deja el recibo en negativo.
  - El exceso se registra en `beca_comedor_desborde`, que se resuelve por transferencia o
    difiriéndolo al mes siguiente.
  - Un desborde resuelto queda cerrado al regenerar (B2-3).
  - **Importe por alumno (PR-10, 2026-10-24).** Una carga (los tramos `normal` de un mes
    correspondiente) lleva el importe de cada becado, que varía con los ingresos de la familia;
    el mes de aplicación sigue siendo el de toda la carga y se elige al cargarla. La carga nueva
    viene rellena con los importes de la anterior, y se ponen varios de golpe con selección
    múltiple. Al editarla, un becado marcado después recibe su tramo sin rehacer la carga; los
    tramos ya descontados no se tocan, y con alguno así la carga no cambia de mes. Sin migración:
    el importe ya vivía en cada tramo; lo único que lo hacía común era la app. Si el recibo de esa
    familia ya está validado, la beca nueva no entra hasta volverlo a borrador y recalcular, y el
    formulario lo avisa.
  - **Panel de becas (PR-11, 2026-10-24).** Arriba de la pestaña, una fila por alumno con beca
    (los becados y quien tenga un tramo en el curso) y una columna por mes: el importe de cada
    beca, con el color de su estado. «Descontada» es el tramo `aplicada`; «en recibo sin validar»,
    el pendiente cuya línea (`lineas_recibo.beca_tramo_id`) ya está en el borrador; «por aplicar»,
    el que aún no tiene línea. Con el total del curso, lo aplicado y lo que queda. Sin migración.
    Lo que no cupo en un recibo (desborde) no se cuenta dos veces: se le quita a la beca de ese
    recibo y se reparte entre los hermanos con la regla del diferido (resto mayor); lo diferido
    vuelve como tramo `resto`, que cuenta por sí mismo, y lo devuelto por transferencia cuenta
    como aplicado. Así, beca del curso = aplicado + queda.
  - Spec: `docs/specs/beca-comedor-v2.md`.
- **Desde la incorporación (fase 8a, `20270120130000`, decisión del responsable del 2026-11-14):** un
  hijo activo cuenta solo si está incorporado ese mes o antes (`ninos.fecha_incorporacion`). De un
  mes anterior no se cobra nada (ni cargos, ni descuentos, ni becas) y una familia sin hijos
  incorporados ese mes no tiene recibo. Ver `docs/specs/altas-serie.md`, «Fase 8».
- **El mes de la incorporación, por días (`20270121120000`, decisión de Jose del 2026-11-14):** si
  no entra el día 1, las mensuales sin servicio y los descuentos fijos del niño se cobran por días
  naturales desde la entrada (que cuenta), al céntimo y con los empates hacia arriba en valor
  absoluto (`privado.prorrateo_incorporacion`). Los de porcentaje salen de la base prorrateada.
  Ver `docs/specs/altas-serie.md`, «El prorrateo del mes de incorporación».
- **Origen de cada línea (R-2):** `automatico` | `manual`. El motor nunca toca una manual.
  - El tope de la beca se mide sobre el recibo entero, manuales incluidas.
  - Los descuentos que se derivan de otras líneas solo miran las automáticas.
  - **La corrección a mano manda** (`20270121120000`, decisión del responsable del 2026-11-14): una
    manual con concepto sustituye a la automática del mismo niño (o de la familia) y concepto; el
    motor la quita después de derivar los descuentos. Hasta entonces volvía al lado y se cobraba dos
    veces.

### Ciclo y congelado (F-4-3, R-5)

- **El congelado de los recibos regulares y sus líneas va por estado.**
  - `borrador`: editable.
  - Al salir de borrador: inmutable salvo el avance de estado y de `fecha_envio_banco`.
  - El parte de servicios sigue congelándose por mes cerrado.
  - `service_role` está exento: es el backend de confianza.
- **`confirmar_recibo`** confirma un recibo. Cuando ya no queda ningún borrador regular en el mes,
  ancla `cierre_mensual` (R8).
- **`desconfirmar_recibo` (R-5)** devuelve `pendiente_procesar` a `borrador`, con dos condiciones:
  - **solo desde `pendiente_procesar`:** `cobrado_manual` queda fuera, porque ese dinero ya ha
    entrado;
  - **solo si el recibo no está en ninguna remesa creada y no borrada.** Lo comprueba
    `recibo_en_remesa`, que comparten el trigger y la RPC.
- **Desconfirmar reabre el mes.** Borra la fila de `cierre_mensual` y la auditoría registra la
  reapertura (`audit_cierre_mensual`). Al confirmar el último borrador, el cierre se vuelve a
  anclar.
- **Lo que no toca desconfirmar:** el contenido económico. Es un UPDATE de una sola columna y el
  bloque de inmutabilidad sigue intacto.
- **Editar a mano (R-3):** añadir una línea la crea `manual`, y editar una automática la convierte
  en manual. El botón de «Recalcular el mes» (R-1) encadena `proponer_asignaciones` y
  `generar_recibos_mes`, e informa de lo que ha cambiado de verdad.
- **Importe propio (PR-6, 2026-10-23):** el importe distinto de un niño, o de una familia (su
  descuento por hermano, por ejemplo), se fija en su asignación (`importe_override_centimos`) y se
  arrastra cada mes hasta que se cambie. Editar la línea del borrador corrige solo ese mes. Solo
  en conceptos de importe fijo que el motor cobra cada mes; en un diario es el precio por día.
- **Descuento por hermano, fijo o porcentaje por familia (PR-8, 2026-10-24):** en un descuento con
  base, la asignación elige además el tipo: un importe propio lo hace fijo y un porcentaje propio
  (`porcentaje_override_bp`) lo hace porcentual sobre la base del concepto (la escolaridad), nunca
  sobre todo lo que se le cobra a ese hermano. Nunca van los dos juntos (CHECK), y sin ninguno
  manda el concepto. Decisión del responsable: en la García 30 €, en la Pérez el 15 % de la
  escolaridad del segundo hermano. La estructura del PASE 3 no cambia: el que más paga, completo.
  Un porcentaje propio solo vale en un descuento con base, y a un concepto con porcentajes propios
  no se le quita la base (triggers, 23514).
- **Una sola forma de poner una beca (PR-9, 2026-10-24):** se eliminan `tipos_beca` y `becas`, el
  PASE 2 del motor que las restaba y su sección en `export_datos_sujeto`. Había dos formas de poner
  una beca de comedor que se sumaban sin avisar, y el control de desborde solo vigilaba la nueva;
  la vieja tenía 0 filas en producción. La beca de comedor es la de las cargas (B2); una beca que
  no es de comedor es un concepto negativo con el importe propio del niño (PR-6), que aplica el
  PASE 3. Decisión del responsable.

### Método de pago y remesa (F-4-3, F-4-5)

- `metodo_pago_familia` va por familia (R10).
- **El método va en la ficha (PR-7, 2026-10-23):** `familias.metodo_pago`, que cambia la directora
  en la ficha de la familia, junto al mandato. Al generar, el recibo coge la excepción del mes
  (`metodo_pago_familia`, el selector de la lista de recibos) si la hay y, si no, el de la ficha:
  un recibo regular ya no nace sin método. Por defecto efectivo. El mandato que la familia firma
  en su alta (ningún hijo con la matrícula activada) la pasa a `sepa` (`registrar_mandato_sepa`),
  salvo que la directora ya haya elegido a mano (`metodo_pago_manual`, lo pone la ficha): **pisar
  lo que la directora puso a mano no vale** (decisión del responsable). Un mandato activado con la
  familia ya dada de alta (desde `/family/recibos` o el presencial de Dirección) no cambia el
  método: la ficha pregunta si se pasa a recibo por banco. Una familia en `sepa` sin
  mandato activo se avisa en la ficha y en la lista: sus recibos no entran en la remesa.
- `get_mandatos_remesa` resuelve el mandato por `recibos.familia_id`. El XML pain.008 se sigue
  generando bajo demanda, igual que en G1 de ADR-0050.

### Estado de cada decisión de ADR-0050

| ADR-0050                                                           | Estado                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Subfases B-0…B-8                                                | Histórico.                                                                                                                                                                                                                                                                                                                                         |
| B. `parte_servicio_diario` como señal de uso                       | **Vigente.** Desde el PR-12 (`20261115120000`), lo apunta cualquier profe del centro en un listado único con todos los niños.                                                                                                                                                                                                                      |
| C. `asignacion_cuota` por niño, concepto, año y mes                | **Superada.** `asignacion_concepto` es permanente y la edición de cada mes va en las líneas del borrador (F-4-2).                                                                                                                                                                                                                                  |
| D. Cierre: mensual = 1 línea, diario = días × precio               | **Superada en el motor.** `cerrar_mes_cobros` se borra y lo sustituyen `generar_recibos_mes` y `confirmar_recibo`. El cálculo de una línea mensual y de días × precio se mantiene (F-4-0, F-4-3). Desde el PR-4 (`20261109120000`), quien tiene el mensual de un servicio no paga sus días.                                                        |
| E. Becas como línea negativa, saldo arrastrado                     | **Vigente y ampliada:** beca de comedor v2 con desborde (B2). Desde el PR-5 (`20261110120000`), un tramo descontado pasa a `aplicada` al validar su recibo.                                                                                                                                                                                        |
| F. Cierre de mes inmutable, no se reabre                           | **Superada.** El cierre significa «mes íntegramente procesado» (R8) y desconfirmar un recibo que no está en ninguna remesa lo reabre, con traza en la auditoría (R-5).                                                                                                                                                                             |
| G1. XML pain.008 bajo demanda                                      | **Sustituida el 2026-11-01** (P-1 de «Reabrir una remesa», `altas-serie.md`; ver ADR-0050): el fichero se guarda la primera vez y se entrega ese, porque regenerado cambia el IBAN y el `MndtId` si la familia firma otro mandato. En el código desde `20261220120000` (R-1). Antes: solo cambiaba que el mandato se resuelve por familia (F-4-5). |
| H. Método de pago por niño                                         | **Superada.** Va por familia (R10), y se añade `cheque_guarderia`.                                                                                                                                                                                                                                                                                 |
| I. Estados del recibo                                              | **Vigente**, con `borrador` añadido delante.                                                                                                                                                                                                                                                                                                       |
| J. Precio congelado en `lineas_recibo`                             | **Vigente.** Las líneas se editan en el borrador (R-2, R-3) y el total se congela al confirmar. Desde el PR-13 (`20261116120000`), un cargo puntual a varios niños entra de golpe como línea manual en el borrador de cada familia (`anadir_cargo_puntual`).                                                                                       |
| K. Solo Dirección cobra; el IBAN no llega al cliente               | **Vigente.**                                                                                                                                                                                                                                                                                                                                       |
| Congelado afinado de B-5 y doble precio en `conceptos_cobro` (B-4) | **Superados**, por el congelado por estado (F-4-3) y el modelo de valor único (F-4-0).                                                                                                                                                                                                                                                             |

## Consecuencias

### Positivas

- Un recibo por familia, con el descuento por hermanos y los cargos de la familia en el mismo sitio.
- La directora revisa los recibos y los confirma uno a uno. El mes se cierra solo, sea cual sea el
  método de pago.
- Los errores se corrigen sin esporádicos: desconfirmar, editar y confirmar. La reapertura queda en
  la auditoría.
- Lo escrito a mano sobrevive a cualquier regeneración.
- Las becas que paga el ayuntamiento con retraso se descuentan en el recibo donde llegan, sin
  dejarlo en negativo.

### Negativas

- **El cierre de mes deja de ser una garantía de inmutabilidad.** Un mes cerrado puede reabrirse
  mientras alguno de sus recibos no esté en una remesa. La garantía pasa a ser «nada que haya ido al
  banco ni se haya cobrado a mano se modifica».
- Mientras el motor de F-4-3 no estuvo listo, el cierre quedó **temporalmente inoperativo** (F-4-1).
  Se aceptó porque no había datos.
- Se arrastran los follow-ups de ADR-0050: `FRST`/`RCUR` (cancelado el 2026-11-01: el Rulebook procesa FRST como RCUR) y que `cobrado_manual` no distingue efectivo
  de transferencia. _(Nota del 2026-10-22: lo segundo lo cierra el PR-1a de recibos,
  `20261105120000`: el cobro manual guarda su forma, su fecha y una nota. Nota del 2026-10-23: el
  PR-1b, `20261106120000`, añade el cheque guardería / ticket restaurant con su importe; si es menor
  que el recibo, la diferencia va a un recibo esporádico aparte. El cheque mayor que el recibo es el
  PR-1c (`20261119120000`, nota del 2026-10-25): el recibo queda cobrado y el sobrante pendiente,
  en la tabla del desborde de beca con su origen, y la directora lo difiere (una línea de saldo a
  favor en el recibo del mes siguiente) o lo devuelve por transferencia. Otra nota del 2026-10-23: el PR-2, `20261107120000`, cierra el doble cobro de una
  devolución. Cada devolución tiene una sola salida (banco, efectivo o transferencia), la escribe
  `resolver_devolucion` y un trigger rechaza la segunda. Los gastos de devolución van en la propia
  devolución y la salida cobra total + gastos; sustituyen al recibo esporádico de gastos. La cuarta
  salida, llevar la devolución al siguiente recibo, es el PR-14 (`20261117120000`, nota del
  2026-10-24): una línea manual por total + gastos, con referencia a su recibo de origen; si se borra
  la línea, la devolución vuelve a quedar sin resolver. Corregido el 2026-10-25 (`20261118120000`): va
  al recibo del mes siguiente, sin saltar a uno posterior, y si la familia no lo tiene se crea, porque
  la deuda de una familia que se da de baja tiene que tener recibo; con ese recibo ya validado, o el
  mes cerrado sin recibo, la salida no se ofrece. Y otra del 2026-10-23: el PR-3, `20261108120000`,
  no deja validar un recibo con el desborde de beca pendiente (trigger `recibos_validar_sin_desborde`):
  la directora lo resuelve antes, difiriéndolo o por transferencia, y la validación en lote lo salta.)_
- Un cargo diario de ámbito familia no se factura: no hay contador de días bien definido para varios
  hijos (F-4-3, «no se inventa»).

### Neutras

- El panel de Dirección se rehace: pestañas Panel del mes, Conceptos, Asignación permanente, Becas,
  Remesas y Resumen. «Cerrar mes» deja de ser un botón (F-4-4, #223).
- La familia ve su recibo familiar en su portal (F-4-6) y lo descarga en PDF con el logo del centro
  (B4).

## Plan de implementación

Ejecutado:

- [x] **F-4-0** (#214): modelo de valor único en `conceptos_cobro`.
- [x] **F-4-1** (#220): recibos y líneas a grano familia, `borrador` y `cheque_guarderia`.
- [x] **F-4-2** (#221): `asignacion_concepto` permanente; se borran `asignacion_cuota` y
      `aplicaciones_concepto`.
- [x] **F-4-3** (#222): `generar_recibos_mes`, `confirmar_recibo`, congelado por estado (R8) y
      método de pago por familia (R10).
- [x] **F-4-4** (#223): panel de revisión y confirmación.
- [x] **F-4-5 / F-4-6** (#224, #225): remesa por familia y recibo en el portal del tutor.
- [x] **F-6c** (#226): `aplicacion` automática o manual en el catálogo.
- [x] **B1** (#244–#246): tarifa por año de nacimiento.
- [x] **B2** (#247, #248, #251–#253, #276): beca de comedor v2.
- [x] **B3 / B4** (#243, #242): descripción sin el nombre del niño y PDF.
- [x] **R-1…R-5** (#271–#275): recalcular, `origen`, edición a mano, test del ciclo completo y
      desconfirmar.

## Verificación

- **Tests RLS con flag**, activados en la suite nocturna contra producción y en la BD efímera de cada
  PR:
  - `F40_*`, `F41_*`, `F42_*`, `F43_*`, `F45_*`;
  - `B1_TARIFA_ANIO_APPLIED`, `B1_MOTOR_TARIFA_ANIO_APPLIED`;
  - `BECA_COMEDOR_V2_APPLIED`, `BECA_COMEDOR_V2_MOTOR_APPLIED`, `B23_MIGRATION_APPLIED`;
  - `R2_MIGRATION_APPLIED`, `R5_MIGRATION_APPLIED`.
- **R-3 (#273)** añadió 9 casos contra la BD real que fijan el contrato de R-2:
  - una línea manual sobrevive a dos regeneraciones y el recibo conserva su id;
  - un recibo con solo líneas manuales no se borra;
  - el desborde no se duplica;
  - y el resto de casos de #273.
- **R-4 (#274)** prueba el ciclo completo de punta a punta.

## Notas

- **Fuentes:** las cabeceras de las migraciones citadas, en especial las de F-4-3 (decisiones R8 y
  R10), R-2 y R-5, y los cuerpos de los PRs #220, #223, #271 y #273.
- La beca de comedor variable por mes (D-6, `beca_comedor_mes`) existió entre B2-0 y B2-6 y se
  retiró en favor de la v2.

## Referencias

- **Migraciones:**
  - serie F-4: `20260724120000_phase_f40_reconciliar_conceptos_valor`,
    `20260728120000_phase_f41_recibos_grano_familia`,
    `20260730120000_phase_f42_asignacion_persistente`,
    `20260801120000_phase_f43_motor_recibos_familia`,
    `20260803120000_phase_f45_get_mandatos_remesa_familia`;
  - bloque B: `20260814120000_phase_b3_motor_descripcion_sin_nombre`,
    `20260815120000_phase_b1_0_tarifa_concepto_anio`, `20260816120000_phase_b1_1_motor_tarifa_anio`,
    `20260817120000_phase_b2_0_beca_comedor_v2_modelo`,
    `20260818120000_phase_b2_1_motor_beca_comedor_v2`,
    `20260819120000_phase_b2_6_drop_beca_comedor_mes`,
    `20260829120000_phase_beca_b2_3_desborde_resuelto_cerrado`;
  - serie R: `20260827120000_phase_recibos_r2_origen_lineas`,
    `20260828120000_phase_recibos_r5_desconfirmar`.
- **ADRs relacionados:**
  - ADR-0050: F12-B, parcialmente superado por este;
  - ADR-0051: la familia como unidad;
  - ADR-0004: cifrado pgcrypto + Vault.
- **Spec:** `docs/specs/beca-comedor-v2.md`.
- **Diario:** `docs/journey/progress.md`, secciones «Serie F-4», «Bloque B de recibos» y «Serie R».
