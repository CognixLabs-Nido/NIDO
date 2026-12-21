# 2026-12-20 · Los textos de crash, recortados, y «Recargar» en la página

«Textos recortados, sin «no de la conexión» ni «Volver a intentarlo no lo arregla». Tu propio hueco lo decide:
hoy mismo Sentry tiene dos ChunkLoadError, que son justo el caso en que recargar SÍ arregla, y poner en pantalla
una frase que a veces es mentira es lo que llevamos una semana quitando. No afirmamos lo que no podemos afirmar.

- Página (es/en/va): «Esta página ha fallado por un error del programa.» / «This page failed because of an
  error in the program.» / «Esta pàgina ha fallat per un error del programa.»
- Una parte: «Esta parte ha fallado por un error del programa. El resto de la pantalla sí funciona.» / «This
  part failed because of an error in the program. The rest of the screen still works.» / «Esta part ha fallat
  per un error del programa. La resta de la pantalla sí que funciona.»

Y el botón cambia con el texto: en la PÁGINA se queda un botón de recargar —«Recargar» / «Reload» /
«Recarregar»—, porque si ya no decimos que reintentar no sirve, quitarle a la profesora la única acción que a
veces funciona no tiene sentido. En «una parte» no hay botón: la frase ya le dice que siga con lo demás.»

Lo que obliga:

- Los textos van literales en `messages/{es,en,va}.json`; el de lectura no cambia.
- «Recargar» recarga la página entera desde el servidor (`window.location.reload()`), no vuelve a pintar lo
  que ya tiene el navegador: es lo que arregla un ChunkLoadError.
- En «una parte» el cartel de crash no lleva botón.
