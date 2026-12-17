# 2026-12-17 · Sube fix/profe-familias (A rojo, luego B) y cuenta los casts que apagan al typecheck

Literal (decisión pasada por el usuario el 2026-12-17):

«1 · Sí: sube fix/profe-familias y abre el PR contra main. Primero solo el commit A, esperas su
rojo en la CI —que es el control negativo— y después el B. Bien hecho partirlo así.
Y de lo que cuentas, lo que más me importa es por qué no lo vio nadie: la página forzaba el
tipo con un cast, así que el typecheck no podía avisar, y ningún test ejecutaba esa lectura.
Eso no es de esta pantalla, es un patrón. Dime cuántos sitios más fuerzan el tipo de una
lectura con un cast así; si son pocos, se quitan en este PR, y si son muchos, me das el número
y decidimos. Un cast que apaga al typecheck es una defensa desactivada a mano.»

## Hecho

- PR #576: el commit A (el test y la lectura rota) dio su rojo en la CI, el que se esperaba: el
  typecheck (TS2339 en `aulas-del-nino.ts:27`) y el test «la ficha: el aula de K1 sale por su nombre»,
  en su segundo aserto, con «Could not find a relationship between 'matriculas' and 'aulas'». El
  aserto de premisa pasó. El commit B lo arregló (`aulas_curso(aulas(nombre))`, sin cast): 9 de 9
  checks en verde. Mergeado el 2026-12-17 (e73d0fc3).
- Los casts: 20 dobles casts (`as unknown as`) sobre lecturas, en 17 ficheros (el `as T` simple sí
  avisa). El usuario los llevó a un PR propio con su guard, porque son otro trabajo con otra red:
  `2026-12-17-los-20-dobles-casts-van-en-su-pr-y-lo-cierra-el-guard.md`.
