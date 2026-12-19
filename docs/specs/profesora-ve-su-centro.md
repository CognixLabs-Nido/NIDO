---
feature: profesora-ve-su-centro
wave: 1
status: draft
priority: high
last_updated: 2026-12-16
related_adrs: [ADR-0032, ADR-0039, ADR-0053]
related_specs: [agenda-citas.md, daily-agenda.md, menus.md, ficha-medica-lecturas.md]
---

# Spec — La profesora ve su centro

## Resumen ejecutivo

Cuatro pantallas nuevas para la profesora (agenda diaria, menú, estructura del centro, familias de sus aulas) y la ficha
completa de los niños de sus aulas. Además, el calendario de citas pasa a llamarse «Citas» para todos, y el widget de
menú de la familia deja de dar un motivo falso.

## Contexto

El 2026-12-16 Jose creó una profesora nueva de prueba con aula y, entrando como ella, «no veía nada». Lo medido
ese día (logs reales de su sesión: 593 peticiones, todas 2xx; lecturas con su identidad en solo lectura) está en el
informe de esa fecha:

- Ninguna lectura falló. Sus datos eran los mismos que los de una profesora que funciona, y no abrió nunca la
  página del aula.
- La agenda diaria y el pase de comida solo se alcanzan desde Inicio → tarjeta del aula. «Agenda», en el menú, es el
  calendario de citas.
- La estructura del centro, las familias y la ficha del niño no existen para la profesora.

Las decisiones de Jose, literales, están en `docs/specs/fallos-leidos-c/decisiones/` con fecha 2026-12-16 (trece
ficheros; se copian en este PR).

## User stories

- US-01: Como profesora, quiero una entrada «Agenda diaria» en el menú para llegar a la agenda de mi aula sin pasar por
  Inicio.
- US-02: Como profesora, quiero una entrada para ver el menú de comida del día.
- US-03: Como profesora, quiero ver todas las aulas del centro con quién las lleva y la categoría de cada persona.
- US-04: Como profesora, quiero ver las familias de mis aulas: cada niño con el nombre, el parentesco y el teléfono de
  sus tutores.
- US-05: Como profesora, al pinchar en un niño de mis aulas quiero ver su ficha completa, salvo lo que Jose ha dejado
  fuera.
- US-06: Como cualquier persona de la app, quiero que el calendario de citas se llame «Citas».
- US-07: Como familia, quiero que el widget del menú diga la verdad cuando el mes tiene menú pero ese día no.

## Alcance

### Lo que ya está y no se ve (sin migración)

**1. «Agenda diaria» en el menú de la profesora** → `/teacher/agenda-diaria`:

- con un aula, redirige a la de esa aula (`/teacher/aula/[id]`);
- con varias (hoy 2 de las 4 profesoras con aula), lista sus aulas;
- sin aula, lo dice.

Usa la misma lectura de aulas que Inicio.

**2. El menú de comida en el menú de la profesora** → `/teacher/menu?fecha=`: el menú de ese día del centro, con día
anterior y siguiente. Reutiliza el widget del menú de la familia (`MenuDelDiaWidget`), que lee `menu_del_dia` (desde el
2026-12-19, `menu_del_dia_con_motivo`). La
profesora lo lee hoy: `plantillas_menu_select` y `menu_dia_select` son `pertenece_a_centro`.

**3. «Agenda» → «Citas» para todos** (dirección, superusuario, profesora y familia). Los 15 textos del censo:

| Clave                       | es / en / va                                |
| --------------------------- | ------------------------------------------- |
| `admin.nav.agenda`          | Citas / Appointments / Cites                |
| `teacher.nav.agenda`        | Citas / Appointments / Cites                |
| `family.nav.agenda`         | Citas / Appointments / Cites                |
| `citas.titulo`              | Citas / Appointments / Cites                |
| `inicio_resumen.ver_agenda` | Ver citas / View appointments / Veure cites |

