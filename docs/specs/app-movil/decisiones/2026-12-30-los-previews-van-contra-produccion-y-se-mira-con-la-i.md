# 2026-12-30 · Los despliegues de prueba van contra producción, y se mira con la (i)

- **Fecha:** 2026-12-30
- **Quién decide:** el responsable.
- **Sigue a:** `2026-12-30-los-previews-se-abren-con-el-bypass-de-automatizacion.md`, que pedía medir contra
  qué base van los despliegues de prueba antes de activar nada.
- **Medido:** Jose lo confirmó en Vercel: `NEXT_PUBLIC_SUPABASE_URL` está en «Production and Preview» con un solo
  valor. NIDO tiene un único proyecto de Supabase, sin ramas.

Literal:

> «1 · Los despliegues de prueba: confirmado por Jose en Vercel, NEXT_PUBLIC_SUPABASE_URL está en «Production and
> Preview» con un solo valor. Van contra la base de producción.
> Vamos con la (i), pero el APK local cambia el cuadro: apunta a producción y Jose ve ahí lo que esté
> mergeado, sin preview. Para mirar un tramo sin mergear basta con construir un APK apuntando al preview, y
> como los datos son los mismos en los dos casos, lo único que cambia es qué código corre.
> Lo que sí quiero escrito como pendiente, no como decisión cerrada: antes de que haya familias reales
> usando NIDO hace falta una base aparte para pruebas. Hoy producción es un entorno de pruebas de Jose con
> cuatro niños suyos; el día que no lo sea, esto deja de valer.»

## Lo que obliga

- Un tramo sin mergear se mira contra el despliegue de prueba, sabiendo que los datos son los de producción.
  Lo mergeado se mira con el APK de `build-apk.sh`, contra producción.
- Lo único que cambia entre los dos es qué código corre: los datos son los mismos.

## Pendiente, no cerrado

- Antes de que haya familias reales usando NIDO hace falta una base aparte para pruebas. Hoy producción es un
  entorno de pruebas de Jose con cuatro niños suyos; el día que no lo sea, esto deja de valer.
