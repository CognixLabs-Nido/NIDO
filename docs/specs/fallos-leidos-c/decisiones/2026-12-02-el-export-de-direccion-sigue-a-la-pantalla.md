# 2026-12-02 · El export de Dirección sigue a la pantalla: si la directora nueva ve los hilos, su export los trae

Con los hilos Dirección↔familia del centro (decisión de Jose del mismo día), la policy por centro hace que el export
de Dirección (que lee con la sesión) traiga todos los hilos del centro con esa persona. Opciones: (a) el export
sigue a la pantalla; (b) filtrar en el código por quien abrió el hilo, para dejarlo como estaba. Literal:

«Por tu frase entiendo que la (a) es «el export de Dirección sigue a la pantalla» y la (b)
«el export no cambia». Si es eso, la (a): si la directora nueva ve esos hilos en pantalla
por decisión de Jose, ocultárselos en el export no protege nada, solo lo hace incoherente.
Mi decisión anterior de no tocar el export era para no abrir visibilidad; ahora la
visibilidad la abre Jose, así que el export la sigue. Si la (b) era otra cosa, dímelo antes
de escribirla.»

(La (b) era eso: filtrar por quien abrió el hilo.) Revoca, para el export de Dirección, el «exactamente como hoy»
de 2026-12-01-el-export-de-la-persona-entera-lee-sus-hilos-con-direccion-en-el-servidor.md; el control «la admin
de un solo centro recibe lo mismo que hoy» del #564 se reescribe en el PR de la correspondencia.

## Hecho

En el PR de la correspondencia: migración `20270225120000_fix_correspondencia_del_centro`, test
`correspondencia-del-centro.rls.test.ts` y la sección «La correspondencia con Dirección es del centro» de
`docs/architecture/rls-policies.md`.
