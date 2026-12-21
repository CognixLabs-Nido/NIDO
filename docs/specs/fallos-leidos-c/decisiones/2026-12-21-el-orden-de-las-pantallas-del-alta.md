# 2026-12-21 · El orden de las pantallas del alta (puntos 1, 3 y 5 de Jose)

Decisión del responsable, literal:

> «Ahora el 1, el 3 y el 5, en un PR. Son el mismo cambio: el orden de las pantallas del alta, tal como me lo
> propusiste y te di por bueno.
>
> 1 · La pantalla 2 deja de ser «Acuses» y pasa a ser «Documentos del centro», sin la nota de privacidad
> repetida, y no aparece si el centro no tiene documentos. No se funde con la 1, por la razón que diste: la
> 1 ocurre antes de tener cuenta.
> 3 · La pantalla del menor se parte en tres: Datos del menor (identidad, SIP, DNI, dirección, foto e imagen) ·
> Datos pedagógicos e idiomas · Familia (hermanos, estado civil, libro de familia, observaciones, «cómo nos
> conociste»).
> 5 · Salud y emergencias en una sola pantalla.
>
> Queda como me pasaste: 1 Tu cuenta y términos · 2 Documentos del centro · 3 Datos del menor · 4 Pedagógicos e
> idiomas · 5 Familia · 6 Tutor 1 · 7 Tutor 2 · 8 Salud y emergencias · 9 Servicios · 10 Gastos de gestión si
> los hay · 11 SEPA · 12 Firma.
>
> Dos cosas:
> · Mover los pasos cambia los números con los que se reanuda un alta a medias, y hoy hay una: la de Jose. Que
> siga pudiendo continuar desde donde está, y mídelo.
> · Lo del punto 7 que acabamos de cerrar tiene que seguir funcionando en las pantallas nuevas: «Siguiente»
> guarda siempre y marca el campo que falta. No lo pierdas al repartir los campos.
>
> Y aparte, para el 9: pásame ya la lista campo por campo de los dos .docx. Cuáles puedes rellenar con lo que
> la app guarda, cuáles no existen en ninguna parte y cuáles sobran por cómo cobramos. Y si el BIC hace falta
> de verdad para un IBAN español. Con eso Jose decide y lo arrancamos después.»

## Lo que obliga

- Los pasos del alta son, en este orden: cuenta, documentos del centro, datos del menor, pedagógicos e idiomas,
  familia, tutor 1, tutor 2, salud y emergencias, servicios, gastos de gestión, SEPA y firma. Servicios, gastos y
  SEPA siguen saliendo solo cuando les toca, como hasta ahora.
- «Documentos del centro» sustituye a «Acuses»: sin la sección de privacidad (ya se aceptó al crear la cuenta), y el
  paso no sale si el niño no tiene ningún documento del centro.
- La pantalla del menor se parte en tres, con los campos que dice la lista. El idioma principal va con los
  pedagógicos («e idiomas») y el estado civil sale de la pantalla del tutor 1 y pasa a Familia.
- Salud y emergencias es una sola pantalla con los seis campos de la ficha médica y el acuse.
- Cada pantalla nueva mantiene lo del punto 7: «Siguiente» guarda lo que hay en ella, no avanza sin lo que el cierre
  exige de esa pantalla, señala el campo y un guardado que falla va a Sentry y se queda escrito.
- Para que cada pantalla pueda guardar solo lo suyo, la acción de la identidad del niño acepta una parte de los
  campos (la identidad, el idioma o los de la familia) y valida entera cada parte que llega. La base ya conserva lo
  que llega a NULL; no hay migración.
- El alta a medias de Jose tiene que poder seguir, y se mide.
- La lista de los .docx (punto 9) es un informe, no código.