Lo demás del cambio:

- **La ruta:** `/agenda` pasa a `/citas`, y `/agenda` redirige a `/citas` conservando `?vista=&fecha=`.
- **Los enlaces:** los 6 que la apuntan (menú lateral ×3, Inicio ×3) y los 2 e2e.
- **El guard:** `aviso-superusuario.test.ts` nombra el layout.
- **Lo que se borra:** la clave muerta `nav.agenda` en los 3 idiomas.
- **Lo que NO se toca, porque es la agenda diaria:**
  - `agenda.title` («Agenda diaria»);
  - la sección «Agenda» de la ficha del niño de la familia (`family.nino.tabs.agenda`, con su `sin_permiso`);
  - `export.doc.secciones.agenda` y `export.doc.campos.puede_ver_agenda`;
  - `home.subtitle`;
  - la descripción del sitio;
  - `matricula.errors.alta_con_actividad`;
  - `retencion_estado`.

**4. El widget de menú de la familia.** Hoy `menu_del_dia` devuelve NULL en dos casos que el widget junta:

- el mes no tiene menú publicado;
- el mes sí lo tiene pero ese día no.

En el segundo caso decía «El admin del centro aún no ha publicado el menú de este mes», que es falso.

El arreglo: la consulta (`getMenuDelDia`) distingue los dos casos leyendo si hay plantilla publicada del mes. La familia
la lee hoy (`pertenece_a_centro`). _(Sustituido el 2026-12-19 por `menu_del_dia_con_motivo`, `20270303120000`: el motivo
lo da la base en la misma respuesta, sin leer la plantilla con la sesión; una plantilla negada por la RLS ya no puede
salir «no publicado». Decisiones del 2026-12-19 en `docs/specs/fallos-leidos-c/decisiones/`.)_ El widget dice cada uno con su texto: el primero ya existe; el segundo es nuevo,
«Este día no tiene menú», en los 3 idiomas. Si esa lectura falla, no se pinta ninguno de los dos: se lanza, como el
resto del censo C.

La pantalla «Comida» de la profesora ya los distinguía (`sin_plantilla_publicada` frente a `dia_sin_menu`). Se comprobó
el 2026-12-16: diciembre no tiene menú, y la pantalla lo dice.

### Lo que no existe y se crea (una migración)

Las cuatro funciones nuevas son `SECURITY DEFINER`, `STABLE`, con `search_path` vacío, `REVOKE ALL … FROM PUBLIC, anon`
y `EXECUTE` solo para `authenticated`. Ninguna toca una política ni un GRANT de tabla: no se abre ninguna tabla. La
migración, además, reescribe `es_profe_de_nino`, `es_redactor_de_nino` y `cerrar_curso` y pone una puerta en
`cursos_academicos` (ver «Una sola definición y el curso que se cierra»).

**«Es de mis aulas»**, la comprobación del curso activo, decidida por Jose: el niño tiene una matrícula `activa` sin
baja ni borrar en un aula donde la profesora tiene asignación. Eso exige:

- el rol `profe` vivo en el centro del aula;
- la asignación viva (`fecha_fin` y `deleted_at` NULL);
- el curso de la matrícula = el de la asignación = el curso activo del centro. (La primera versión de esta spec
  solo pedía el de la asignación: un aula vive en varios cursos, y una matrícula `activa` de otro curso en la misma
  aula habría pasado.)

**Una sola definición** (decisión del 2026-12-16): la regla vive en `privado.asignaciones_con_nino(niño)`, cerrada a
todas las sesiones y a `service_role`, que devuelve la categoría de cada asignación de quien llama con ese niño.
`es_profe_de_nino` y `es_redactor_de_nino` la leen, y con ellas sus 36 políticas y 12 funciones; las cuatro funciones
nuevas también. La guarda posterior comprueba que ninguna otra función lleva su propia copia.

