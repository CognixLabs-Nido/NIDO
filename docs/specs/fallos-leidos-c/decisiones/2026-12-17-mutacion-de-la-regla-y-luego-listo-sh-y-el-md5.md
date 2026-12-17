# 2026-12-17 · Una mutación para la regla nueva; después, listo.sh y el md5 final

Literal (decisión pasada por el usuario el 2026-12-17):

«Sí, una mutación para la regla nueva: quítala y que ponga rojos PA3 y PA4, con la predicción
escrita antes. Permiso para subirla con nombre normal: lo que describe no habilita a nadie,
porque el estado solo lo alcanza la admin saltándose la app y en producción hay 0 casos.

Hoy mismo M3 sobrevivió y nos enseñó que una defensa que parece medida puede no estarlo. PA3
invertido espera el rechazo, pero hasta que no quites la regla no sabemos que es la regla
quien lo produce.

Con eso, el verde con PA1 a PA4 nombrados, los «Hecho» de las seis decisiones y el censo de
ramas, me pasas listo.sh y el md5 final y se lo doy a Jose.»

## Lo que se hace

1. La predicción, escrita antes de lanzar.
2. La mutación: la regla quitada (su condición anulada con `IF false AND …`; la guarda posterior
   comprueba que el trigger existe, no lo que hace, así que la migración se aplica igual), en una
   rama `mut/` desde la cabeza del PR, lanzada con rls-local.yml. El permiso de subida es para esa rama.
3. El verde del PR con PA1 a PA4 nombrados en el log.
4. Los «Hecho» de las seis decisiones.
5. El censo de ramas, con la rama de la mutación ya borrada.
6. La salida de listo.sh y el md5 final, para Jose.

## Hecho

- Predicción escrita antes (profe-centro/mut/PREDICCIONES.md, R1): exactamente 2 rojos, PA3 en el aserto de la API
  y PA4 en su primer aserto; el aserto de la pantalla de PA3 verde; 0 fuera.
- mut/profe-r1 (e3b0fc38: la condición de la regla con `IF false AND …`, solo esa línea), run 49935875461: IGUAL.
  ✓ PA1, ✓ PA2, × PA3 (l.163: recibido `{ code: 'PASA', hint: undefined }`), × PA4 (l.211: la viva PASA);
  «Tests 2 failed | 1086 passed» en su shard, los otros dos enteros en verde. El rechazo lo produce la regla.
- El aserto de la pantalla siguió verde con la regla quitada: lo sostiene la comprobación de la app, que tiene su
  propio control negativo (el test unitario de asignar-aula-lectura-caida).
