# 2026-12-18 · Asistencia y Fotos, con la misma puerta; la familia en la pantalla del aula, pendiente de Jose

Decisión del usuario, 18-12-2026, en respuesta a la medición de quien no tiene rol en el centro del aula (M, tutora
legal en ese centro, llegaba a la pantalla con su hijo). Literal:

> «1 · Asistencia y Fotos llevan la misma puerta, en este PR. El argumento de que ya estaban en main no
> vale aquí: este PR las convierte en dos de las seis tarjetas de la pantalla que entregamos, y
> una pantalla con cuatro puertas de seis no está cerrada. Es la función que ya tienes escrita.
> Y bien hecho lo de Familias: tenías razón, sin la puerta hacía falta un valor por defecto, que es
> justo lo que estamos quitando.
>
> 2 · Lo de tutor_legal no te lo confirmo todavía, porque antes hay que medir una cosa que tu informe
> no dice: ¿se llega hoy a /teacher/aula/[id] desde algún sitio siendo familia?
> · Busca en toda la app los enlaces, redirecciones y botones que lleven a esa ruta y a sus
> subpáginas, y dime desde qué pantallas y con qué rol se alcanzan. Recuento exacto.
> · El modo tutor_legal de la agenda: ¿desde qué rutas se usa hoy? Si solo se alcanzaba por esta,
> al cerrarla la familia pierde algo o te queda código muerto. Si se usa desde /family, cerrar
> esta no rompe nada.
> · Y dime qué ve hoy M de su hijo por el camino de /family, para saber si lo que pierde aquí lo
> tiene allí igual.
> Con esos números se lo paso a Jose, que es decisión suya. Hasta entonces deja la puerta puesta
> como la tienes, pero no la des por decidida en la spec: márcala como pendiente de él.
>
> Y el botón Recordatorio: su condición ahora es siempre verdadera. Déjala para el PR del censo, de
> acuerdo, pero márcalo en el propio código, no solo en CENSO.md. Una condición que no puede ser falsa
> engaña al que la lee dentro de tres meses.
>
> Avísame cuando la CI esté en verde, con Asistencia y Fotos dentro, y volvemos a sacar el md5 de la
> migración: si has tocado el fichero, cambia.»

## Qué se hace

- Asistencia y Fotos (`teacher/aula/[id]/asistencia` y `…/fotos`) piden su rol a `rolDelPersonalDelAula`, como las
  otras cuatro: sin rol de personal en el centro del aula, no se sirven. El guard de las puertas pasa a las seis.
- La puerta deja fuera también a `tutor_legal` y `autorizado` del centro del aula: **PENDIENTE DE JOSE**. Se queda
  puesta mientras tanto; no está decidida. Antes, la medida: los caminos a la ruta, el modo `tutor_legal` de la agenda
  y lo que la familia ve por `/family`.
- La condición del botón Recordatorio, que ya no puede ser falsa, lleva su marca en el código; se quita en el PR del
  censo.
