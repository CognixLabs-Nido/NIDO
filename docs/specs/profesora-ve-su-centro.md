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

El 2026-12-16 Jose creó una profesora nueva (jovimib+profe2) con aula y, entrando como ella, «no veía nada». Lo medido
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
anterior y siguiente. Reutiliza el widget del menú de la familia (`MenuDelDiaWidget`), que lee `menu_del_dia`. La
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
la lee hoy (`pertenece_a_centro`). El widget dice cada uno con su texto: el primero ya existe; el segundo es nuevo,
«Este día no tiene menú», en los 3 idiomas. Si esa lectura falla, no se pinta ninguno de los dos: se lanza, como el
resto del censo C.

La pantalla «Comida» de la profesora ya los distinguía (`sin_plantilla_publicada` frente a `dia_sin_menu`). Se comprobó
el 2026-12-16: diciembre no tiene menú, y la pantalla lo dice.

### Lo que no existe y se crea (una migración, solo añade)

Las funciones son `SECURITY DEFINER`, `STABLE`, con `search_path` vacío, `REVOKE ALL … FROM PUBLIC, anon` y `EXECUTE` solo
para `authenticated`. Ninguna toca una política ni un GRANT de tabla: no se abre ninguna tabla.

**«Es de mis aulas»**, la comprobación del curso activo, decidida por Jose: el niño tiene una matrícula `activa` sin
baja ni borrar en un aula donde la profesora tiene asignación. Eso exige:

- el rol `profe` vivo en el centro del aula;
- la asignación viva (`fecha_fin` y `deleted_at` NULL);
- el curso de la matrícula = el de la asignación = el curso activo del centro. (La primera versión de esta spec
  solo pedía el de la asignación: un aula vive en varios cursos, y una matrícula `activa` de otro curso en la misma
  aula habría pasado.)

