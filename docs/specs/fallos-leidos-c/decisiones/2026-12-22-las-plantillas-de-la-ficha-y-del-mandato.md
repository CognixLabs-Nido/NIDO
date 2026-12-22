# 2026-12-22 · Las plantillas de la ficha de solicitud y del mandato SEPA (punto 9)

- **Fecha:** 2026-12-22
- **Quién decide:** el responsable. Jose contesta solo la de la media pensión (pendiente).
- **Estado:** decidido, salvo la media pensión. No se empieza hasta tener esa respuesta.

Decisión del responsable, literal:

> Decisiones del punto 9. Jose contesta solo la de la media pensión; lo demás va así:
>
> Ficha de solicitud:
> · «PADRE / TUTOR» y «MADRE / TUTORA» pasan a «Tutor/a 1» y «Tutor/a 2». La app no guarda el sexo y no vamos a
> inventarlo.
> · Nº de matrícula: fuera de la plantilla. No existe y no vamos a crear un número correlativo para rellenar un
> hueco.
> · «En \_\_\_, a \_\_ de \_\_\_»: deja solo la fecha y quita el lugar. La dirección del centro está en una sola línea y
> no se puede sacar la población sin adivinar, y además se firma en pantalla, no en un sitio.
> · Observaciones por tutor: una sola casilla, la de la familia, que es lo que hay.
> · «¿Cómo nos has conocido?» se rellena cuando esté y se queda vacío cuando no, sin inventar nada.
>
> SEPA:
> · BIC fuera. El fichero de remesa ya manda NOTPROVIDED y el reglamento no deja al banco exigirlo con un IBAN.
> No hace falta que busques el texto.
> · «Pago único» fuera: marcado recurrente y sin esa casilla.
> · La línea del nombre y aula del alumno: fuera. El mandato autoriza cobros a la familia, no a un niño, y con
> dos hermanos poner solo uno sería falso.
> · Lugar de la firma: igual que en la ficha, solo la fecha.
>
> Y lo que ya acordamos: las plantillas como documento del centro, fuera del repo, pasadas una vez a PDF y
> usadas de fondo fijo con pdf-lib escribiendo encima, como propusiste. Formato nuevo es v4 del mandato y v2 de
> la ficha, y lo ya firmado se sigue componiendo con su versión.
>
> No empieces hasta que te pase la respuesta de Jose sobre la media pensión.

## Lo que obliga

- Ficha v2: «Tutor/a 1» y «Tutor/a 2»; sin nº de matrícula; solo la fecha de firma, sin lugar; una casilla de
  observaciones (la de la familia); «¿Cómo nos has conocido?» vacío cuando no está, nunca inventado.
- Mandato v4: sin BIC del deudor; recurrente marcado y sin la casilla de «pago único»; sin la línea del alumno;
  solo la fecha de firma, sin lugar.
- Las plantillas son documento del centro y no entran en el repo (repo público, regla 6): se pasan una vez a PDF
  y se usan de fondo fijo; pdf-lib escribe encima.
- Lo ya firmado se sigue componiendo con su versión (mandato v3, ficha v1): ningún sello cambia.
- La media pensión espera a Jose. Nada del punto 9 empieza antes.
- Este fichero entra en el repo con el PR del punto 9 (`docs/specs/fallos-leidos-c/decisiones/`).

## Actualización (2026-12-22)

- La media pensión ya está decidida: `2026-12-22-la-media-pension-es-contratar-el-comedor.md`. «Media pensión»
  = Sí si el comedor es «Todos los meses», No si es «No». El punto 9 empieza.
- De dónde se lee el fondo, qué pasa sin él y cómo se protege: las cinco decisiones `2026-12-22-fondo-*.md`.