**5. `estructura_del_centro(p_centro_id uuid)`** devuelve `TABLE(aula_id uuid, aula_nombre text, persona_nombre text,
tipo_personal_aula tipo_personal_aula)`.

- **Quién la llama:** `es_profe_en_centro(p_centro_id)` o `es_admin(p_centro_id)`. A cualquier otro, 42501. La puerta
  es el rol en el centro, no un aula: la estructura es de todo el centro (decisión 3), también para una profesora sin
  aula.
- **Las filas:** las aulas vivas del centro con `aulas_curso` en el curso activo, y en cada una sus asignaciones vivas
  de ese curso. Solo cuentan personas con un rol vivo en el centro. Un aula sin nadie sale con `persona_nombre` y
  `tipo_personal_aula` NULL.
- **El nombre:** sale de `usuarios.nombre_completo`, ninguna otra columna (ni correo, ni foto, ni id de usuario).
- **Las categorías:** las cuatro reales, `coordinadora`, `profesora`, `tecnico` y `apoyo`, con sus etiquetas de
  `admin.personal.tipo_personal`. «Titular» y «ayudante» no existen en el modelo (decisión 2).

**6. `familias_de_mis_aulas(p_centro_id uuid)`** devuelve `TABLE(aula_id uuid, aula_nombre text, nino_id uuid,
nino_nombre text, nino_apellidos text, tutor_nombre text, parentesco parentesco, telefono text)`.

- **Las filas:** los niños «de mis aulas» de ese centro. De cada uno, sus vínculos vivos de tutor legal
  (`tutor_legal_principal` y `tutor_legal_secundario`), con el nombre de `usuarios.nombre_completo` y el parentesco del
  vínculo.
- **El teléfono:** sí (decisión del 2026-12-16 que rectifica la 3), de `familia_tutores.telefono`, la misma fuente que
  `telefonos_familia_de_nino`. La columna `telefono text` se añade a la salida.
- **Lo que no da:** correo, dirección ni nada más del tutor. Tampoco autorizados: solo los tutores legales (decisión
  del 2026-12-16: Jose pidió «listado de familias, con nombre de tutores y niños», y los autorizados no son eso).
- **Quién la llama:** una profesora sin niños recibe 0 filas, sin error. Quien no es profesora viva del centro recibe 42501.

**7. `ficha_nino_de_mi_aula(p_nino_id uuid)`** devuelve una fila, **solo lo que se añade** a lo que la profesora ya lee:

- **Del niño:** `direccion_calle`, `direccion_numero`, `direccion_cp`, `direccion_ciudad`, `direccion_provincia`,
  `estado_civil_familia`, `hermanos_total` y `hermanos_lugar`.
- **Quién la llama:** a un niño que no es «de mis aulas», 42501, sin distinguir si existe.

**8. `tutores_de_nino_de_mi_aula(p_nino_id uuid)`** devuelve `TABLE(nombre text, tipo_vinculo tipo_vinculo, parentesco
parentesco, descripcion_parentesco text, telefono text, direccion_calle text, direccion_numero text, direccion_cp text,
direccion_ciudad text)`.

- **Las filas:** los vínculos vivos del niño (tutores y autorizados) con su nombre y parentesco. El teléfono y la
  dirección van solo en los tutores legales, de su fila viva de `familia_tutores` en la familia del niño. A los
  autorizados les llegan NULL, también si tienen fila en `familia_tutores` de esa familia: la decisión habla de «los
  tutores», y el teléfono de los autorizados queda fuera (decisión del 2026-12-16).
- **Quién la llama:** la misma puerta que la 7.

**Lo que NO devuelve ninguna** (decisión 1, campo por campo):

- `ninos.dni`, `libro_familia_path`, `notas_admin`, `observaciones_familia`, `como_nos_conocio` y
  `como_nos_conocio_otro`;
