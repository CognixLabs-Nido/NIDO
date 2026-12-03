# 2026-12-03 · El orden de despliegue del PR 2: la app primero, la migración justo después

Decisión del responsable, literal (2026-12-03):

«2 · Orden de despliegue: la app primero y la migración justo después, como recomiendas. Es decir, Jose mergea, espera el despliegue, y entonces aplica. Así en el intervalo solo fallan dos cosas y las dos avisando, en vez de cinco. Escríbelo en el PR para que quede el orden.»

## El orden

1. Jose mergea el PR #572.
2. Espera a que termine el despliegue de la app en Vercel.
3. Aplica `20270226120000_fix_lo_que_queda_censo_c.sql` (el `cat` del fichero commiteado).

## Lo que falla en el intervalo (app nueva, base vieja)

- Resolver un desborde de beca (la app llama a `resolver_desborde_beca`, que aún no existe): error a la vista.
- El export de un tutor sin permiso médico (la app distingue por el 42501, que la base vieja aún no da): el export
  no sale y lo dice, en vez de salir con la nota.

## Corrección mía, al escribirlo (2026-12-03)

Al repasarlo para el PR salió una tercera, que no estaba en la cuenta que le di al responsable: el panel
`/plataforma` lee `avisos_plataforma`, que aún no existe, y dice «no se pudo leer los avisos» (no «no hay»); y un
aviso que salte en el intervalo (`avisarPlataforma`) no llega a la tabla: queda solo en Sentry, como hasta hoy. Las
tres, a la vista; ninguna guarda nada mal. El orden no cambia.

## Hecho

El orden quedó escrito en el cuerpo del #572. El #572 está mergeado (1cfc2ae5, 2026-12-03) y `20270226120000`
aplicada: consta en producción, verificado en solo lectura el 2026-12-03. El registro de migraciones no guarda la
hora, así que el intervalo entre el despliegue y la migración no se puede comprobar desde la base.
