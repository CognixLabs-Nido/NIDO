# 2026-12-20 · El simulacro como check: las sondas fuera de `src/app`, copiadas solo en el build de la CI

Decisión del responsable, literal:

> «A, y por una razón concreta: con B, producción acaba llevando una página que revienta a propósito protegida
> solo por una variable de entorno, y esta semana hemos visto que las variables de Vercel no las vigila nadie
> —allí no había ni siquiera la de Sentry—. Una variable mal puesta sería una página rota en abierto. Con A eso
> no puede pasar, y el precio, dos rutas de más en el build de la CI, no es precio.
>
> Sí a la rama mut/sentry-simulacro para probarlo antes, y la borras al acabar, como la otra.
>
> El resto como lo planteas: los filtros por rutas, V0 y V2 con las dos sondas, V1 fuera, el control negativo
> por mutación en el propio PR y la declaración en listo.py desde el primer commit.»

## Lo que obliga

- Las sondas (render de servidor y route handler) viven en `scripts/ci/`, no en `src/app`; el workflow las copia
  a `src/app` antes del build. Producción no las tiene nunca, ni detrás de una variable.
- El check corre solo si el PR toca `package.json`, `package-lock.json`, `next.config.*`, `instrumentation*.ts`,
  `sentry.*.config.ts` o `src/shared/lib/sentry/**`.
- Afirma V0 (sin congelar, llega) y V2 (congelando: `waitUntil` ≥ 1, llega antes de congelar, una sola vez), con
  las dos sondas. V1 (SDK 11.1.0) fuera.
- Control negativo por mutación en el propio PR, con su rojo enseñado.
- Declarado en `scripts/listo.py` desde el primer commit.
- Probado antes en la rama `mut/sentry-simulacro`, que se borra al acabar, igual que `mut/sentry-receptor`.