- de `familia_tutores`: `dni_numero`, `dni_documento_path`, `email`, `fecha_nacimiento`, `estudios` y `empresa`;
- nada de `mandatos_sepa`, `gastos_gestion`, `recibos`, `lineas_recibo`, ni ningún otro dato de dinero.

### La ficha del niño para la profesora: `/teacher/ninos/[id]`

Se llega desde la tarjeta de cada niño en la agenda del aula y desde «Familias». Primero llama a
`ficha_nino_de_mi_aula`; si contesta 42501, la página no existe (`notFound`).

Qué ve y por qué camino, que es la pata legal:

| Bloque                | Campos                                                                                                       | Camino                                                                                                                               | ¿Nuevo?                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| Identidad             | nombre, apellidos, fecha y lugar de nacimiento, sexo, nacionalidad, idioma, foto                             | `ninos` con su RLS (`ninos_profe_select`) y las columnas que ya tiene la sesión                                                      | no                           |
| Domicilio y familia   | dirección (5 campos), estado civil, hermanos (2)                                                             | `ficha_nino_de_mi_aula`                                                                                                              | **sí**                       |
| Salud                 | alergias graves y leves, medicación habitual, notas de emergencia, médico de familia, teléfono de emergencia | `get_info_medica_emergencia(niño, 'ficha')`: deja su fila en `lecturas_ficha_medica` con rol `profe`, y la ficha bloqueada no se lee | no                           |
| Tarjeta sanitaria     | el número; el escaneo no                                                                                     | `sip_de_ninos`                                                                                                                       | no                           |
| Pedagógico            | lactancia, esfínteres, siesta, alimentación, idiomas de casa, hermanos en el centro                          | `datos_pedagogicos_nino` con su RLS (`dp_profe_select`)                                                                              | no                           |
| Tutores y autorizados | nombre, parentesco; teléfono y dirección solo de los tutores legales                                         | `tutores_de_nino_de_mi_aula`                                                                                                         | **teléfono y dirección, sí** |
| Aula                  | el aula actual                                                                                               | la matrícula, con su RLS (`matriculas_profe_select`)                                                                                 | no                           |

Lo que NO sale en la ficha de la profesora:

- **De la decisión 1:** DNI del niño, libro de familia, notas de administración, observaciones de la familia, «cómo nos
  conoció», DNI de los tutores (número y escaneo), mandato SEPA, gastos de gestión, recibos y todo lo de dinero.
- **Fuera por decisión de Jose (2026-12-16):** el escaneo de la tarjeta sanitaria (el número sí), las firmas de
  documentos, el historial de matrículas de otros cursos, y el correo y la fecha de nacimiento de los tutores.
- **Fuera por decisión del 2026-12-16:** el registro de quién ha leído la ficha médica (es auditoría), el estado de
  conservación (es administración), y los estudios y la empresa de los tutores (no son del trabajo de una profesora).
- **El teléfono de los autorizados a recoger, fuera** (decisión del 2026-12-16, que sustituye a la del mismo día que lo
  hacía entrar): ese dato no existe en ningún sitio y no se crea un campo que nadie rellena. Para la puerta, la
  profesora ya tiene el nombre, el DNI y la foto del DNI de quien recoge.

### Pantallas de la estructura y las familias

- `/teacher/centro`: una tarjeta por aula, con cada persona y su categoría. Un aula sin nadie lo dice.
- `/teacher/familias`: agrupado por aula, cada niño con sus tutores legales (nombre, parentesco y teléfono). El nombre del niño lleva a su
  ficha.

**Cómo se llega a las dos:** con dos entradas más en el menú lateral, «Centro» y «Familias» (decisión del 2026-12-16).
Son cuatro entradas nuevas en total: «Agenda diaria», «Menú», «Centro» y «Familias».

### Fuera

- La pantalla de la ficha de Dirección no cambia.
- Las políticas de `ninos`, `familia_tutores`, `usuarios`, `profes_aulas` y `vinculos_familiares` no cambian.

