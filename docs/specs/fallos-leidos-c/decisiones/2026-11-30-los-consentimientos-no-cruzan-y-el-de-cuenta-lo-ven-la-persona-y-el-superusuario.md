# 2026-11-30 · Los consentimientos no cruzan de centro; el de cuenta, la persona y el superusuario

Sobre la policy `consentimientos_admin_select`, que medida el 2026-11-30 deja a Dirección de un centro leer todos los
consentimientos de una persona con rol en él, también los del niño de otro centro. Literal:

«Sobre los consentimientos, los controles que quiero:

- positivo: Dirección de A sigue viendo los consentimientos de los niños de A, y las
  pantallas que los leen no pierden nada;
- negativo: Dirección de A no ve el consentimiento del niño de B, ni por el export ni por
  ninguna pantalla;
- y dime quién debe ver el consentimiento a nivel de cuenta, el que no cuelga de ningún
  niño: mi criterio es la propia persona y el superusuario, nadie más. Si tu medición dice
  que alguna pantalla legítima lo necesita, dímelo antes de cerrarlo.»

El criterio sobre el consentimiento de cuenta queda pendiente de la medición de quién lo lee: no se cierra sin
contestarlo antes.

**Sustituida el 2026-12-01** en lo del consentimiento de cuenta por
`2026-12-01-el-consentimiento-de-cuenta-lo-sigue-viendo-direccion.md`: Dirección lo sigue viendo. Los controles
positivo y negativo de los consentimientos de niño siguen en pie.

## Hecho

PR #564, `20270217120000`, con el criterio del de cuenta de la decisión del 2026-12-01 que la sustituye: el del niño de otro
centro no lo ve la Dirección de este, ni por el export ni por ninguna pantalla.

- Tests (`src/test/rls/export-por-centro.rls.test.ts`): «la Dirección de A ve el del niño de A y el de cuenta; el del niño de B, no», «las pantallas (por niño): el
  de A, sí; el de B, no», y la rama del superusuario: «el del niño de un centro donde ya no tiene rol (Q, en C): la
  persona y el superusuario; la Dirección de A y de B, no».
- Cada defensa, con su control negativo por mutación en la CI (una rama por mutación, predicciones escritas antes): el resultado, en el PR #564.
