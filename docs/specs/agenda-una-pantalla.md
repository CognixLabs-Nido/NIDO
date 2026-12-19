---
feature: agenda-una-pantalla
wave: 1
status: implemented
priority: high
last_updated: 2026-12-19
related_adrs: [ADR-0067, ADR-0021, ADR-0022]
related_specs: [daily-agenda.md, menus.md, aula-tarjetas.md]
---

# Spec — La agenda en una pantalla por niño, Comedor y Siesta

## Resumen ejecutivo

La agenda de un niño se rellena en una sola pantalla, sin pestañas: cabecera del día, comidas (los cuatro momentos),
siesta, biberones y pañal, una debajo de otra, y cada clic guarda. Para el aula entera, **Comedor**
(`/teacher/aula/[id]/comedor`, una pestaña por momento) y **Siesta** (`/teacher/aula/[id]/siesta`) sustituyen al pase
de lista de comida: una fila por niño y un clic por niño. Biberón y pañal no tienen pantalla de aula.

_(Del 2026-12-18 al 2026-12-19 las dos iban juntas en una pantalla, con los cuatro momentos y la siesta como
pestañas. Sustituido el 2026-12-19 por
`2026-12-19-el-aula-pasa-a-ocho-tarjetas-agenda-primero-y-el-pase-se-parte-en-comedor-y-siesta.md`: se parte en dos
pantallas, cada una con su tarjeta. Ver `aula-tarjetas.md`.)_

Decisiones literales, con fecha 2026-12-18, en
`docs/specs/fallos-leidos-c/decisiones/2026-12-18-agenda-una-pantalla-y-pase-rapido-las-diez-decisiones.md`. Las
decisiones 1 y 2 son de Jose; de la 3 a la 10, del responsable.

## Lo que cambia

| Antes                                                                | Ahora                                                                                    |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Pase de comida por plato (primero, segundo, postre), escala 1-5      | Una escala para todo el momento: nada · poco · medio · mucho · todo (decisión 1)         |
| El pase de comida exigía el menú publicado                           | El menú se enseña arriba si lo hay; sin menú, o si no se pudo leer, el pase sale igual   |
| Se podía apuntar dos veces la misma comida (por plato y sin plato)   | Una fila por niño y momento (`comidas_una_por_momento`)                                  |
| Varias siestas al día, con hora de inicio obligatoria y `calidad`    | Una siesta por día (`suenos_una_por_dia`), `cantidad` obligatoria y las horas opcionales |
| La columna `comidas.descripcion` existía y ninguna pantalla la usaba | Es el comentario de cada comida, en la ficha y en el pase                                |
| El pase guardaba con un botón al final                               | Cada clic guarda, igual que la pantalla por niño (decisión 5)                            |
| Los ausentes no salían en el pase                                    | Salen al final y atenuados (decisión 10)                                                 |
| Tarjeta del aula «Comida»                                            | Tarjetas «Comedor» y «Siesta» (2026-12-19; el 2026-12-18 fue una sola)                   |
| El export (datos.html) dejaba en castellano valores de la agenda     | Todos los valores y campos de la agenda, traducidos en los tres idiomas (decisión 9)     |

## La escala

Los valores de la base no cambian (decisión 3); cambian las palabras.

| `cantidad_comida` | es    | en       | va   |
| ----------------- | ----- | -------- | ---- |
| `nada`            | Nada  | None     | Res  |
| `poco`            | Poco  | A little | Poc  |
| `mitad`           | Medio | Half     | Mig  |
| `mayoria`         | Mucho | A lot    | Molt |
| `todo`            | Todo  | All      | Tot  |

`cantidad_sueno` es nuevo: `nada`, `poco`, `media_siesta`, `casi_toda`, `toda`. En inglés None · A little · Half the
nap · Most of it · All of it; en valenciano Gens · Poc · Mitja migdiada · Quasi tota · Tota (decisión 8). El apartado
se llama «Siesta» («Migdiada» en valenciano; «Somnis» era un error de traducción).

## Modelo de datos

Migración `20270302120000_feat_agenda_una_pantalla` (la aplica Jose antes del merge):

- `suenos`: enum `cantidad_sueno` y columna `cantidad NOT NULL`; `hora_inicio` admite NULL; se quitan `calidad` y el
  enum `calidad_sueno`; `UNIQUE suenos_una_por_dia (agenda_id)`.
- `comidas`: se quitan `tipo_plato` y el enum `tipo_plato_comida`; `UNIQUE comidas_una_por_momento (agenda_id,
momento)`.
- Guarda previa: 0 filas en `suenos` y 0 comidas con `tipo_plato` o repetidas por momento. Ensayada en producción,
  terminada en RAISE, con LF y CRLF iguales.