## Una sola definición y el curso que se cierra (decidido el 2026-12-16)

**Lo medido** (producción, solo lectura):

- `es_profe_de_nino` no es solo la puerta de la ficha. La usan 36 políticas (agenda diaria y sus tablas, asistencia,
  ausencias, medicación, mensajería, recordatorios, citas, autorizaciones, firmas, fotos del niño, `ninos`,
  `vinculos_familiares`, `datos_pedagogicos_nino`) y 12 funciones (`telefonos_familia_de_nino`, `sip_de_ninos`,
  `alertas_medicas`, `puede_participar_conversacion`, `puede_postear_en_conversacion`, `contenido_firmas`,
  `nombres_de_recogidas`, `puede_exportar_nino`, `archivar_autorizacion` y las tres de audiencia).
  `es_redactor_de_nino` es la misma regla con la categoría (coordinadora o profesora).
- Hoy no cambia nada: producción tiene un curso, el activo, con todas las matrículas y asignaciones en él.
- Por los caminos normales las dos definiciones dicen lo mismo: lo que deja una matrícula en `activa` lo hace en el
  curso activo (`crear_o_anadir_a_familia`, `validar_alta`, `desarchivar_nino`), o al activarlo `cerrar_curso`, que en
  la misma transacción cierra las matrículas y las asignaciones del curso saliente.
- **El camino donde se separaban: «Activar» en `/admin/cursos`** (`activarCurso`, solo la admin del centro si ya hay un
  curso activo). Cerraba el curso activo sin cerrar sus matrículas ni sus asignaciones. Medido en el ensayo contra
  producción (A3, con la sesión de una admin sintética): tras «Activar», las matrículas y las asignaciones del curso
  cerrado seguían vivas y la profesora seguía siendo `es_profe_de_nino` de esos niños.

**Lo decidido** (2026-12-16):

- **Una sola definición, con el curso activo:** `privado.asignaciones_con_nino` pide que el curso de la matrícula = el
  de la asignación = el curso activo del centro, y `es_profe_de_nino` y `es_redactor_de_nino` la leen.
- **La puerta del curso activo** (decidido el 2026-12-16, «Sí a las dos, con el patrón que propones»): un curso solo
  deja de ser el activo por `cerrar_curso`. El trigger `cursos_activo_sale_por_cerrar_curso` (`BEFORE UPDATE`,
  `privado.curso_activo_sale_por_cerrar_curso`) rechaza con 42501 y HINT `pasar_de_curso` que un curso activo y sin
  borrar pase a otro estado o se borre por `deleted_at`, venga de quien venga: también de la clave de servicio y de
  `postgres` (el SQL Editor, una migración). Eso es a propósito, no un error, y no se arregla apagando el trigger
  (decisión del 2026-12-17); su `COMMENT` lo dice también. La única
  salida es el marcador local `app.cerrar_curso` con el id de ese curso y hacia `cerrado`. Ese marcador solo lo pone
  `cerrar_curso`, reescrita desde su definición viva (guarda de md5), justo antes de cerrar el curso saliente; después
  lo quita. Una sesión no puede ponerlo: la API no expone `set_config` (L11) y ninguna función de `public` ni de
  `privado` pone un GUC con nombre variable (leído en producción el 2026-12-16). Medido en la sonda del 2026-12-16
  antes de la puerta:
  - la directora pasaba un curso de `activo` a `planificado` por la API;
  - la admin lo pasaba de `activo` a `planificado` y de ahí a `cerrado`, y dejaba una matrícula `activa` y una
    asignación abierta en un curso cerrado.
