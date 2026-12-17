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

- PENDIENTE.
