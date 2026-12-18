# 2026-12-17 · leerUsuario con tres salidas, el «Cargando...» de /reset-password primero y el proxy no manda al login

Decisión del usuario, literal:

> El diseño por bueno: leerUsuario con las tres salidas, los 168 por ella, la regla ampliada a
> auth.getUser, los 6 que se paran antes de escribir y el «Cargando...» fuera. Todo en este PR, con
> un commit por grupo para que se pueda leer.
>
> Antes, lo primero de todo: el «Cargando...» de /reset-password se ve HOY, sin que Auth caiga,
> cuando el enlace ha caducado de verdad. Eso no es un defecto latente, es una pantalla colgada en
> producción esta noche, y es justo la que usa alguien que no puede entrar. Ciérralo el primero y
> mídelo en la app, no leído.
>
> El proxy: muestra «no se ha podido leer» con reintentar, NO manda al login. Mi razón, para que
> quede escrita: mandar al login es destructivo y además es mentira —la sesión está viva y la
> persona pierde lo que estaba haciendo—. Y tu argumento de que con Auth caído el login tampoco
> funciona juega a favor: allí no se gana nada. El caso que importa es el intermitente y el 429,
> donde la profesora está pasando lista en la tablet y un reintento la devuelve a su sitio. Mídelo:
> con un 503 de Auth y sesión viva, la persona se queda donde está y el reintento funciona; control
> negativo, si el proxy vuelve a redirigir, rojo.
>
> Los 8 de la forma (3): primero mide una distinción que tu informe no hace. En cada uno de los 8,
> ¿la pantalla actualiza su estado local dando por hecho el éxito?
> · Si lo hace, el aviso desaparece o el contador baja y la persona cree que se guardó cuando no se
> guardó. Eso es la forma (3) entera y se cierra: el estado no se mueve si la escritura falló.
> · Si no lo hace —el aviso sigue ahí— es solo que no pasó nada. Quita el void y registra el fallo,
> y con eso basta.
> Dame el reparto de los 8 entre esos dos grupos y ciérralos según caiga cada uno. No texto nuevo.
>
> Dos cosas del informe que quiero cerradas con nombre propio, no diluidas entre los 162:
> · batch-upsert-asistencias BORRA el autor anterior y deja NULL. Eso no es una fila sin autor, es
> perder un dato que ya estaba. Mídelo (hoy lo tienes leído, no medido) y, si es cierto, es lo
> primero de los 6.
> · crear-ausencia deja una ausencia que su propia autora NO puede cancelar, porque la política de
> UPDATE exige reportada_por = auth.uid(). Queda una fila inservible en la agenda del aula.
> Mídelo también.
>
> Y «invitación caducada» cuando la invitación está aceptada: eso manda a alguien a pedir otra
> invitación que no necesita. Que el texto diga lo que pasa.

## Hecho

Resultados en `~/nido-logs/20/leer-usuario/RESULTADOS.md` (predicciones escritas antes, en `PREDICCIONES.md`).

- **/reset-password, el primero.** Medido en producción (`app.nido03.es`, solo GET, chromium sin sesión): con el
  enlace caducado (`otp_expired`, en query y en hash) y a secas, «Nueva contraseña Cargando...» a los 15 s, sin
  formulario ni error (control: `/es/login` pinta sus 2 campos). Medido en la app (next dev, Auth interceptado en el
  navegador): antes, los cuatro casos en «Cargando...»; después, «Este enlace ya no sirve» con «Pedir un enlace
  nuevo», o «No se ha podido comprobar el enlace» si Auth no contesta; el camino bueno sigue pintando el
  formulario. Reintentar no sirve tras un canje fallido por red (auth-js borra el verificador): medido, al recargar
  sale «ya no sirve». Commit `a689e536`.
- **El proxy.** Medido en la app (next dev contra un Supabase falso en 127.0.0.1, sesión en cookie, `/es/teacher`
  con rol profe): antes, Auth 503 → `/es/login?returnTo=%2Fes%2Fteacher`; después, la misma dirección con «No se ha
  podido leer» y «Reintentar», la cookie intacta, y con Auth de vuelta «Reintentar» la devuelve a su inicio. Test con
  el proxy y el cliente reales: 503, red, 500 y 429 se quedan; sin sesión de verdad, al login. Control negativo con el
  proxy de main: 5 rojos. Commit `a4db8fa1`.
- **Los dos con nombre propio**, medidos en la BD efímera del CI (`autor-vacio.rls.test.ts`, visto ✓ en el log):
  `batch-upsert-asistencias` con el autor a NULL BORRA el autor que ya estaba; `crear-ausencia` deja una ausencia que
  la profe que la puso no puede cancelar (0 filas; con autor, sí). Los 6 se paran antes de escribir (`b0912d93`).
  Hallado al medir y cerrado porque la medida lo obliga: el pase de lista y el diálogo de ausencias pintaban la CLAVE
  del error, también hoy («asistencia.errors.fuera_de_ventana»).
- **Los 8 de la forma (3).** Reparto: 8 en «no pasó nada», 0 en «da el guardado por hecho» (los 5 «marcar visto»
  medidos con test; anuncio, conversación y agenda leídos). Cerrados quitando el `void` y registrando el fallo, sin
  texto nuevo (`6cefb5b4`).
- **La invitación aceptada** dice «Esta invitación ya se aceptó… no hace falta otra invitación» (`f7f168f6`).
- **Los 168 por leerUsuario y la regla ampliada** (`9fb0fe54`): censo de la regla antes de migrar, 161 en 136 ficheros
  (cuadra con 168 + 2 − 8 − 1); después, 0. 88 acciones con la frontera de la casa; escáner de cadena: 0 que escapan.
- CI sobre 9ee064e6: 9/9 en verde, «Typecheck, Lint, Test» incluido. `scripts/listo.sh 581`: LISTO (RLS
  791 + 1100 + 1091; unit 483 ficheros, 10646 tests). Censo de ramas `mut/`, `sonda/`, `ensayo/`: 0.
  Mergeado el 17-12-2026 a las 23:55 UTC como ee9863f2.
