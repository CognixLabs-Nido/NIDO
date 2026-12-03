# 2026-12-02 · La persona dada de baja de la Dirección sale de sus hilos con las familias

Medido (m21): tras baja_de_direccion, la directora sin rol sigue leyendo el hilo, escribe y lo reabre sola (la
policy de UPDATE solo mira admin_id). Jose, literal:

«Correspondencia, en su PR, con las dos patas juntas:

- La persona dada de baja sale: ni lee, ni escribe, ni reabre. Eso no depende de la decisión
  de Jose y es un acceso a datos de familias.»

## Hecho

En el PR de la correspondencia: migración `20270225120000_fix_correspondencia_del_centro`, test
`correspondencia-del-centro.rls.test.ts` y la sección «La correspondencia con Dirección es del centro» de
`docs/architecture/rls-policies.md`.
