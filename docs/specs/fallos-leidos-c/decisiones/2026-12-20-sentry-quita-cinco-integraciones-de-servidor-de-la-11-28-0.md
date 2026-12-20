# 2026-12-20 · Sentry quita cinco de las seis integraciones de servidor que trae la 11.28.0

Decisión del responsable, literal:

> «Las seis integraciones: quita las cinco de frameworks que no usamos —AwsLambdaWeb, Hono, Nitro, McpServer
> y ORPC— y deja Dedupe, que sí nos sirve. Razón: una integración que no entendemos es superficie que se
> engancha sola, y McpServer va justo del tipo de recolección que acabas de apagar en «mcp». Si alguna no se
> puede quitar sin romper nada, dilo con el motivo y se queda.»

## Lo que obliga

- `INTEGRACIONES_SERVIDOR_QUITADAS` (`src/shared/lib/sentry/opciones.ts`) suma `AwsLambdaWeb`, `Hono`,
  `Nitro`, `McpServer` y `ORPC`. `Dedupe` se queda.
- Si alguna no se puede quitar sin romper algo, se queda y se dice el motivo.
