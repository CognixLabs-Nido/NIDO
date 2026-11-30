# 2026-11-30 · La cuenta a medias: borrar se niega si la cuenta entró alguna vez o tuvo un rol vivo

> **Corregida el mismo 2026-11-30** por `2026-11-30-la-cuenta-a-medias-el-cinturon-se-afina.md`: la señal no es
> «tuvo un rol», es haber entrado o tener un rol que no venga de esta invitación. Esta queda como historia.

Decisión del 2026-11-30, tras la mutación M2 (quitar la condición de fecha de la regla hizo pasar por
«a medias» a una cuenta real que perdió su rol). Literal:

«2 · Lo de M2 me ha dejado peor cuerpo que la propia mutación. Que el botón de BORRAR pueda
llegar a borrar la cuenta de una persona real, aunque hoy lo impida una condición de fecha,
es demasiado filo para una sola defensa. Pon un cinturón independiente, en el servidor:
borrar se niega si esa cuenta ha entrado alguna vez o si tuvo un rol vivo en algún momento,
diga lo que diga la regla de "a medias". Control negativo con una cuenta real que perdió su
rol: el botón se niega. Eso va DENTRO del #560, no en otro PR.»

«Cuando el 2 esté dentro y la CI en verde, le doy paso a Jose con la migración. No hay prisa:
hoy no hay ninguna cuenta en ese estado.»

## Hecho

Corregida el mismo día (ver arriba): lo hecho está en `2026-11-30-la-cuenta-a-medias-el-cinturon-se-afina.md`. La
cuenta real que perdió su rol, que es el control negativo que pedía esta decisión, es «R17: la cuenta real que perdió
su rol en otro centro (entró y tuvo rol) no se borra», en `src/test/rls/cuenta-a-medias.rls.test.ts`.
