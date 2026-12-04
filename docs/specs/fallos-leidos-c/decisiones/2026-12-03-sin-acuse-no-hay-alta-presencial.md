# 2026-12-03 · Sin términos ni privacidad registrados no hay alta presencial (crearTutorDirecto)

Decisión de Jose, literal:

«2 · La A, y sí, la doy por compatible con la regla del 25-11. La regla de Jose era no decirle
«no se guardó» cuando sí se guardó. Aquí el alta NO se ha creado: lo que queda es una cuenta
sin roles, que es el mismo estado que ya deja hoy un fallo al crear la familia y que el
reintento de Dirección cubre. Así que no hay contradicción.
Y la razón de fondo: sin términos ni privacidad registrados no hay base legal para tratar los
datos de esa familia. Un alta completa sin acuse es un incumplimiento, y el otro camino de
alta ya lo hace bien: lo que estamos haciendo es igualarlos.
En el mismo PR borra el comentario que dice «el tutor re-consiente al entrar». Es falso y
tenerlo escrito es peor que no tenerlo.»

La A era: si `registrar_consentimiento` falla, `crearTutorDirecto` para ANTES de la RPC que crea la familia, Dirección
ve que el consentimiento no se registró, y su reintento reutiliza la cuenta sin roles (`stub`; `cuenta_ha_operado`
mira roles y superusuario, no consentimientos) y los vuelve a registrar. Coste medido: `registrar_consentimiento`
inserta siempre, así que un fallo parcial (términos sí, privacidad no) deja términos dos veces en el histórico.

## Hecho

`src/features/auth/lib/crear-tutor-directo.ts`: el fallo devuelve `auth.invitation.errors.consentimiento_no_registrado`
(es/va/en) y no `ok`; borrados los dos comentarios que decían que el tutor re-consiente al entrar (la cabecera y el
paso 2). Tests en `src/features/auth/lib/__tests__/crear-tutor-directo.test.ts`: «control: los dos entran y el alta
sigue», «si %s no entra, no hay alta: lo dice y no devuelve la cuenta» (términos y privacidad) y «el reintento
reutiliza la cuenta y los registra».
