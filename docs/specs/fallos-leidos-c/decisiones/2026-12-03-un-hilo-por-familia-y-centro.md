# 2026-12-03 · Un hilo por familia y centro; admin_id es quién lo abrió

Respuesta a las preguntas del PR de la correspondencia (2026-12-03). Literal:

«1 · Un hilo por familia y centro. Es la consecuencia directa de lo que dijo Jose: si el hilo
es del centro, hay UN hilo del centro con esa familia, no uno por cada directora que pase.
admin_id se queda como «quién lo abrió». En producción hay 0 hilos, así que el índice se
cambia sin tocar nada.»

## Hecho

En el PR de la correspondencia: migración `20270225120000_fix_correspondencia_del_centro`, test
`correspondencia-del-centro.rls.test.ts` y la sección «La correspondencia con Dirección es del centro» de
`docs/architecture/rls-policies.md`.
