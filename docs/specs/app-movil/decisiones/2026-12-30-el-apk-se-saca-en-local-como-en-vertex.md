# 2026-12-30 · El APK se saca en local, con un script, como en VERTEX

- **Fecha:** 2026-12-30
- **Quién decide:** el responsable.
- **Sustituye a:** `2026-12-30-jose-instala-un-apk-no-expo-go.md` en el cómo (EAS en la nube). Lo del APK, y no
  Expo Go, sigue.

Literal:

> «Para. El APK no se hace con EAS. Jose lleva meses sacándolo en local en su proyecto VERTEX, con un script
> propio, y quiere lo mismo en NIDO. Su flujo allí es:
>
> cd ~/"Claude Code"/APP VERTEX/vertex-performance/app
> npx expo prebuild --platform android --clean && ./build-apk.sh
>
> Jose te autoriza, solo para esto y solo de lectura, a abrir la carpeta de VERTEX y copiar cómo lo tiene
> montado. Mira al menos: app/build-apk.sh, su eas.json, su app.json y cómo carga las variables de entorno el
> script.
>
> Replícalo en apps/mobile de NIDO, adaptado a lo nuestro:
> · el script equivalente, con la URL de producción;
> · lo que haga falta para que `expo prebuild` funcione aquí, incluido expo-system-ui, que en VERTEX da el aviso
> «Install expo-system-ui in your project»;
> · y dime si prebuild va a dejar una carpeta android/ en el repo y qué hacemos con ella: en VERTEX esa deuda
> les dio problemas con el icono y el splash. Dime cómo lo evitas o por qué conviene asumirla.
>
> Cuando esté, dame a Jose los dos comandos exactos, con la ruta de NIDO al principio.
>
> Vuelve al aislamiento en cuanto termines esto: VERTEX no se toca para nada más.»

## Lo que obliga

- El APK se construye en local con `npx expo prebuild --platform android --clean && ./build-apk.sh`, desde
  `apps/mobile`; no con EAS.
- Un `build-apk.sh` en `apps/mobile`, copiado del de VERTEX y adaptado, con la URL de producción.
- Lo que haga falta para que `expo prebuild` funcione aquí, con `expo-system-ui`.
- Decir si queda `android/` en el repo y qué se hace con ella (en VERTEX dio problemas con el icono y el splash).
- VERTEX se lee solo para esto y solo de lectura; después, aislamiento.
