# 2026-12-20 · `listo.sh` usa el `listo.py` de la rama cuando el de main no conoce un check

Decisión del responsable, literal:

> «Segunda vez que a Jose le sale NO VERIFICADO por un check nuevo que el listo.py de main todavía no conoce, y
> ha tenido que hacer el apaño de traerse el listo.py de la rama. Eso va a pasar cada vez que añadas un
> workflow.
>
> Arréglalo en el PR de las 59, con el guard de los checks declarados «sin tests»: que listo.sh use el listo.py
> de la rama del PR cuando el de main no conozca algún check, y que diga en pantalla que lo está haciendo y en
> qué se diferencian. Así Jose no tiene que saberse el apaño, y queda a la vista que el PR se está juzgando con
> su propio verificador, que es justo lo que el guard nuevo vigila.»

## Lo que obliga

- En el PR de las 59, junto al guard de los checks declarados «sin tests».
- Si el `listo.py` de main no conoce algún check del PR, `listo.sh` juzga el PR con el `listo.py` de la rama del
  PR, sin que Jose tenga que traérselo a mano.
- Lo dice en pantalla: que está usando el verificador de la rama y en qué se diferencia del de main.