Es lo mismo que ya usan `get_info_medica_emergencia` y `matriculas_profe_select`.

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
nino_nombre text, nino_apellidos text, tutor_nombre text, parentesco parentesco)`.

- **Las filas:** los niños «de mis aulas» de ese centro. De cada uno, sus vínculos vivos de tutor legal
  (`tutor_legal_principal` y `tutor_legal_secundario`), con el nombre de `usuarios.nombre_completo` y el parentesco del
  vínculo.
- **El teléfono:** sí (decisión del 2026-12-16 que rectifica la 3), de `familia_tutores.telefono`, la misma fuente que
  `telefonos_familia_de_nino`. La columna `telefono text` se añade a la salida.
- **Lo que no da:** correo, dirección ni nada más del tutor. Tampoco autorizados: «familias» son los tutores
  (PENDIENTE de confirmar con Jose).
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
  autorizados les llegan NULL: la decisión habla de «los tutores».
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
- **Fuera sin decisión todavía (PENDIENTE, no estaban en la pregunta):** el registro de quién ha leído la ficha médica,
  el estado de conservación, y los estudios y la empresa de los tutores.
- **El teléfono de los autorizados a recoger:** Jose decidió que entra, pero ese dato no existe en el modelo (PENDIENTE,
  ver «Lo que queda por decidir»).

### Pantallas de la estructura y las familias

- `/teacher/centro`: una tarjeta por aula, con cada persona y su categoría. Un aula sin nadie lo dice.
- `/teacher/familias`: agrupado por aula, cada niño con sus tutores (nombre y parentesco). El nombre del niño lleva a su
  ficha.

**Cómo se llega a las dos:** con dos entradas más en el menú lateral, «Centro» y «Familias» (decisión del 2026-12-16).
Son cuatro entradas nuevas en total: «Agenda diaria», «Menú», «Centro» y «Familias».

### Fuera

- La pantalla de la ficha de Dirección no cambia.
- Las políticas de `ninos`, `familia_tutores`, `usuarios`, `profes_aulas` y `vinculos_familiares` no cambian.

## Lo que queda por decidir (2026-12-16)

**1. Alinear `es_profe_de_nino` con el curso activo** (decisión de Jose: «mídelo antes de tocarlo»). Medido en
producción, solo lectura:

- `es_profe_de_nino` no es solo la puerta de la ficha. La usan 36 políticas (agenda diaria y sus tablas, asistencia,
  ausencias, medicación, mensajería, recordatorios, citas, autorizaciones, firmas, fotos del niño, `ninos`,
  `vinculos_familiares`, `datos_pedagogicos_nino`) y 12 funciones (`telefonos_familia_de_nino`, `sip_de_ninos`,
  `alertas_medicas`, `puede_participar_conversacion`, `puede_postear_en_conversacion`, `contenido_firmas`,
  `nombres_de_recogidas`, `puede_exportar_nino`, `archivar_autorizacion` y las tres de audiencia).
- La alineación es una condición más en ella: el curso de la asignación (que ya es el de la matrícula) = el curso
  activo del centro. Las cuatro funciones nuevas usarían esa misma función: una sola definición.
- Hoy no cambia nada: producción tiene un curso, el activo, con todas las matrículas y asignaciones en él.
- Por los caminos normales, las dos definiciones dicen lo mismo. Todo lo que deja una matrícula en `activa` lo hace en
  el curso activo (`crear_o_anadir_a_familia`, `validar_alta`, `desarchivar_nino`), o al activarlo `cerrar_curso`, que
  en la misma transacción cierra las matrículas y las asignaciones del curso saliente.
- **El camino donde se separan: «Activar» en `/admin/cursos`** (`activarCurso`, solo la admin del centro si ya hay
  un curso activo). Cierra el curso activo sin cerrar sus matrículas ni sus asignaciones, y no pasa a `activa` las
  pendientes del nuevo. Tras eso, con la definición de hoy la profesora sigue escribiendo la agenda, la asistencia y
  los mensajes de los niños del curso cerrado; con la alineada deja de verlos. La página del aula ya no se los lista
  hoy (`matriculas_profe_select` ya mira el curso activo).

**2. El teléfono de los autorizados a recoger no existe.** Ni la persona de una autorización de recogida (nombre, DNI,
parentesco y foto del DNI) ni el vínculo `autorizado` (un usuario, y `usuarios` no tiene teléfono) guardan un teléfono.
En producción hay 0 vínculos `autorizado`. Que entre es un dato nuevo que alguien tiene que rellenar.

**3. Lo que no estaba en la pregunta:** si «Familias» trae solo a los tutores legales o también a los autorizados; y
si la profesora ve el registro de lecturas de la ficha médica, el estado de conservación, y los estudios y la empresa
de los tutores (hoy, fuera).

## Seguridad y límites: un control negativo por cada defensa

En un `*.rls.test.ts` nuevo, contra la base efímera y con las sesiones reales. Cada test afirma primero su premisa
(CLAUDE.md, norma 13).

| #   | Defensa                        | Control negativo                                                                                                                                                       |
| --- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | Ficha: solo niños de mis aulas | profesora del centro, niño de OTRA aula del mismo centro → 42501 en `ficha_nino_de_mi_aula` y en `tutores_de_nino_de_mi_aula`                                          |
| L2  | Familias: solo de mis aulas    | la misma profesora → `familias_de_mis_aulas` no trae al niño de la otra aula                                                                                           |
| L3  | Otro centro                    | profesora del centro A con el niño, el centro y la estructura del centro B → 42501 en las cuatro                                                                       |
| L4  | Profesora de baja              | tras `dar_de_baja_profe` → 42501 en las cuatro, también con la asignación reabierta a mano                                                                             |
| L5  | Curso activo                   | la asignación de un curso que no es el activo → 42501 en la ficha y 0 filas en familias                                                                                |
| L6  | Ni una columna de más          | las claves de cada fila devuelta son exactamente las de esta spec, y el catálogo (`pg_get_function_result`) también                                                    |
| L7  | Ninguna tabla se abre          | `has_table_privilege` y `has_column_privilege` de `authenticated` sobre `ninos.dni`, `familia_tutores.dni_numero`, `telefono` y `usuarios`: los mismos antes y después |
| L8  | Ni tutor ni autorizado         | un tutor legal y un autorizado del niño → 42501 en las cuatro                                                                                                          |
| L9  | El autorizado                  | PENDIENTE de la decisión sobre su teléfono                                                                                                                             |

Cada una con su mutación (`scripts/mutar.mjs`): quitar la comprobación correspondiente en la función tiene que poner
rojo su control y nada más. Las predicciones se escriben antes de mutar, en `~/nido-logs/…/mut/PREDICCIONES.md`.

También:

- **Unit tests:** el widget de la familia (los dos casos y el fallo de lectura); la redirección de `/agenda`; la
  resolución de «Agenda diaria» con 0, 1 y 2 aulas.
- **Censo de los textos:** un guard que cuenta 0 valores «Agenda» que nombren las citas en los 3 idiomas (la lista de
  los que se quedan, escrita con su motivo).

## Migración y orden

- **La migración:** una, `2027022812xxxx_feat_la_profesora_ve_su_centro.sql`. Solo añade funciones.
- **Su guarda previa:** las cuatro no existen; las columnas de `ninos` y `familia_tutores` son las medidas;
  `ninos.dni` y `familia_tutores.dni_numero` no son legibles por la sesión; el md5 normalizado de `es_profe_de_aula` y
  `es_profe_en_centro`.
- **Su guarda posterior:** `SECURITY DEFINER`, `EXECUTE` solo `authenticated` y las columnas de salida exactas.
- **El ensayo:** contra producción, terminado en RAISE. Datos sintéticos montados y deshechos en la transacción; LF y
  CRLF iguales; aplicada dos veces, salta la guarda previa. Su md5 va para Jose.
- **El orden:** la migración primero, porque solo añade y la app de antes no la llama. Después la app. Las pantallas
  nuevas, sin la migración, lanzan (`LecturaFallida`), no se pintan vacías.
