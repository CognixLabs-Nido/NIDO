---
feature: app-movil-familia
wave: 1
status: draft
priority: high
last_updated: 2026-12-31
related_adrs: []
related_specs:
  [
    app-movil,
    autorizaciones-firma,
    fotos-publicaciones,
    alta-tutor-driven,
    messaging,
    agenda-citas,
    reminders,
  ]
---

# Spec — La app móvil, PR 2: Familia entera

## Resumen ejecutivo

La familia hace desde la app todo lo que hoy hace en la web: Inicio, mensajes, fotos, autorizaciones (con la firma
con el dedo), calendario, informes, recibos, la ficha de su hijo, documentos del centro, citas, recordatorios y
perfil, y el asistente del alta con sus subidas y sus PDF. Cada pantalla lee y escribe por `/api/app/v1`, con las
mismas consultas, acciones y cierres que la web.

## Contexto

Las decisiones que obligan están en `docs/specs/app-movil/decisiones/`:

- `2026-12-27-el-plan-de-cinco-pr.md` (punto 2) y `2026-12-30-el-pr-2-arranca-familia-entera.md`.
- `2026-12-27-la-app-va-contra-una-api-nueva-dentro-de-la-web.md`: la API vive en la web y reutiliza su código.
- `2026-12-27-invitacion-contrasena-y-terminos-en-el-navegador.md`: esos tres siguen en el navegador.
- `2026-12-28-el-boton-de-perfil-siempre-y-lo-que-cae-de-cada-menu.md`: el quinto sitio es «Perfil». Lo dejó
  pendiente el #602 («el menú inferior con el botón de perfil va en el PR 2»), y main todavía lleva Calendario en
  `apps/mobile/src/navegacion/menus.ts`.
- `2026-12-30-el-perfil-activo-manda-tambien-por-la-api.md`.
- `2026-12-30-ninguna-foto-sin-permiso-llega-a-una-pantalla-de-familia.md`.
- `2026-12-30-ensenar-la-app-a-jose-en-cuanto-se-pueda-mirar.md`.
- `2026-12-31-el-menu-inferior-lleva-iconos.md`: el icono arriba y la palabra debajo, en los tres menús.
- `2026-12-31-el-boton-de-perfil-ensenara-la-foto-cuando-haya-avatar.md`: en el tramo 3 (C4), el botón de Perfil
  enseña la foto de la persona; el icono queda de respaldo.

## User stories

- US-01: Como familia, quiero ver en el móvil lo de hoy de mi hijo (agenda, menú, avisos) sin abrir la web.
- US-02: Como familia, quiero firmar con el dedo una autorización, una recogida o la ficha del alta.
- US-03: Como familia, quiero hacer el alta desde el móvil, con la foto del DNI y del libro de familia.
- US-04: Como familia, quiero abrir en el móvil el PDF de un informe, de la ficha firmada o del mandato.
- US-05: Como profesora que es madre en su centro, quiero entrar en la app como familia y ver solo lo de mis hijos.

## Alcance

**Dentro.** Las 11 pantallas de familia de la web, el alta y lo común:

| #   | Pantalla de la app    | Página de la web que copia                   | Escribe                                                         |
| --- | --------------------- | -------------------------------------------- | --------------------------------------------------------------- |
| 1   | Inicio                | `/family`                                    | —                                                               |
| 2   | Ficha del niño        | `/family/nino/[id]`                          | ficha médica, foto, permiso de imagen, ausencias                |
| 3   | Fotos                 | `/family/fotos`                              | marcar vistas                                                   |
| 4   | Autorizaciones        | `/family/autorizaciones`                     | crear medicación y recogida                                     |
| 5   | Una autorización      | `/family/autorizaciones/[id]`                | firmar con el dedo, rechazar, revocar                           |
| 6   | Calendario            | `/family/calendario`                         | —                                                               |
| 7   | Informes              | `/family/informes`                           | —                                                               |
| 8   | Un informe            | `/family/informes/[id]`                      | marcar visto; su PDF                                            |
| 9   | Recibos               | `/family/recibos`                            | marcar vistos; la domiciliación (IBAN enmascarado, como la web) |
| 10  | Un recibo             | `/family/recibos/[id]`                       | —                                                               |
| 11  | Documentos del centro | lo que enseñan `/family` y la ficha del niño | firmar; su PDF                                                  |
| A   | El alta               | `/alta/[ninoId]`                             | tutor, documentos (subidas), firma de la ficha, SEPA, imagen    |
| C1  | Mensajes              | `/messages`, conversación, anuncio           | enviar, marcar leído, marcar erróneo                            |
| C2  | Citas                 | `/citas`                                     | responder a una invitación                                      |
| C3  | Recordatorios         | `/reminders`                                 | completar                                                       |
| C4  | Perfil                | `/profile` e invitaciones                    | avatar; descargar mis datos; pedir el borrado                   |

Más:

- El menú inferior de la decisión del 2026-12-28: `Inicio · Mensajes · Fotos · Autorizaciones · Perfil`, con
  Calendario en las tres rayas. Va en las tres áreas, porque `menus.ts` es uno solo.
- Si hay un alta pendiente, la app lleva al asistente, como hace `gate-familia` en la web.

**Fuera:**

- Lo de push (`PushBanner`, `PushSettings`): va en el PR 5.
- Las pantallas de profesora y de Dirección: van en los PR 3 y 4.
- La invitación, la contraseña y los términos: siguen en el navegador.
- `Dejar Dirección`, del perfil de la web: es de Dirección.

## Comportamientos detallados

### 1. Una ruta de la API por pantalla, sobre el mismo código

- Cada pantalla tiene su `GET /api/app/v1/familia/<pantalla>`. Devuelve el mismo dato que la página. Llama a las
  mismas consultas dentro de `rutaDeLaApp`, que ya abre la sesión con el token, el centro y el perfil de las
  cabeceras.
- Cada escritura es un `POST` que llama a la misma acción (`'use server'`) que usa la web, con su misma validación
  zod. La app no puede llamar a una acción de servidor de Next, así que la ruta la envuelve. Lo que contesta es su
  `ActionResult`. Si la acción redirige o revalida, la ruta lo traduce a una respuesta y no lanza.
- Una lectura que falla da 503 `common.lectura_fallida` (ya lo hace `rutaDeLaApp`), y la app lo enseña como «no se
  pudo leer», nunca como «no hay».

### 2. Los cierres de la profesora-madre valen igual por la API

- Los cierres de las consultas (fotos, informes, autorizaciones, Inicio, mensajes, citas, recordatorios) ya los
  aplica la consulta, así que la ruta los hereda.
- Los cuatro que viven en una página (el detalle de un informe, el de una autorización, la ficha del niño y el
  filtro de eventos del calendario) salen a una función de `src/features/.../lectura-familia-*.ts`. La usan la
  página y la ruta, y no queda una copia de cada uno.
- Un test RLS nuevo, `app-familia-profe-madre.rls.test.ts`, monta el escenario de `profe-madre.rls.test.ts`.
  Llama a cada ruta de familia con la cabecera `x-nido-perfil: tutor_legal` y afirma que solo llega lo del hijo. La
  premisa, en el primer aserto, es que la RLS le deja leer la fila del alumno.
- Una mutación por cierre, cada una con su predicción escrita antes: qué test cae y en qué aserto.

### 3. Las fotos sin permiso de imagen

- La ruta de fotos llama a `getPublicacionesFamilia`, la misma consulta de la web. Firma URLs (de la foto y de la
  miniatura) solo para las publicaciones que esa consulta devuelve.
