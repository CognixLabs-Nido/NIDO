# 2026-12-17 · El «Hecho» va al PR de Cohorte, y antes, en ese mismo PR, el correo del olvido que no sale sin rastro

Literal (decisión pasada por el usuario el 2026-12-17, en respuesta a «¿Lo dejo para el PR de
Cohorte y «Parte de servicios», o lo subo ya a la rama del #578 aunque cueste otra vuelta de CI?»):

«El «Hecho» (e97cfca1) va al PR siguiente, primer commit. Ese PR es el de Cohorte y «Parte de
servicios», así que ya tiene destino y no se queda colgando otra vez.

Dos cosas de lo que has medido, para que queden escritas:

· «La tarjeta de la agenda de la profesora se rompía con un error» con un niño sin apellido. Eso
no era cosmético: era una pantalla caída. Que el PR lo diga con esas palabras, no como «un
null impreso más».
· La regla de lint reconocía una lectura por la forma de la cadena. Por eso se le escaparon 7 y
por eso el censo C no estaba cerrado del todo. Escribe en el PR qué reconoce ahora la regla
(helper, variable, ternario) y qué sigue sin reconocer, si queda algo. Si la regla tiene otro
punto ciego, prefiero saberlo ahora que descubrirlo con el PR 600.

Y antes de Cohorte, en ese mismo PR: olvido/lib/avisar.ts:93. Un correo del derecho al olvido
que deja de enviarse sin dejar rastro si falla una lectura es la forma (3) —la acción que no
ocurre y nadie se entera— y el olvido lo dimos por cerrado en el #568. Mídelo: qué correo es,
quién debería recibirlo, qué queda escrito hoy cuando no sale, y si hay más sitios de esa misma
forma en src/, con el recuento exacto. Ciérralos.

Después sí: Cohorte fuera de las dos pantallas de la profesora y renombrado a «Años de
nacimiento» en los tres idiomas en Dirección, y el nombre único «Parte de servicios» en las 24
claves más la del export, con el barrido de la regla 12. La URL /servicios se queda como está.»

Nota del momento: el PR #578 ya estaba mergeado (60b87f90, 2026-12-17T10:25:11Z) cuando llegó
esta decisión; «el PR» de los dos apuntes es el #578 (su cuerpo se edita) y lo que se mide de
nuevo va al PR siguiente.

## Hecho (2026-12-17, salvo lo último)

- El «Hecho» de las dos decisiones del #578 (e97cfca1) entró como PRIMER commit del PR #579 (`2543171c`), no en
  el de Cohorte: la rama se partió después (decisión del sign-out), y Cohorte salió de ella. Está en main (`bfff09a1`).
- Cuerpo del #578 editado tras su merge: «Una pantalla caída, no un «null» impreso más» (el TypeError, medido; la
  caída de las dos pantallas a `teacher/error.tsx`, deducida, «sin medir en la app»), y la sección «Qué reconoce la
  regla y qué sigue sin reconocer» (con los 168 `getUser`, corregido desde 165).
- avisar.ts:93, medido con el código viejo (O1/O2, `avisar-cuenta-caida.test.ts` sobre `e2317ed2`): el correo del
  olvido a la familia; lo reciben los `olvido_destinatarios`; con una cuenta de Auth sin leer salía 1 de 2 y Sentry
  no recibía NADA, y la purga seguía. Forma (3) en src/, exacta: 6 (y 3 fuera, con su motivo). Cerrados en el #579:
  avisar.ts (`49ad6297`), los otros 5 con Sentry y su marca y la regla que ve Auth (`fbe9fcdf`), sign-out con la
  opción A (`439a47a7`).
- CI del PR #579 en `439a47a7`: 9/9 verde, `scripts/listo.sh 579` → LISTO. Mergeado 2026-12-17T11:27:03Z (`bfff09a1`).
- PENDIENTE, en el PR siguiente: Cohorte y «Parte de servicios».
