# 2026-12-30 · Jose instala un APK, no Expo Go

- **Fecha:** 2026-12-30
- **Quién decide:** el responsable.
- **Sustituida en el cómo por:** `2026-12-30-el-apk-se-saca-en-local-como-en-vertex.md`: el APK no se hace con EAS,
  se compila en local con `build-apk.sh`. El perfil `apk` sale de `eas.json`; el de producción para las tiendas se queda.
- **Sustituye a:** `2026-12-30-jose-abre-la-app-ya-contra-produccion.md` en el cómo (Expo Go). Lo de abrirla ya
  contra producción sigue.

Literal:

> «Jose no quiere Expo Go: quiere un APK que se instale en el móvil, como hace en sus otras apps. Móntalo.
>
> · Añade a apps/mobile un eas.json con un perfil que genere APK instalable (Android, buildType apk, distribución
> interna), más el perfil de producción para las tiendas.
> · Dame el comando exacto que tiene que lanzar Jose desde apps/mobile para sacar el APK, y qué le va a pedir la
> primera vez. Ya tiene cuenta de Expo iniciada en esa máquina.
> · La URL de NIDO no puede venir de un .env.local que el build en la nube no ve: déjala donde el build la lea,
> apuntando a producción.
> · Dime también cómo se saca la versión de iPhone cuando llegue el momento, pero eso no corre prisa.
>
> Y una cosa que hay que medir antes: la versión de Expo que elegiste, la 58. Comprueba que EAS la construye sin
> problemas y que no depende de nada que solo exista en Expo Go.
>
> Esto va antes de seguir con el tramo 1: sin poder abrir la app en el móvil, Jose no puede ver nada de lo que
> hagamos.»

## Lo que obliga

- `apps/mobile/eas.json` con un perfil de APK instalable (Android, `buildType: apk`, distribución interna) y el
  perfil de producción para las tiendas.
- La URL de NIDO (producción) en un sitio que lea el build en la nube, no en `.env.local`.
- Medir antes que EAS construye la SDK 58 y que la app no depende de nada que solo exista en Expo Go.
- El comando exacto para Jose, desde `apps/mobile`, y lo que le pide la primera vez; cómo sacar la de iPhone.
- Va antes del tramo 1.
