# Las 59 en su propio PR, y el rojo de más va con ellas (2026-12-19)

Decisión del responsable, literal:

> «Las 59 en su propio PR, no en el #585. Son un trabajo grande, el #585 ya está LISTO y no tiene sentido
> meterle otra vuelta de CI encima.»

> «Y el rojo de más que encontraste: un test que depende de la fila que crea el test anterior y que no
> comprueba que su modificación tocara ninguna fila. Déjalo como está, pero apúntalo al PR de las 59: es
> instrumento, igual que las tres premisas, y va con ellas.»

## Lo que obliga

- El censo de las 59 decisiones de acceso que se toman en la página va en un PR propio, contra main, después
  del #585. El #585 no recibe más commits.
- Ese PR lleva, como instrumento, `src/test/rls/pedagogicos-en-blanco.rls.test.ts` «el ✓ sale con los tres
  contestados»: su UPDATE va sobre la fila que crea el test anterior y no afirma que tocara alguna (regla 13).
  Lo midió la mutación MP del 2026-12-19 (run 50414109494): sin esa fila, el UPDATE actualiza 0 filas sin error
  y el test cae en `:209` (`false`), lejos de su causa. En el #585 se deja como está.
- Este fichero se escribe hoy fuera del repo (`~/nido-logs/21/decisiones/`) para no tocar el #585, y entra en
  `docs/specs/fallos-leidos-c/decisiones/` en el primer commit del PR de las 59.
