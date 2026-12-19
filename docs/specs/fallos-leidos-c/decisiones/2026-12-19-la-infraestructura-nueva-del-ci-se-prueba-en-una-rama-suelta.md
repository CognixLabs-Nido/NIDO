# 2026-12-19 · La infraestructura nueva del CI se prueba en una rama suelta antes de entrar al PR

Decisión del responsable, literal:

> «Y las cinco vueltas de CI en andamiaje: la próxima vez que montes infraestructura nueva en el CI, pruébala
> en una rama suelta hasta que arranque, y métela al PR cuando funcione. Lo del tsc entero ya lo paraste.»

## Lo que obliga

- Un job, runner o herramienta nueva del CI se hace arrancar en una rama aparte. Entra al PR cuando
  funciona, no antes.
