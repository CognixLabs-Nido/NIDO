---
feature: aula-tarjetas
wave: 1
status: implemented
priority: high
last_updated: 2026-12-19
related_adrs: []
related_specs: [profesora-ve-su-centro.md, autorizaciones-firma.md, attendance.md, menus.md]
---

# Spec — La pantalla del aula con tarjetas

## Resumen ejecutivo

Al abrir un aula (`/teacher/aula/[id]`, la usan la profesora y la Dirección) hay ocho tarjetas con todo lo del aula:
Agenda diaria, Asistencia, Comedor, Siesta, Servicios, Familias, Autorizaciones y Fotos. «Recordatorio» sigue siendo un
botón. _(Hasta el 2026-12-19 eran seis, con Comida, y la agenda del día iba debajo de las tarjetas. Sustituido el
2026-12-19 por `2026-12-19-el-aula-pasa-a-ocho-tarjetas-agenda-primero-y-el-pase-se-parte-en-comedor-y-siesta.md`: la
agenda tiene su tarjeta, la primera, y su pantalla.)_ Tres de las tarjetas son nuevas o se acotan, y la consulta de cada una trae solo lo del aula: no se
filtra en pantalla lo que llega del centro entero.

Decisiones literales, con fecha 2026-12-18, en `docs/specs/fallos-leidos-c/decisiones/`:

- `2026-12-18-la-pantalla-del-aula-con-tarjetas-lista-antes-que-codigo.md`;
- `2026-12-18-las-seis-tarjetas-del-aula-familias-por-asignacion-viva-y-autorizaciones-por-firma.md`;
- `2026-12-18-sin-rol-en-el-centro-del-aula-la-pagina-no-se-sirve-y-las-tres-puertas-del-pr-a-funciones.md`;
- `2026-12-18-asistencia-y-fotos-con-la-misma-puerta-y-la-familia-en-el-aula-pendiente-de-jose.md`;
- `2026-12-18-la-familia-no-abre-el-aula-y-el-punto-5-se-mide-y-se-propone-antes-del-codigo.md`.

Y, con fecha 2026-12-19, las ocho tarjetas:

- `2026-12-19-el-aula-pasa-a-ocho-tarjetas-agenda-primero-y-el-pase-se-parte-en-comedor-y-siesta.md`;
- `2026-12-19-el-586-se-cierra-ya-y-las-ocho-tarjetas-van-en-un-pr-nuevo-con-los-nombres-internos-renombrados.md`.

## Las tarjetas, en este orden

Desde el 2026-12-19 (las ocho tarjetas). El nombre de la tarjeta es el título de su pantalla
(`teacher.aula.tarjetas.<clave>`).