Las acciones escriben por esa clave: `upsertComida` con `onConflict: agenda_id,momento` y `upsertSueno` con
`onConflict: agenda_id`. Siesta no manda las horas, y PostgREST solo actualiza las columnas que van en la petición:
Siesta no pisa las horas puestas en la ficha.

## Políticas RLS

No cambian. Las dos tablas siguen con la ventana del mismo día y la profe del niño o Dirección.

## Pantallas

- **La ficha del niño** (`NinoAgendaPanel`): cabecera, comidas, siesta, biberones y pañal, sin pestañas. El pañal con
  caca o mixto pide la consistencia antes de guardar.
- **Comedor y Siesta**: entra quien tiene rol de personal en el centro del aula (`rolDelPersonalDelAula`), como las
  otras tarjetas. Solo hoy se escribe; otro día, en lectura. Comedor enseña a los niños que comen sólidos, con el menú
  del momento arriba; Siesta, a todos, sin pestañas ni menú. «Todo a quien falta» rellena con «todo» solo las filas de
  niños presentes que no tienen valor.
- **La vista de la familia**: una fila por momento y una tarjeta de siesta.

## Hecho (#583, mergeado el 2026-12-18)

- Mergeado como `d27d608e` a las 17:46Z; desplegado en producción a las 17:51Z (despliegue de Vercel de ese commit,
  en `success`). La migración `20270302120000_feat_agenda_una_pantalla.sql` estaba aplicada en producción cuando se
  leyó, entre el merge y el despliegue: `suenos` tiene `cantidad` y ya no `calidad` (lectura en solo lectura del
  2026-12-18). Si lo estaba ya antes del merge no se midió.
- Entre el merge y el despliegue, producción sirvió el código del #582 sobre el esquema nuevo. No escribió nada:
  `suenos` y `comidas` tenían 0 filas (misma lectura).
- Defecto que el #583 dejó en el export: con `UNIQUE (agenda_id)`, la siesta es una relación uno a uno y `filas()`
  de `recolectar.ts` convertía en lista vacía lo que no fuera lista. Se arregla en el PR siguiente, con el recuento
  de todas las relaciones uno a uno del export medido contra la base
  (`decisiones/2026-12-18-el-export-no-pierde-ninguna-relacion-uno-a-uno-medido-contra-la-base.md`).

## Hecho (#584, mergeado el 2026-12-18)

- Mergeado como `05f20d9d` a las 23:29Z; desplegado en producción a las 23:33Z (despliegue de Vercel de ese commit, en
  `success`). Sin migración.
- El export ya no pierde la siesta: `filas()` de `recolectar.ts` y `filasDeSeccion()` de `render-html.ts` toman la
  lista tal cual, el objeto de una relación uno a uno como una fila y null como ninguna, y cualquier otra cosa para el
  export con un error. Medido en la base efímera del CI (`export-uno-a-uno.rls.test.ts`): 4 relaciones embebidas, 1 uno
  a uno (`suenos`), 0 que desaparecen, 0 sin traducir y 0 sin pintar. En producción no se ha exportado ninguna siesta:
  `suenos` tenía 0 filas el 2026-12-18.
- Los guards que recorren el árbol, con un tope común de 60 s (`src/test/guards/tope-del-arbol.ts`). Los dos que leen
  las migraciones (`audit-log-eventos-directos` y `reserva-cola`) se suben en el PR siguiente
  (`decisiones/2026-12-19-el-pr-siguiente-al-584-en-orden-y-los-dos-guards-de-las-migraciones-a-60-s.md`).

## Fallos

- Si falla la lectura del menú, Comedor sale con el aviso de que no se pudo leer el menú (no bloquea, decisión 2).
  Siesta no lee el menú.
- Si falla cualquier otra lectura (aula, matrículas, alertas, agendas, asistencias; en Comedor, sólidos y comidas; en
  Siesta, siestas), la pantalla no sale y la página lo dice (`comedor-no-leido`, `siesta-no-leido`): una lista en
  blanco haría que un clic pisara lo que nadie vio.

## Tests

- RLS (en el CI): `agenda-una-pantalla.rls.test.ts` (una comida por momento, una siesta por día, horas opcionales,
  columnas quitadas), `comedor-y-siesta-no-pisan.rls.test.ts`, `aula-sin-rol.rls.test.ts`, `alertas-medicas.rls.test.ts`,
  `solidos.rls.test.ts` y los de «sin datos pedagógicos».
- Unit: `agenda-en-blanco.test.tsx`, `comedor-y-siesta-no-leen-fallo-como-ausencia.test.ts`,
  `comedor-solidos-no-se-suponen.test.tsx`, el guard de puertas del aula y los del export.
- e2e (app real, job «Pantallas»): `e2e/pantallas/centro-y-menu.spec.ts`, el menú en Comedor y Siesta sin menú.