- **«Activar» solo activa el primer curso de un centro.** Con otro curso activo, `/admin/cursos` no ofrece «Activar»:
  dice que para cambiar de curso hay que pasar de curso y lleva a «Pasar de curso» con ese curso. Si aun así se
  pulsa, por ejemplo porque otra persona activó un curso mientras tanto, la acción no escribe nada; el aviso dice lo
  mismo y la lleva ahí. En la base tampoco se puede: el índice `idx_un_curso_activo_por_centro` impide un segundo
  activo, y la puerta impide sacar el primero. Medido el 2026-12-16 antes de este cambio: «Activar» con otro curso
  activo cerraba el activo y dejaba el centro sin ninguna matrícula activa, con el aviso «Curso marcado como activo».
- **Sustituye** al trigger que cerraba las matrículas y las asignaciones de un curso al pasarlo a `cerrado`
  (`cursos_cierra_lo_del_curso_cerrado`, escrito antes el mismo día y nunca aplicado). Con la puerta, solo
  `cerrar_curso` cierra un curso, y ya lo hace en sus pasos 8 y 9, antes de cerrarlo. Ese trigger no encontraría
  nunca una fila.

- **Ninguna matrícula viva en un centro sin curso activo** (decisiones del 2026-12-17). El primer «Activar» de un
  centro no pasa a `activa` ninguna matrícula pendiente: medido en la CI del #575 (`primer-activar.rls.test.ts`,
  PA3, antes de la regla), una sesión de Dirección creaba por la API el niño y su propuesta en un centro sin curso
  activo, «Activar» activaba el curso y la matrícula se quedaba `pendiente`: el centro arrancaba sin ese niño. Por la
  app no se llegaba (el alta exige curso activo: P0002, PA2). El trigger `matriculas_viva_exige_curso_activo`
  (`BEFORE INSERT OR UPDATE`, `privado.matricula_viva_exige_curso_activo`, `SECURITY DEFINER`) rechaza con 23514 y
  HINT `sin_curso_activo` que una matrícula quede pendiente, lista o activa, sin baja ni borrar, si el centro de su
  curso no tiene curso activo; a todos, también a la clave de servicio. Una matrícula que sale de viva pasa siempre.
  En la pantalla, proponer un niño (a mano o la propuesta automática) en un centro sin curso activo dice que primero
  hay que activar el curso (`rollover.errors.activar_curso_primero`), antes de escribir nada.
  - **Por qué la regla no prohíbe nada que el sistema produzca:** un centro solo está sin curso activo antes de su
    primer «Activar», y después la puerta del curso activo impide que se quede sin él (`cerrar_curso` cierra uno y
    activa el siguiente en el mismo paso). Leído el 2026-12-17: de los tests vecinos, solo PA3 metía una matrícula
    viva en un centro sin curso activo; en producción, 0 de 4 matrículas vivas.
  - **El centro que crea la plataforma** nace con su curso activo (PA1), así que el camino por el que se crea un
    centro nuevo no pasa por «Activar» y ese centro no puede nacer vacío.
  - `cerrar_curso` no choca: pasa las pendientes a activas con el curso saliente aún activo, y entre cerrar el
    saliente y activar el destino no escribe matrículas.

**Lo que no cubre, a propósito:**

- El DELETE de un curso activo no pasa por la puerta. Una matrícula del curso, en cualquier estado, lo impide (FK
  `RESTRICT`, L12). Sin matrículas, borrarlo no deja a ningún niño en un curso que no es el activo.
- La clave de servicio, como `postgres` en la BD efímera, puede poner el marcador a mano. Los tests que necesitan un
  curso que dejó de ser el activo sin cerrar lo suyo (el estado que dejaba «Activar» antes de la puerta) lo montan
  así, y lo dicen.
- La audiencia de los anuncios (`usuario_es_audiencia_anuncio*`) mira «una asignación viva en el centro», sin curso:
  es otra regla (a quién llega un anuncio, no de quién es un niño) y no se toca.

## Seguridad y límites: un control negativo por cada defensa

En un `*.rls.test.ts` nuevo, contra la base efímera y con las sesiones reales. Cada test afirma primero su premisa
(CLAUDE.md, norma 13).

