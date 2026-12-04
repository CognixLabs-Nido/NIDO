# 2026-12-03 · El idioma del niño se elige al iniciar el alta, con castellano propuesto a la vista

Literal (Jose):

«cuando inicias el alta seleccionas el idioma. Pero el castellano es el principal»

Literal (usuario): «O sea: el alta lo pregunta, a la vista y cambiable, con castellano
propuesto. Lo que se quita es que la columna lo rellene sola cuando el alta no lo manda. Ese
caso NO es la forma (d), porque la persona lo ve y lo confirma; déjalo escrito así en la
decisión para que no parezca que contradice su regla del 25-11.»

Por qué no contradice la regla del 25-11: la forma (d) es un valor que nadie ve y que se
guarda como si alguien lo hubiera elegido. Aquí el castellano se PROPONE en pantalla, la
persona lo ve y lo confirma o lo cambia al iniciar el alta; lo que se guarda es lo que ella
confirmó. Lo que sí era forma (d), y se quita, es el DEFAULT de la columna
`ninos.idioma_principal` ('es'), que rellenaba el valor cuando el alta no lo mandaba.

## Medición (2026-12-03)

- `crear_o_anadir_a_familia` no manda `idioma_principal`: lo pone el DEFAULT 'es'. El paso del menor
  (`PasoMenor.tsx`) lo enseña precargado con lo de la columna, como si se hubiera elegido; el alta por
  invitación lo precarga con el idioma de la pantalla, no con el castellano.
- Diseño: la columna admite NULL («sin contestar») y pierde el DEFAULT; el paso del menor propone el
  castellano cuando está sin contestar, a la vista y cambiable, y guarda lo que la persona confirma.

## Hecho

En `20270226120000_fix_lo_que_queda_censo_c` (PR #572): `ninos.idioma_principal` sin DEFAULT y con NULL («sin contestar»), y `crear_o_anadir_a_familia` ya no lo pone. El paso del menor del alta (`PasoMenor`) lo pregunta con el castellano propuesto y a la vista (`idiomaValido`); la invitación lo manda sin contestar. En `forma-d-en-la-columna.rls.test.ts`, entre los 14 quitados.
