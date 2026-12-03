# 2026-12-03 · La puerta del acuse al entrar (opción B), en el PR 1; la constraint de la base, al PR 2

Decisión de Jose, literal:

«La B. La A deja un callejón sin salida —alguien se queda parado al aceptar y nadie puede
arreglarlo desde la app—, y eso es lo mismo que rechacé con la cuenta a medias: no acepto una
puerta cerrada sin llave. La C deja el camino abierto mientras.

La B cierra tres cosas con una sola pieza, y es solo código:

- el camino de acceptPendingInvitationCore, que hoy supone un acuse que puede no existir;
- la salida, porque quien le falte el acuse lo acepta al entrar;
- y el agujero del re-consentimiento, que es la misma pantalla el día que suba una versión. Ya
  tienes el guard que avisa cuando eso pase; con esto, además, habrá quien lo pida.

La constraint de la base al PR 2, como dices: es la única que cubre el panel y las
migraciones, que es por donde entró este caso.

Y con la B, la cuenta de la admin se resuelve sola: la primera vez que entre, la pantalla le
pedirá el acuse. No hay que quitarle el rol ni reinvitarla, así que esa pregunta para Jose
desaparece. Déjalo escrito así en la decisión.»

Lo que queda escrito, como pidió: la cuenta de la admin de CEI Ejemplo (alta 2026-10-19, por el panel de Supabase y la
migración `20261023120100`, sin acuse y sin haber entrado nunca) NO se toca: ni se le quita el rol ni se la reinvita.
La primera vez que entre, la puerta del acuse le pide términos y privacidad antes de dejarla pasar. La pregunta a Jose
sobre esa cuenta desaparece. (Corrección del mismo día: no «lleva desde octubre operando»; no ha entrado nunca.)

## Hecho

- La puerta: `src/proxy.ts` pide el acuse a toda cuenta con sesión antes que nada (también al superusuario, antes de
  `is_superadmin`), con `acusesQueFaltan` (`src/features/auth/lib/acuse-de-la-cuenta.ts`). Con la lectura caída, «no
  se ha podido leer». La página `/[locale]/aceptar-terminos` y la acción `aceptarTerminos` (la propia cuenta, con su
  sesión, solo lo que le falta y solo marcado) vuelven a la ruta a la que iba. Test: `src/__tests__/proxy-acuse.test.ts`.
- `acceptPendingInvitationCore` ya no supone el acuse: sin él no da el rol y dice `auth.invitation.errors.falta_acuse`.
  Tests: `accept-invitation.test.ts` («acceptPendingInvitationCore — el acuse de la cuenta») y, con sesiones reales,
  `src/test/rls/acuse-de-la-cuenta.rls.test.ts` (sin acuse no hay rol; sin marcar no se registra; nadie por ella; la
  salida: acepta en la puerta y la invitación entra).
- El guard: `src/test/guards/rol-con-acuse.test.ts` (cada fichero que da un rol registra o mira el acuse, o está en la
  lista con su motivo; B8 lo mira antes del rol; el proxy lo pide antes que nada). Qué NO cubre: el panel y las
  migraciones; eso es la constraint de la base, en el PR 2.
- `necesitaReconsentimiento` ya tiene quien lo llame: el día que suba una versión, esta misma puerta la pide (y el guard
  `version-de-consentimientos.test.ts` sigue rojo hasta que se cambie a propósito).
