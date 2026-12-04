# 2026-12-02 · Visto bueno al PR del nombre de la cuenta invitada (orden y condiciones)

**Fecha:** 2026-12-02 · **Decide:** el usuario · **Estado:** Hecho (#569)

## Literal

«Visto bueno al PR del nombre de la cuenta invitada, con este orden y estas condiciones.

Va justo detrás del #568 y DELANTE de la correspondencia, porque es el único de todos los
que llevamos hoy que está roto ahora mismo y que Jose ve en su pantalla: 6 de 10 cuentas
muestran el trozo del correo. Los demás son latentes.

Antes de escribirlo, dos medidas:

- En qué pantallas sale ese trozo del correo. Lo marcaste como no comprobado y es lo que
  decide el tamaño.
- Que los 6 nombres estén en los metadatos de Auth. Si alguno no está, esa fila se queda
  como está y lo dices: no se inventa un nombre ni se deja a medias.

Controles: positivo, las cuentas con nombre correcto no se tocan; negativo, una cuenta sin
metadatos no se cambia. Y el arreglo del código tiene que impedir que vuelva a pasar en la
siguiente invitación, con una profe nueva invitada sin cuenta como control.»

## Sobre qué se da

El diseño propuesto el mismo día: el nombre de la invitación va a los metadatos del stub (origen); al aceptar, el
nombre tecleado se copia a `usuarios`; la migración corrige solo donde el nombre es el trozo del email y hay nombre en
los metadatos; controles positivo, negativo, profe nueva sin cuenta y tutora que firma con su nombre real.
Las dos medidas: hechas antes del visto bueno (`~/nido-logs/20/nombre-invitada/MEDIDA.md`).

## Hecho

Cerrada por el #569 (c888f884, mergeado el 2026-12-02), con la migración `20270224120000`, aplicada (consta en
producción). Fue justo detrás del #568 (05df4285, también del 2026-12-02) y delante de la correspondencia (#570, del
2026-12-03).

Medido en producción el 2026-12-03, en solo lectura y sin sacar nombres ni correos: de 10 cuentas, solo una lleva
como nombre el trozo de delante de la arroba. Es la excepción decidida: no tiene nombre en los metadatos ni rol vivo,
y por eso no se toca.
