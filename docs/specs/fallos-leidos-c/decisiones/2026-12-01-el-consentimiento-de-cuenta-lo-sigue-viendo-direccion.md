# 2026-12-01 · El consentimiento de cuenta lo sigue viendo Dirección; lo que se cierra es solo el cruce

Revoca el criterio sobre el consentimiento de cuenta de
`2026-11-30-los-consentimientos-no-cruzan-y-el-de-cuenta-lo-ven-la-persona-y-el-superusuario.md` («la propia
persona y el superusuario, nadie más»). La medición del 2026-11-30 dijo que, con ese criterio, el export de
Dirección de una persona de un solo centro perdía sus consentimientos de cuenta (15 filas en producción:
privacidad, términos y un acuse médico antiguo sin niño), y eso chocaba con la decisión 1
(`2026-11-30-el-export-de-una-persona-control-positivo-menos-lo-de-otro-centro.md`: «los datos a nivel de
cuenta se quedan»). Literal:

«Corrijo mi criterio, porque choca con la decisión 1 y la decisión 1 es la que manda.

El consentimiento a nivel de cuenta —privacidad y términos— NO es de otro centro: no es de
ninguno. Y Dirección lo necesita: es la prueba de que esa persona aceptó los términos, y es
lo que legitima que el centro la trate en su app. Si una familia dice mañana «yo no acepté
nada», la directora tiene que poder demostrarlo sin pedírselo al superusuario.

Así que:

- Dirección sigue viendo los consentimientos a nivel de cuenta, sin niño. No se pierden las
  15 filas.
- Dirección sigue viendo los de los niños de su centro.
- Lo que se cierra es solo el cruce: el consentimiento de un niño de OTRO centro.

Cambia la migración 2 con eso y dame el md5 nuevo con su ensayo. Jose no ha aplicado nada
todavía, así que no cuesta nada.

Controles: positivo, el export de Dirección de un solo centro no pierde ni una fila
respecto a hoy salvo las de otro centro; negativo, el consentimiento del niño de B no sale
por ninguna vía desde A.»

## Qué se hace

- `20270217120000_fix_consentimientos_no_cruzan_de_centro` (sin aplicar) se reescribe:
  `consentimientos_admin_select` deja pasar, para la Dirección de un centro donde la persona tiene rol vivo,
  el consentimiento sin niño y el del niño de ese centro; el del niño de otro centro, solo al superusuario.
- Se barre el criterio revocado: la cabecera de la migración, la marca de la lectura en `recolectar.ts`,
  el test `export-por-centro.rls.test.ts` y `docs/architecture/rls-policies.md`.

## Hecho

PR #564. `20270217120000` reescrita antes de aplicarse (md5 `6725df89bcab15ef1bbb98a2049407a5`) y ensayada en producción: la
admin real ve las mismas 17 filas antes y después, comparadas por id. Barrido hecho (cabecera, `recolectar.ts`, el test,
`rls-policies.md`, la decisión sustituida).

- Tests (`src/test/rls/export-por-centro.rls.test.ts`): «el de cuenta lo ven la propia persona, el superusuario y la Dirección de cada centro suyo», «la Dirección de
  A ve el del niño de A y el de cuenta; el del niño de B, no», y el de cuenta en el export desde A y desde B.
- Cada defensa, con su control negativo por mutación en la CI (una rama por mutación, predicciones escritas antes): el resultado, en el PR #564.