- Test con tres sujetos: una familia normal, la profesora-madre con su perfil de familia, y la profesora-madre con
  el perfil de profesora todavía puesto. Una publicación del aula del hijo con un niño sin permiso no llega en
  ninguno de los tres casos, ni la fila ni la URL, y la del hijo sí llega (es el ancla positiva). Se mutan la rpc
  y la comprobación del permiso.
- Se revisan también las otras salidas que pueden llevar una foto a la familia en la app: el Inicio (los avisos de
  fotos nuevas solo cuentan), los anuncios y la descarga de mis datos (`export/lib/recolectar.ts`). Cada una lleva
  su medición en el PR.

### 4. La firma con el dedo

- La firma se dibuja en un lienzo de `react-native-svg` y se guarda como PNG con `react-native-view-shot`. Se manda
  como el mismo data URL PNG que produce `FirmaPad` en la web. El CHECK de la base admite PNG de hasta 500 KB, y los
  PDF la estampan con `pdf-lib`, que no lee SVG.
- Un solo componente para autorizaciones, recogida, la ficha del alta, el mandato y los documentos del centro.

### 5. Las subidas y los PDF

- Las subidas (el DNI, el libro de familia, la tarjeta sanitaria, la foto del niño y el avatar) se eligen con
  `expo-image-picker` o con `expo-document-picker`. Van por `POST` multipart a una ruta de la API que reutiliza el
  manejador de la ruta web, con sus mismos límites de tipo y de tamaño.
- Los PDF (el informe, la ficha firmada, el mandato, el documento del centro y el justificante de gastos) se piden
  a un `GET` de la API con el token. Se guardan en la caché de la app con `expo-file-system` y se abren con
  `expo-sharing`. Ninguna URL lleva el token en la query.

### 6. Dependencias nuevas de `apps/mobile`

`react-native-svg`, `react-native-view-shot`, `expo-image-picker`, `expo-document-picker`, `expo-file-system`,
`expo-sharing` y `expo-image`. Y, por la decisión `2026-12-31-el-menu-inferior-lleva-iconos.md` (el menú inferior con
iconos, una sola familia: Ionicons), `@expo/vector-icons` con `expo-font` y `expo-asset`, declaradas las tres: `expo-font`
importa `expo-asset` sin pedirla como peer, y sin ella la app no arranca (lo cazó el test del menú con el Ionicons de
verdad). Todas son módulos de la SDK 58 y entran en el APK que se compila en local con
`npx expo prebuild --platform android --clean && ./build-apk.sh` (decisión
`2026-12-30-el-apk-se-saca-en-local-como-en-vertex.md`); ninguna depende de Expo Go. Se instalan solo en `apps/mobile`, con npm 11.21.3, y el
lock de la raíz se queda idéntico byte a byte.

## Orden de los tramos (un solo PR, varios pushes)

1. **El primero que se puede mirar:** el menú con «Perfil», el Inicio de familia con sus avisos, Fotos (con el test
   de las fotos sin permiso) y Mensajes en lectura. Con este push aviso para mirarlo en el móvil.
2. Autorizaciones con la firma, la ficha del niño, Calendario e Informes con su PDF, con los cuatro cierres de
   página movidos y sus mutaciones.
3. Recibos, Documentos del centro, Citas, Recordatorios, Mensajes en escritura y Perfil.
4. El alta entera, con sus subidas y sus PDF.

## Tests

- Unit de cada ruta: el 401 sin token, el 409 sin centro, el 403 de otra área, el 503 si la lectura cae y la forma
  del dato.
- RLS: `app-familia-profe-madre.rls.test.ts` (comportamiento 2) y el de las fotos (comportamiento 3).
- Jest de la app: el menú (el quinto sitio y lo que cae), la firma (vacía, borrar y exportar), y cada pantalla con
  sus estados de cargando, error, «no hay» y con dato.
- Antes de decir «listo»: las mutaciones de los cierres y de las fotos, con su predicción escrita antes.

## Preguntas abiertas

Van al responsable en el mensaje que acompaña a esta spec.
