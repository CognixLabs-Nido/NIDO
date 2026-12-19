# ADR-0067: Una escala por momento de comida y una siesta por día

## Estado

`accepted`

**Fecha:** 2026-12-18
**Autores:** jovimib + claude-code
**Fase del proyecto:** Fase 12 — la agenda en una pantalla

Sustituye a [ADR-0021](ADR-0021-extension-comidas-tipo-plato.md) (comidas por plato) y a
[ADR-0022](ADR-0022-escala-1-5-enum-existente.md) (escala 1-5).

## Contexto

El pase de lista de comida (Fase 4.5b) apuntaba la cantidad por plato (primero, segundo, postre) con una escala 1-5,
y la ficha del niño la apuntaba sin plato. La misma comida se podía apuntar dos veces, la columna de comentarios
(`comidas.descripcion`) no la usaba ninguna pantalla, y el pase no salía sin menú publicado. La siesta admitía varias
filas por día, con la hora de inicio obligatoria y una «calidad» que no era lo que la profe quiere decir.

Decisiones del 2026-12-18 (`docs/specs/fallos-leidos-c/decisiones/2026-12-18-agenda-una-pantalla-y-pase-rapido-las-diez-decisiones.md`):
Jose, «El mediodía es UNA escala para toda la comida: nada · poco · medio · mucho · todo, un clic por niño. Se acabó
el primero, segundo y postre en el pase. ADR-0022 queda sustituido y se barre en este PR», y el responsable, «Siesta:
una por día».

## Opciones consideradas

### Opción A: mantener el plato y añadir una fila «sin plato»

**Pros:** no hay migración. **Contras:** la doble grabación sigue siendo posible; contradice la decisión de Jose.

### Opción B: una fila por niño y momento, una siesta por día, en la base

**Pros:** la doble grabación deja de poder pasar, también por fuera de la app; las acciones escriben por clave
(upsert). **Contras:** una migración que quita columnas (`tipo_plato`, `calidad`), que exige 0 filas afectadas en
producción.

## Decisión

**Opción B.** Migración `20270302120000_feat_agenda_una_pantalla`:

- `comidas`: sin `tipo_plato` (ni su enum), `UNIQUE comidas_una_por_momento (agenda_id, momento)`. El enum
  `cantidad_comida` no cambia: cambian las palabras (nada · poco · medio · mucho · todo).
- `suenos`: enum `cantidad_sueno` (`nada`, `poco`, `media_siesta`, `casi_toda`, `toda`), `cantidad NOT NULL`,
  `hora_inicio` opcional, sin `calidad` (ni su enum), `UNIQUE suenos_una_por_dia (agenda_id)`.

## Consecuencias

- `upsertComida` y `upsertSueno` escriben por `onConflict`; la pantalla de Siesta del aula no pisa las horas.
- El pase de lista de comida se sustituye por una pantalla del aula con los cuatro momentos y la siesta
  (`docs/specs/agenda-una-pantalla.md`). _(Sustituido el 2026-12-19: se parte en Comedor y Siesta, cada una con su
  tarjeta; `docs/specs/aula-tarjetas.md`.)_
- Los comentarios de las migraciones aplicadas que nombran `tipo_plato` o `calidad` no se editan (son inmutables).
- Test: `src/test/rls/agenda-una-pantalla.rls.test.ts`.