| #   | Defensa                        | Control negativo                                                                                                                                                                                                                                           |
| --- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | Ficha: solo niños de mis aulas | profesora del centro, niño de OTRA aula del mismo centro → 42501 en `ficha_nino_de_mi_aula` y en `tutores_de_nino_de_mi_aula`                                                                                                                              |
| L2  | Familias: solo de mis aulas    | la misma profesora → `familias_de_mis_aulas` no trae al niño de la otra aula                                                                                                                                                                               |
| L3  | Otro centro                    | profesora del centro A con el niño, el centro y la estructura del centro B → 42501 en las cuatro                                                                                                                                                           |
| L4  | Profesora de baja              | tras `dar_de_baja_profe` → 42501 en las cuatro, también con la asignación reabierta a mano                                                                                                                                                                 |
| L5  | Curso activo                   | la asignación de un curso que no es el activo → 42501 en la ficha y 0 filas en familias                                                                                                                                                                    |
| L6  | Ni una columna de más          | las claves de cada fila devuelta son exactamente las de esta spec, y el catálogo (`pg_get_function_result`) también                                                                                                                                        |
| L7  | Ninguna tabla se abre          | `has_table_privilege` y `has_column_privilege` de `authenticated` sobre `ninos.dni`, `familia_tutores.dni_numero`, `telefono` y `usuarios`: los mismos antes y después                                                                                     |
| L8  | Ni tutor ni autorizado         | un tutor legal y un autorizado del niño → 42501 en las cuatro                                                                                                                                                                                              |
| L9  | El autorizado                  | un autorizado del niño que es además tutor de su familia, con teléfono en `familia_tutores` → en `tutores_de_nino_de_mi_aula`, su nombre sí y teléfono y dirección NULL                                                                                    |
| L10 | Una sola definición            | una matrícula activa de otro curso en la misma aula, y la profesora asignada en ese curso → `es_profe_de_nino` false; el curso activo deja de serlo → false                                                                                                |
| L11 | La puerta del curso activo     | la admin y la directora (sesión) y la clave de servicio: `activo`→`cerrado`, `activo`→`planificado` y el borrado lógico → 42501 `pasar_de_curso`, el curso sigue activo; `set_config` por la API no existe; `cerrar_curso` sí lo cierra (control positivo) |
| L12 | El borrado de un curso activo  | la directora borra el curso activo con una matrícula → 23503, el curso sigue                                                                                                                                                                               |
| L13 | La pantalla lo dice            | con un curso activo, no hay «Activar» y sí el enlace a pasar de curso; la acción no escribe y devuelve `cambiar_activo_pasar_de_curso`; el botón lleva a pasar de curso                                                                                    |

Cada una con su mutación: una rama `mut/` por mutación, con la suite RLS entera en la CI; quitar la comprobación
correspondiente tiene que poner rojo su control y nada más. Las predicciones se escriben antes de mutar.

También:

- **Unit tests:** el widget de la familia (los dos casos y el fallo de lectura); la redirección de `/agenda`; la
  resolución de «Agenda diaria» con 0, 1 y 2 aulas.
- **Censo de los textos:** un guard que cuenta 0 valores «Agenda» que nombren las citas en los 3 idiomas (la lista de
  los que se quedan, escrita con su motivo).

## Migración y orden

- **La migración:** `20270228120000_feat_la_profesora_ve_su_centro.sql`. Crea `privado.asignaciones_con_nino`, la
  puerta y las cuatro funciones; reescribe `es_profe_de_nino`, `es_redactor_de_nino` y `cerrar_curso`.
- **Su guarda previa:** los seis objetos nuevos no existen; el md5 normalizado de `es_profe_de_nino`,
  `es_redactor_de_nino`, `es_profe_en_centro`, `curso_activo_de_centro` y `cerrar_curso`; `ninos.dni`,
  `ninos.direccion_calle`, `familia_tutores.dni_numero` y `familia_tutores.telefono` no son legibles por la sesión.
