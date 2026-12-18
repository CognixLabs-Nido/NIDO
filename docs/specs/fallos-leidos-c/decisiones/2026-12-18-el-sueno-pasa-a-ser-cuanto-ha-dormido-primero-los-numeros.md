# 2026-12-18 · El sueño pasa a ser cuánto ha dormido; primero, los números

Decisión de Jose, transmitida por el usuario el 18-12-2026. Literal:

> «en la agenda diaria, el sueño se guarda hoy como hora de inicio, hora de fin y calidad (profundo,
> tranquilo, intermitente, nada). La decisión de Jose es que pase a ser CUÁNTO ha dormido, con estas
> cinco palabras exactas: nada · poco · media siesta · casi toda · toda.
> Mídeme, con un ensayo de solo lectura que acabe en RAISE EXCEPTION:
> · cuántas filas de sueño hay hoy en producción, y cuántas tienen hora de inicio o de fin puestas;
> · cuántas tienen calidad puesta, y con qué valores;
> · si esos datos salen en algún informe, export o PDF.
> No propongas todavía la migración. Primero los números.

> La siesta va con el punto 5, no con este.»

## Medido (18-12-2026)

Logs: `~/nido-logs/21/sueno/` (PREDICCIONES.md, RESULTADOS.md, control.log, medir.log, medir2.log).

- Control: un INSERT en la misma conexión falla con 25006.
- `suenos` en producción: 0 filas. Con hora de inicio: 0; con hora de fin: 0; con calidad: 0.
- Denominador: `ninos` 4; `agendas_diarias` 0; `comidas` 0; `biberones` 0; `deposiciones` 0.
  `audit_log` con `tabla = 'suenos'`: 0.
- Esquema vivo igual que el del repo: `hora_inicio` NOT NULL, `hora_fin` y `calidad` NULL; enum
  `profundo, tranquilo, intermitente, nada`.
- Dónde salen (leído del código): el export RGPD (`/[locale]/export/[tipo]/[id]`, ZIP con
  `datos.json` y `datos.html`) saca `hora_inicio`, `hora_fin`, `calidad` y `observaciones`
  (`src/features/export/lib/columnas-recolectar.ts`). Ningún informe de evolución lee `suenos`. Ningún
  PDF.
