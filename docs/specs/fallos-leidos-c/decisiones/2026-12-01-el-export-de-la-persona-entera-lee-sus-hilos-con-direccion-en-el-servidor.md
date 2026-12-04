# 2026-12-01 · El export de la persona entera lee sus hilos con Dirección en el servidor; el de Dirección no cambia

En los controles por mutación del PR #564, la mutación que quita el filtro de centro de la lectura de las
conversaciones (m12) salió verde: los datos de prueba no tenían ningún hilo Dirección↔familia, que es lo único
que ese filtro decide. Al leer qué pasaría con uno: un hilo `admin_familia` solo lo ven quien lo abrió
(`admin_id`) y la familia (`tutor_id`), así que el export de la persona entera por el superusuario no lo traería
y el suyo (`/export/me`) sí. Literal:

«1 · No toques el export de Dirección. Cierra el artículo 15 por donde corresponde: /me y el
export del superusuario leen los hilos con el service client después de que la RPC autorice
y dentro de \_alcance, como las ausencias y los mandatos. El export de Dirección se queda
exactamente como hoy. Con eso:

- el superusuario y ella vuelven a ver lo mismo, que es mi decisión y no la reviso;
- y no cambiamos quién ve mensajes en ningún sitio, que es una decisión de producto que no
  corresponde meter de rondón en este PR.

Lo de si la correspondencia Dirección↔familia pertenece al centro o a la persona que la
escribió —hoy se pierde al cambiar de directora— se lo pregunto a Jose cuando toque ese
trabajo. Apúntalo fuera del repo, como has hecho con la etiqueta de la familia.

2 · Y añade el hilo Dirección↔familia a los datos de prueba, para que m12 deje de
sobrevivir: una defensa sin test es una defensa que no existe. Vuelve a correr m12 con el
hilo dentro y que se ponga rojo donde predigas.

Cuando las dos estén, listo.sh y se lo paso a Jose.»

## Qué se hace

- `recolectar.ts`: sin centro (la persona misma o el superusuario: a la Dirección sin centro la base le da 22023),
  sus hilos Dirección↔familia (`admin_familia`, `tutor_id` = la persona, en los centros del alcance) y sus
  mensajes se leen con el servicio, tras autorizar `export_datos_sujeto`. Con centro (Dirección), la lectura de
  siempre, con la sesión. Las policies de `conversaciones` y `mensajes` no cambian: ninguna pantalla ve nada nuevo.
- Los datos de prueba llevan un hilo Dirección↔familia con P en cada centro, abierto por la admin con su sesión.

## Hecho

PR #564. Sin centro, los hilos `admin_familia` de la persona y sus mensajes se leen con el servicio
(`recolectar.ts`); con centro, como antes. Sin migración: las policies no cambian. La pregunta de quién es la
correspondencia con Dirección queda fuera del repo, para Jose.

- Tests (`src/test/rls/export-por-centro.rls.test.ts`): «el superusuario exporta a la persona entera: lo mismo que
  ella recibe» (los dos hilos con Dirección a los dos, y con su sesión el superusuario sigue sin verlos), «control
  positivo: la admin de un solo centro recibe lo mismo que hoy» (el hilo que abrió otra admin no le llega a W, ni en
  pantalla ni en el export) y «la admin de A y de B, desde A / desde B» (el hilo del otro centro no sale).
- Cada defensa con su control negativo por mutación en la CI (una rama por mutación, predicciones escritas antes): el
  resultado, en el PR #564. El filtro de centro de la lectura del servidor no tiene mutación: sin centro, el alcance
  incluye por construcción el centro de todo hilo de la persona.