- **Su guarda posterior:** las dos viejas leen la definición única y ninguna otra función lleva su copia; las cuatro,
  `SECURITY DEFINER`, `search_path` vacío, `EXECUTE` solo `authenticated` y las columnas de salida exactas; ninguna
  columna cerrada se abre; la puerta existe y `cerrar_curso` pone el marcador una vez y lo quita.
- **El ensayo** (2026-12-16): contra producción, terminado en RAISE, con datos sintéticos montados y deshechos en la
  transacción; LF y CRLF iguales; aplicada dos veces, salta la guarda previa; un cambio de lógica en
  `es_profe_de_nino` hace saltar la guarda y uno solo de comentarios, con CRLF, no.
- **El ensayo 2** (2026-12-16, tras la puerta): el mismo montaje, con una directora más. Antes de la migración, la
  puerta estaba abierta: la admin pasaba el curso activo a `planificado` y a `cerrado`, y la directora a `planificado`.
  Después de la migración:
  - la admin, la directora, `service_role` y `postgres` → 42501 `pasar_de_curso` en los tres caminos;
  - el marcador hacia `planificado`, y el marcador de otro curso → 42501;
  - `cerrar_curso` sí sale, con lo suyo, y deja el marcador vacío.

  LF, CRLF, dos veces y las dos guardas, como en el primero.

- **El orden:** la migración primero: la app de antes no llama a las funciones nuevas, y con un solo curso la
  definición única dice lo mismo que la de antes. Después la app. Las pantallas nuevas, sin la migración, lanzan
  (`LecturaFallida`), no se pintan vacías.

## La prueba de Jose: lo que sigue abierto (medido el 2026-12-18 y el 2026-12-19)

Dos preguntas de la prueba de Jose sin cerrar (decisión del 2026-12-19, `decisiones/2026-12-19-el-pr-siguiente-al-584-en-orden-y-los-dos-guards-de-las-migraciones-a-60-s.md`).
Lecturas de producción en solo lectura (la escritura de control falló con 25006), contadas sin nombres; el
2026-12-19 dieron lo mismo que el 2026-12-18.

**1 · ¿Ve la profesora al resto del personal con sus aulas?** En parte. La pantalla «Centro» (US-03,
`estructura_del_centro`) enseña una tarjeta por aula del curso activo con quién la lleva y su categoría. En CEI
Ejemplo: 5 aulas, 6 asignaciones vivas y 1 aula sin nadie («Esta aula no tiene a nadie asignado.»). Quien no tiene aula
no sale en ningún sitio: hoy 1 profesora con rol vivo y la admin. Es lo que dice el punto 5 de esta spec (las filas son
las asignaciones del aula), así que no es un defecto del código, pero el «y demás» de Jose (Dirección y personal sin
aula) no está cubierto. **Abierto, para Jose:** si la pantalla tiene que enseñar también a quien tiene rol en el
centro y no tiene aula, y con qué datos. Es una decisión de producto y de qué ve una profesora de otras personas.

**2 · ¿Puede ver el menú del día?** La opción existe y funciona («Menú», `/teacher/menu`, US-02), pero hoy no tiene
nada que enseñar: en toda la base hay 1 plantilla de menú, mayo de 2026, publicada, con 2 días; de diciembre, 0. Con
eso, el código dice «El admin del centro aún no ha publicado el menú de este mes.» (`getMenuDelDia` →
`sin_plantilla_publicada`). La pantalla no se ha abierto con la sesión de una profesora: el texto sale de leer el
código, sin medir. El 2026-12-18 se dijo «Este día no tiene menú.», y estaba mal: ese es el texto del mes con
plantilla y el día sin menú. **Abierto, para Jose:** falta el dato, no la pantalla; para que se vea, la Dirección tiene
que publicar el menú del mes.
