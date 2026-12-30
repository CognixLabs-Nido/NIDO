# 2026-12-30 · La app llega a los despliegues de prueba con el bypass de automatización

- **Fecha:** 2026-12-30
- **Quién decide:** el responsable.
- **Afinada por:** `2026-12-30-los-previews-van-contra-produccion-y-se-mira-con-la-i.md`: medido que van
  contra producción; Jose ya no arranca Expo, mira la app con un APK.
- **Sigue a:** `2026-12-30-ensenar-la-app-a-jose-en-cuanto-se-pueda-mirar.md`. Los despliegues de prueba de
  Vercel tienen la protección SSO y la API contesta con un 302 al login de Vercel.

Literal:

> «La (a), el bypass de automatización, con la clave solo en el .env local y nunca en el repo ni en un
> mensaje. La (b) no, justo por lo que tú mismo señalas: no sabemos contra qué base van los previews, y
> quitarles la protección sin saberlo puede dejar abierta una puerta a datos reales. La (c) tampoco: son
> más PR de los que Jose quiere.
> Antes de que Jose active nada, mídeme contra qué base de Supabase van los despliegues de prueba. Si van
> contra producción, eso cambia las cosas: cualquier prueba desde la app escribiría en producción, y
> entonces hay que hablarlo antes de seguir.»

## Lo que obliga

- La protección de los despliegues de prueba no se quita.
- La clave del bypass vive solo en el `.env` local de quien arranca Expo: nunca en el repo ni en un mensaje.
- No se mergea cada tramo por separado.
- Antes de que Jose active el bypass: medir contra qué base de Supabase van los despliegues de prueba.
  Si es la de producción, se para y se habla antes de seguir.