| #   | Tarjeta        | Destino                             | Qué es                                                                    |
| --- | -------------- | ----------------------------------- | ------------------------------------------------------------------------- |
| 1   | Agenda diaria  | `/teacher/aula/[id]/agenda`         | La agenda del día del aula, movida tal cual desde debajo de las tarjetas. |
| 2   | Asistencia     | `/teacher/aula/[id]/asistencia`     | Ya existía y ya consultaba solo el aula.                                  |
| 3   | Comedor        | `/teacher/aula/[id]/comedor`        | Desayuno, media mañana, comida y merienda, con el menú arriba.            |
| 4   | Siesta         | `/teacher/aula/[id]/siesta`         | La siesta de todos, sin pestañas ni menú.                                 |
| 5   | Servicios      | `/teacher/aula/[id]/servicios`      | Acotada al aula (#582).                                                   |
| 6   | Familias       | `/teacher/aula/[id]/familias`       | Creada en el #582: «de mis aulas» pasa a «de esta aula».                  |
| 7   | Autorizaciones | `/teacher/aula/[id]/autorizaciones` | Creada en el #582: del centro pasa a «de esta aula».                      |
| 8   | Fotos          | `/teacher/aula/[id]/fotos`          | Ya existía y ya consultaba solo el aula.                                  |

Comedor y Siesta sustituyen a la pantalla única que juntaba los cuatro momentos y la siesta (2026-12-18, antes
`/comida`). Esa ruta se borró sin redirección (decisión 2 del 2026-12-19).

Cada tarjeta lleva el título, un icono y el enlace. Sin contadores. Fuera: Informes, Menú y Calendario.

## Quién entra en la pantalla

La página del aula y sus subpáginas toman el rol del CENTRO DEL AULA con `rolDelPersonalDelAula` (en
`src/features/aulas/lib/tarjetas-del-aula.ts`): `admin` o `profe`, y si no, `null`, y la página no se sirve
(`/forbidden`). Comida conservaba su puerta escrita a mano hasta el PR del censo. _(Sustituido el 2026-12-18: la página de Comida se borró. Desde el 2026-12-19 las ocho subpáginas de las tarjetas entran por `rolDelPersonalDelAula`, y el guard cuenta 9 páginas dentro, la del aula y las ocho, y 0 fuera.)_

- **Decidido:** sin rol en el centro del aula, la página no se sirve, y no hay rol por defecto (antes, sin rol, la
  página trataba a quien mira como `profe`).
- **Decidido (Jose, 2026-12-18):** tampoco se sirve a quien en el centro del aula solo es familia (`tutor_legal` o
  `autorizado`), aunque sea el aula de su hijo. Antes se le servía con su hijo: a quien es profe en otro centro y
  familia en este. La razón, medida en el #582:
  - nadie llega ahí por un enlace. Los 5 enlaces y redirecciones a la ruta fuera de su carpeta están en `/admin`,
    `/admin/aulas`, `/teacher` y `/teacher/agenda-diaria`, y todos listan aulas del centro activo donde se es
    personal; a `/teacher` solo pasan `profe`, `admin` y `directora` por el proxy. Ni push, ni correo, ni mensaje
    enlazan a la ruta;
  - `/family` le da lo mismo o más: con su sesión, inicio, ficha del niño, fotos y autorizaciones se sirven con su
    hijo (`src/test/rls/aula-sin-rol-en-el-centro.rls.test.ts`, «MEDICIÓN /family»). Que el contenido sea idéntico
    campo a campo está sin medir.

## Quién ve qué

- **Familias.** Quien tenga asignación viva en esa aula, en cualquier categoría (coordinadora, profesora, técnico,
  apoyo), o la Dirección del centro del aula. Asignación viva es la de `es_profe_de_aula`: fila de `profes_aulas` sin
  `fecha_fin` ni `deleted_at`, en el curso activo del centro, y el rol de profe vivo en ese centro. Otra profesora del
  centro sin asignación en esa aula, no: la función contesta 42501 y la tarjeta no se pinta.
- **Servicios.** Lo mismo que el pase del centro hoy: la Dirección o cualquier profe del centro (`listado_pase_servicios`).
  Solo cambia el alcance de lo que se trae.
- **Autorizaciones.** Lo mismo que hoy por la RLS de `autorizaciones`, `firmas_autorizacion` y `vinculos_familiares`.
  Solo cambia el alcance.

## Lo que trae cada consulta nueva

### `public.familias_del_aula(p_aula_id uuid)`

Las mismas columnas que `familias_de_mis_aulas`: aula, niño, tutor legal (nombre, parentesco y teléfono). Los niños son
los de matrícula activa en esa aula en el curso activo del centro; los tutores, los vínculos `tutor_legal_principal` y
`tutor_legal_secundario`. SECURITY DEFINER, `search_path` vacío. Puerta: `es_profe_de_aula(p_aula_id)` o
`es_admin(<centro del aula>)`; si no, 42501.

### `public.listado_pase_servicios_aula(p_aula_id uuid, p_fecha date DEFAULT NULL)`

Las filas de `listado_pase_servicios(<centro del aula>, p_fecha)` cuyo `aula_id` es `p_aula_id`. La regla de las
mensuales y la puerta viven en la función del centro: esta no las repite. El parte del día ya se lee por los ids de esos
niños.

### Autorizaciones del aula (TS, bajo RLS)

El criterio es de quién es la firma: entra todo lo que afecte a un niño de esta aula, venga la autorización del niño,
del aula o del centro, y las recogidas de esos niños.

1. Los niños del aula: matrícula activa en el aula.
2. Las instancias (`es_plantilla = false`, `estado = 'publicada'`, `archivada_at` nulo) del centro del aula con:
   `nino_id` entre esos niños, o `ambito = 'aula'` y `aula_id` = el aula, o `ambito = 'centro'`, o (salida) el evento
   del aula, del centro o de uno de esos niños.
3. De cada una, la firma solo de los niños de esta aula que estén en su alcance (`construirRoster` con esos ids).

Una autorización de otra aula, o de un niño de otra aula, no se lee. Una del centro sale con la firma de los niños de
esta aula solamente.

## Fallos

- Una lectura que falla lanza `LecturaFallida`: la página pinta «no se ha podido leer», nunca una lista vacía.
- 42501 en Familias: la página contesta `notFound`. La tarjeta no se pinta para quien no pasa la puerta.

## Medidas (antes del merge)

- Familias, en la base efímera de la CI, con control negativo en las dos direcciones: la de apoyo asignada al aula SÍ
  lee; la profesora de otra aula del mismo centro NO (42501); la Dirección SÍ; una asignación cerrada (`fecha_fin`) NO;
  y lo que se lee es solo del aula (un niño de otra aula no sale).
- Servicios: la función del aula trae solo niños del aula, y la del centro sigue trayendo los dos.
- Autorizaciones: con instancias de niño, aula y centro en dos aulas, la lectura de A1 trae las de K1, las de A1 y las
  del centro, no las de A2 ni las de K2; y el roster de la del centro tiene solo a los niños de A1.
- La migración: ensayo contra producción que acaba en RAISE EXCEPTION. La aplica Jose antes del merge.

## Hecho (#582, mergeado el 2026-12-18)

- Las seis tarjetas salen de `tarjetasDelAula`; la agenda debajo y «Recordatorio» como botón. _(Sustituido el
  2026-12-19: ocho tarjetas y la agenda en su pantalla; ver «Las ocho tarjetas».)_
- Familias, Servicios y Autorizaciones, acotadas al aula: `familias_del_aula` y `listado_pase_servicios_aula` en la
  migración `20270301120000_feat_aula_tarjetas.sql`, y las autorizaciones por firma en TS bajo RLS.
- La página del aula y sus subpáginas Asistencia, Servicios, Familias, Autorizaciones y Fotos toman el rol con
  `rolDelPersonalDelAula`; sin `admin` ni `profe` en el centro del aula, `/forbidden`. Lo cierra el guard
  `src/test/guards/puertas-del-aula-desde-la-funcion.test.ts`, que además cuenta las páginas de la carpeta (6 dentro,
  Comida fuera con su motivo). Desde el 2026-12-18, 7 dentro y 0 fuera (`agenda-una-pantalla.md`).
- La condición del botón «Recordatorio» ya no puede ser falsa: marcada en el código, se quita en el PR del censo. _(Hecho el 2026-12-21, en el PR de las 59 (#593): el botón sale sin condición.)_

## Las ocho tarjetas (2026-12-19)

- `TARJETAS_DEL_AULA` tiene las ocho, en el orden de arriba; `tarjetas-del-aula.test.ts` exige 8 exactas (7 sin
  Familias).
- La agenda del día sale de la página del aula a `/agenda`, tal cual (`?fecha`, los vínculos y `AgendaAulaCliente`). La
  página del aula ya no lee a los niños: el aviso del centro, «Recordatorio» y las tarjetas.
- Comedor y Siesta comparten la lectura del aula en el día (`leer-aula-del-dia.ts`) y la lista (`ListaDelDia`); Comedor
  añade los sólidos y el menú (`getComedor`), Siesta solo los sueños (`getSiesta`).
- `revalidatePath`: la agenda, la asistencia y las ausencias, a `/agenda`; la comida y el menú, a `/comedor`; el sueño, a
  `/siesta`.
- El guard de puertas cuenta 9 dentro y 0 fuera.
