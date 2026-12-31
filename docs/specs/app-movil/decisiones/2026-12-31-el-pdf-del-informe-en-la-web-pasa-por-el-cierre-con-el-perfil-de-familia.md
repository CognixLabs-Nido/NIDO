# 2026-12-31 · El PDF del informe en la web pasa por el cierre de la familia cuando el perfil activo es el de familia

- **Fecha:** 2026-12-31
- **Quién decide:** el responsable, en el PR #607, tras saber que la ruta del PDF de la web solo miraba la RLS.
- **Completa a:** `2026-12-28-el-perfil-activo-elige-y-no-autoriza.md` y `2026-12-30-el-perfil-activo-manda-tambien-por-la-api.md`.

Literal:

> «Opción 2: ciérrala de verdad en este PR. Me adelanté al llamarlo «cerrado» cuando no lo estaba, y tú hiciste
> bien en pararlo.
>
> La razón para cerrarlo, y que vaya escrita: acabamos de decidir que el perfil activo manda y que las pantallas
> de familia no enseñan lo del aula. Si la URL del PDF se salta eso, el perfil activo es verdad en unos sitios y
> no en otros, que es justo lo que llevamos un mes quitando. Y no contradice la decisión del 28-12: el perfil
> sigue sin autorizar nada, solo restringe; como profesora baja ese PDF igual que hoy.
>
> Con su test RLS tal como lo planteas —hijo 200, alumno 404 con perfil de familia; alumno 200 con perfil de
> profesora— y su mutación.
>
> Y cuando esté cerrado, entonces sí: la frase «agujero de la web que has cerrado de paso» pasa a ser cierta y la
> escribes.»

## Lo que obliga

- `/[locale]/informes/[id]/pdf`: con el perfil activo de familia, el informe pasa antes por `informeDeFamilia` (el
  cierre de `/family/informes/[id]` y de la app); si no lo abre, 404. Con el de profesora o Dirección, como hoy: la
  RLS decide.
- Test RLS: la profesora-madre con el perfil de familia, el PDF de su hijo 200 y el de su alumno 404; con el de
  profesora, el de su alumno 200. Y una mutación que quite el cierre de la ruta, con su predicción escrita antes.
- La descripción del PR dice, con esas palabras, que es un agujero de la web cerrado de paso, y la razón de arriba.

## Lo que NO cubre

- El perfil no autoriza nada: no se abre ningún PDF que la RLS no deje leer.
- Otras rutas de descarga de la web neutras de rol: no se han medido aquí.
