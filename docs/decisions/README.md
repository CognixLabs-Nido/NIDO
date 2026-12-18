# Architecture Decision Records (ADR) — NIDO

Este directorio contiene los ADR (Architecture Decision Records) del proyecto. Cada ADR documenta una decisión arquitectónica concreta, con su contexto, las opciones consideradas, la decisión adoptada y sus consecuencias.

## Convenciones

- Formato: `ADR-XXXX-slug.md` con numeración correlativa de 4 dígitos.
- Plantilla: ver `_template.md`.
- Estados: `proposed`, `accepted`, `superseded`, `rejected`. Las decisiones derogadas se mantienen en disco con estado `superseded` y enlace cruzado al ADR que las reemplaza.
- Una decisión se considera "tomada" cuando el responsable de NIDO aprueba la spec o el PR asociado.

## Huecos intencionales en la numeración

La numeración avanza cronológicamente, pero hay dos huecos explícitos:

- **ADR-0017** y **ADR-0018**: estos dos slots se asignaron a decisiones de Fase 4.5 (menús semanales recurrentes con motor de cron y pre-generación masiva) que **se descartaron y nunca se mergearon**. La discusión completa y el código se quedaron en el PR #12 (cerrado sin merge) y el PR #13 (reversión del drift que dejaron en remote tras cerrar el #12). La Fase 4.5 se rehízo después con el modelo plantilla+menu_dia mucho más simple, documentado en ADR-0019, ADR-0020, ADR-0021 y ADR-0022.

  La numeración **no se compacta**: se mantiene continua y monótona para preservar el orden cronológico real de las decisiones aceptadas. Comprimir provocaría que los ADRs siguientes (0019+) cambiaran de número y rompería enlaces externos, commits y discusiones referenciadas.

  Si necesitas rescatar el contexto histórico de aquellas decisiones rechazadas:
  - PR #12 (cerrado sin merge) — diseño original de menús semanales recurrentes.
  - PR #13 (mergeado) — `chore(db): revert phase 4.5 drift left in remote after closed pr #12`.
  - ADR-0020 — modelo definitivo de menús (plantilla mensual + `menu_dia`).

## Índice rápido

