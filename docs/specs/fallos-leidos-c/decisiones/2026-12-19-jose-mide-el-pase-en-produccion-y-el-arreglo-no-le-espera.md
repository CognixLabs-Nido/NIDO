# 2026-12-19 · Jose mide el pase rápido en producción; el arreglo no espera a su respuesta

Decisión del responsable, literal:

> «Jose lo mide él, opción (a): entra como profesora, abre el pase rápido y cambia de día. Nada de crear
> cuentas en producción ni de pedir accesos para esto.
> Pero no esperes a su respuesta para arreglar. Ya tienes bastante: los dos ficheros son idénticos byte a
> byte en producción y en la rama, y un build de producción con ese código cae con el TypeError. Arregla
> PESTANAS_PASE ya, sube, y que el job mida el menú dentro del pase. Cuando Jose conteste, lo apuntas como
> confirmación en el PR.»

## Lo que obliga

- Nada de cuentas sintéticas en producción ni de accesos a los registros de Vercel para esto.
- `PESTANAS_PASE` y `PestanaPase` salen de `PaseRapidoCliente.tsx` a `lib/pestanas-pase.ts`. Se sube y el job
  «Pantallas (app real)» mide el menú dentro del pase.
- Lo que conteste Jose se apunta en el PR como confirmación.
