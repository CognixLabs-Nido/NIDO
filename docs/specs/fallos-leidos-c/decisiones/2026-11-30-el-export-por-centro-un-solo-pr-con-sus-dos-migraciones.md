# 2026-11-30 · El export por centro: un solo PR con sus dos migraciones, que no sube hasta que estén aplicadas

Literal:

«3 · Un solo PR con las dos migraciones y la app, y no sube hasta que Jose aplique las dos.
Es lo que hemos hecho tres veces hoy y funciona. Dame cada migración con su ensayo y su
md5.»

Las dos migraciones: `export_datos_sujeto` acotada a un centro, y la policy `consentimientos_admin_select`.

## Hecho

PR #564, con las dos migraciones y la app. Cada migración, con su ensayo en producción (LF, CRLF y aplicada dos veces) y su
md5 del fichero commiteado: `20270216120000` `b8607f4a9c0ff74ba87acec7cdb30827`, `20270217120000`
`6725df89bcab15ef1bbb98a2049407a5`. Jose las aplicó el 2026-12-01, en ese orden, antes de subir la rama; verificadas en
producción en solo lectura (control de escritura: 25006).