| ADR  | Título                                                                    | Estado                                    |
| ---- | ------------------------------------------------------------------------- | ----------------------------------------- |
| 0001 | Auth by invitation only                                                   | accepted                                  |
| 0002 | RLS helpers in `public` schema                                            | accepted                                  |
| 0003 | Aulas: cohortes de años de nacimiento                                     | accepted                                  |
| 0004 | Cifrado de datos médicos con pgcrypto                                     | accepted                                  |
| 0005 | Matrículas históricas                                                     | accepted                                  |
| 0006 | Permisos granulares JSONB en vínculos                                     | accepted                                  |
| 0007 | RLS policy recursion avoidance                                            | accepted                                  |
| 0008 | Design system                                                             | accepted                                  |
| 0009 | Datos pedagógicos en tabla separada                                       | accepted                                  |
| 0010 | Logo del centro con URL relativa                                          | accepted                                  |
| 0011 | Ventana de edición: timezone Madrid hardcoded                             | accepted                                  |
| 0012 | Agenda en 5 tablas vs JSONB                                               | accepted                                  |
| 0013 | Ventana de edición = mismo día calendario                                 | accepted (deroga regla previa)            |
| 0014 | Componente "Pase de Lista" reutilizable                                   | accepted                                  |
| 0015 | Asistencia lazy (sin pre-creación de filas)                               | accepted                                  |
| 0016 | Día cerrado transversal en operativas                                     | accepted                                  |
| 0017 | _hueco intencional — ver arriba_                                          | n/a                                       |
| 0018 | _hueco intencional — ver arriba_                                          | n/a                                       |
| 0019 | Calendario laboral: default + excepciones                                 | accepted                                  |
| 0020 | Plantilla mensual de menú + menu_dia                                      | accepted                                  |
| 0021 | Extensión de `comidas` con `tipo_plato`                                   | superseded (por ADR-0067)                 |
| 0022 | Escala 1-5 reutilizando ENUM existente                                    | superseded (por ADR-0067)                 |
| 0023 | Modelo de mensajería con 5 tablas (F5)                                    | accepted                                  |
| 0024 | Participantes calculados dinámicamente (F5)                               | accepted                                  |
| 0025 | Push notifications fuera de F5 (F5.5 transversal)                         | accepted                                  |
| 0026 | Mensajería UI tipo WhatsApp con split-view por rol                        | accepted                                  |
| 0027 | Arquitectura de push con server actions + `web-push`                      | accepted                                  |
| 0028 | Manifest mínimo en F5.5 vs PWA completa en F11                            | accepted                                  |
| 0029 | Admin↔familia 1-por-(admin, tutor) con reapertura                         | superseded (2026-12-03, `20270225120000`) |
| 0030 | Timer reseteable admin↔familia vía trigger AFTER INSERT                   | accepted                                  |
| 0031 | Marcar erróneo limitado a 5 min, en RLS inline                            | accepted                                  |
| 0032 | ENUM `tipo_personal_aula` para personal de aula                           | accepted                                  |
| 0033 | Tabla `/admin/aulas` enriquecida                                          | accepted                                  |
| 0034 | Sustitución atómica de coordinadora en `profes_aulas`                     | accepted                                  |
| 0035 | Modelo de recordatorios bidireccionales (F6-A)                            | superseded (por ADR-0037)                 |
| 0036 | Completar recordatorio idempotente (F6)                                   | accepted                                  |
| 0037 | Modelo granular de destinatarios de recordatorios (F6-C)                  | accepted (supera a 0035)                  |
| 0038 | Modelo de eventos y confirmaciones de asistencia (F7)                     | accepted (D2 sustituida el 2026-11-17)    |
| 0039 | Agenda: citas con invitados nominales y RSVP (F7b)                        | accepted (AG-08 sustituida el 2026-12-16) |
| 0040 | Inicio «resumen de la semana» y Calendario Escolar único por rol          | accepted                                  |
| 0041 | Autorizaciones + firma digital (cierre F8)                                | accepted                                  |
| 0042 | Modelo de datos de informes de evolución (F9)                             | accepted                                  |
| 0043 | PDF del informe de evolución server-side con pdf-lib                      | accepted                                  |
| 0044 | Campaña de informes (F9-5)                                                | accepted                                  |
| 0045 | Storage (buckets, políticas, procesado) y blog del aula (F10)             | accepted                                  |
| 0046 | Cierre F10: consentimiento por RLS, histórico de familia, adjuntos y HEIC | accepted                                  |
| 0047 | Onboarding de personal reusando la invitación (F11-C)                     | accepted                                  |
| 0048 | Matrícula multicurso: `aulas_curso` y helpers por curso (F11-H)           | accepted                                  |
| 0049 | Altas con documentos: buckets, IBAN cifrado, cambios y purga (F11-G)      | accepted                                  |
| 0050 | Cuotas, recibos y remesas SEPA (F12-B)                                    | accepted (superado en parte por ADR-0052) |
| 0051 | La familia como unidad del modelo (serie F)                               | accepted                                  |
| 0052 | Recibos por familia, borrador → confirmado y cierre de mes reabrible      | accepted (supera en parte a 0050)         |
| 0053 | Postura de seguridad de la base de datos (auditoría de octubre de 2026)   | accepted                                  |
| 0054 | Consentimiento de imagen por niño como única fuente de verdad (serie IU)  | accepted                                  |
| 0055 | Suite RLS en BD efímera en la CI y la remota como red nocturna            | accepted                                  |
| 0056 | Seguimiento de errores con Sentry, región UE y sin datos personales       | accepted                                  |
| 0057 | Centro activo y punto único de contexto en la app                         | accepted                                  |
| 0058 | Una familia por adulto y por centro                                       | accepted                                  |
| 0059 | El olvido es por centro                                                   | accepted                                  |
| 0060 | Las notificaciones push van en el idioma de quien las recibe              | accepted                                  |
| 0061 | El superusuario                                                           | accepted                                  |
| 0062 | El panel de plataforma y el alta de centros (Multicentro, Fase 5)         | accepted                                  |
| 0063 | El plan de recibos: cerrar el circuito del cobro (F12-B, #399–#418)       | accepted                                  |
| 0064 | Los plazos de conservación (F11-B, punto 6, #435–#446)                    | accepted                                  |
| 0065 | Los mandatos SEPA solo se escriben por sus funciones (#481)               | accepted                                  |
| 0066 | Un DEFAULT no afirma un hecho que nadie ha comprobado                     | accepted                                  |
| 0067 | Una escala por momento de comida y una siesta por día                     | accepted                                  |
