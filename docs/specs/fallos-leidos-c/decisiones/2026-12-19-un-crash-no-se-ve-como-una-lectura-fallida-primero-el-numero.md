# 2026-12-19 · Un crash no puede verse como una lectura fallida: primero el número

Decisión del responsable, literal:

> «1 · Medido en producción: al cambiar de día en el pase, sale «No se ha podido leer esta página. No es que
> no haya nada: la lectura ha fallado.» Así que el TypeError no deja la pantalla en blanco, cae en el
> límite de error y sale ese cartel. Confirma el fallo, y descubre otro: el cartel dice que ha fallado
> una lectura cuando lo que ha fallado es el código. Eso manda a la profesora a reintentar algo que no
> se va a arreglar reintentando, y a nosotros nos esconde un crash entre los fallos de lectura.
> Mídeme cuántos sitios usan ese mismo cartel para cualquier fallo, no solo para una lectura, con el
> recuento exacto. Lo que no quiero es que un crash se vea igual que una base lenta. No lo arregles
> todavía: primero el número.»

## Lo que obliga

- La medida de Jose en producción se apunta en el #586 como confirmación del crash del pase rápido.
- Recuento exacto de los sitios que enseñan ese cartel ante cualquier fallo, no solo ante una lectura.
  No se arregla hasta tener el número.
