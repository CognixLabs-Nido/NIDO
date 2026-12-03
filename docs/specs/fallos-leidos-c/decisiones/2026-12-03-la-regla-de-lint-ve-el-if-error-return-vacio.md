# 2026-12-03 · La regla nido/lectura-mira-el-error se extiende para ver el «if (error) return []»

Literal:

«Los 12 de (a) y (b) con el mismo molde. Y aquí está la palanca: no los arregles a mano.
La cabecera de nido/lectura-mira-el-error ya declara que no ve el «if (error) return []».
EXTIENDE la regla para que lo vea, y que el lint te señale los 12. Es exactamente lo que
hicimos con los 200: la regla cierra los de hoy y los que alguien escriba mañana.
Los 3 en que el helper devuelve null y el llamador pone ?? [] también los tiene que ver.»

## Hecho

`eslint-rules/lectura-mira-el-error.mjs`, formas 5 (el error convertido en vacío, «no» o «sí»; solo de LECTURAS: una escritura que contesta «no hecho» no se marca, medido) y 6 (el `null` de un helper convertido por quien lo llama, también el componente que con él no pinta nada; no cuenta si quien llama mira el `null`, medido: 5 sitios correctos). Casos en `src/test/lint/lectura-mira-el-error.test.ts`. Los 13 sitios que marcaba, cerrados en el mismo PR.
