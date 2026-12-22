# NIDO

**Agenda escolar (PWA) para escuelas infantiles 0-3 años.** Trilingüe (es/en/va). Construida en abierto.

Un solo centro hoy, «CEI Ejemplo» (centro de ejemplo; antes ANAIA, con el mismo UUID), arquitectura preparada para multi-centro. Roles: admin (una por centro), directora, profe, tutor legal, autorizado.

## Comandos

| Tarea                     | Comando                               |
| ------------------------- | ------------------------------------- |
| Arrancar dev server       | `npm run dev`                         |
| Build producción          | `npm run build`                       |
| Test unit/integration     | `npm test`                            |
| Test E2E                  | `npm run test:e2e`                    |
| Typecheck                 | `npm run typecheck`                   |
| Lint                      | `npm run lint`                        |
| Format                    | `npm run format`                      |
| Migración Supabase nueva  | `npx supabase migration new <nombre>` |
| Aplicar migraciones local | `npx supabase db reset`               |
| Regenerar tipos TS        | `npm run db:types`                    |

## Stack

Next.js 16 App Router · TypeScript strict · React 19 · Tailwind 4 · shadcn/ui · Supabase (Postgres + Auth + Storage + Realtime) · TanStack Query · React Hook Form + Zod · next-intl · Vitest + Playwright · Sentry (errores, región UE, sin datos personales — ADR-0056).

## Reglas operativas (no negociables)

**1. Spec antes de código.** Antes de implementar cualquier feature, escribes `/docs/specs/[feature].md` siguiendo `/docs/specs/_template.md`. Esperas aprobación del responsable. Solo entonces tocas código.

**2. Branch por feature, PR obligatorio.** Nomenclatura: `feat/`, `fix/`, `chore/`, `docs/`, `refactor/`, `test/`. Conventional Commits. Squash merge a main. Nunca push directo a main.

**3. Tests obligatorios en lógica crítica.** Auth, permisos, RLS, validaciones, audit log. Tests de aislamiento entre aulas y familias. Sin estos tests pasando, la feature no está hecha.

**4. ADR al final de cada fase o decisión arquitectónica importante.** En `/docs/decisions/ADR-XXXX-[slug].md` siguiendo `/docs/decisions/_template.md`.

**5. Una fase a la vez, secuencial.** Ver `/docs/specs/scope-ola-1.md` para las fases. No paralelizar. No avanzar sin que la anterior esté mergeada y desplegada.

**6. Repo público, cero datos privados en código.** Fixtures con nombres ficticios reconocibles ("Niño Demo 1", "Profe Pruebas"). Secrets solo en `.env.local`. Pre-commit hook escanea secretos.

**7. Trilingüe desde día 1.** Todo string visible al usuario está en es/en/va. ESLint bloquea hardcoded strings en JSX.

**8. Stop and ask.** Ante duda en arquitectura, RGPD, modelo de datos o decisiones de producto: pregunta al responsable antes de actuar.

**9. Verificación de cuentas antes de usar herramientas externas.** Antes de cada uso inicial en una sesión de `gh`, `vercel`, `supabase` u otra CLI con autenticación, ejecuta el comando de status (`gh auth status`, `vercel whoami`, etc.) y verifica que apunta a la cuenta correcta (`CognixLabs-Nido` para gh, etc.). Si no, párate y avisa.

**10. Credenciales solo desde `.env.local` o equivalente.** Las credenciales de la app (claves API, tokens) viven exclusivamente en `.env.local` (gitignored) o en variables de entorno de Vercel para producción. Si te falta una variable, pídela al responsable. **Cero hardcoded credentials** en código bajo cualquier circunstancia.

**11. Cuándo pedir intervención del usuario.** Claude Code procede de forma autónoma en operaciones rutinarias del flujo (navegación, lectura, edición de archivos según plan acordado, comandos pre-aprobados en `.claude/settings.json`). Se detiene a pedir confirmación al usuario únicamente en estos momentos:

- **Finalización de un Checkpoint** (A/B/etc.) o de una fase completa, reportando estado.
- **Decisión de producto no cerrada en la spec** (alternativas con trade-offs que el usuario debe evaluar).
- **Error o ambigüedad que requiera contexto** que el agente no tiene (instrucciones contradictorias, dato faltante).
- **Cambio de scope respecto a lo aprobado** en el Checkpoint vigente.
- **Operación destructiva sobre datos productivos** (migraciones SQL, drops, reset de tablas).

Para todo lo demás (`cd`, `git status`, `npm test`, ediciones según plan, etc.), procede sin pedir confirmación. La lista exhaustiva de comandos pre-aprobados está en `.claude/settings.json`.

**Lección de origen**: F5B fatiga de aprobación durante #34-#36, donde cada `cd`, `cat` o `gh pr view` interrumpía el flujo. Formalizada tras conversación con el usuario el 2026-05-30.

**12. Revocar una decisión incluye barrer todo lo que la afirma, en el mismo PR.** Cuando un PR revoca o sustituye una decisión del responsable, el barrido no es un paso aparte: código, tests (también sus nombres), comentarios, catálogos, specs y ADRs que la afirmen se cambian en ese mismo PR, o se marcan «sustituida el AAAA-MM-DD por …». Se busca la frase de la decisión y sus paráfrasis en `src`, `supabase/migrations`, `docs/specs`, `docs/decisions` y `docs/architecture`, y la descripción del PR dice dónde se buscó y qué se cambió. Un PR que revoca sin barrer no está terminado. _Norma del responsable del 2026-11-02, tras dos casos: el comentario «FRST diferida» en #461 y, en #473, un test que seguía afirmando «del tutor, solo teléfono y email» y puso roja la CI._

**13. Un test afirma su propia premisa antes de medir.** Todo test que se monta su precondición (quién es quién, en qué aula está, qué rol tiene, qué fixture existe, qué flag o huso rige) la afirma en su **primer aserto**, antes de lo que mide, y ese aserto tiene que poder fallar. Vale sobre todo para los tests de «X **no** puede»: un 0 o un rechazo dicen algo solo si X es de verdad quien la regla excluye; si no, el test mide la nada y lo parece todo. Se comprueba con la mutación de la regla: si al quitarla el test sigue verde, la premisa era falsa. _Norma del responsable del 2026-11-05, tras el quinto caso: en #499 la mutación que dejaba leer a la profe salió verde porque la profe no era del aula de Lucía; el test ahora afirma primero `es_profe_de_nino = true`, y con la mutación se pone rojo._

**14. De un test en rojo solo se afirma lo que llegó a correr.** Un test se para en el primer aserto que falla, y lo que viene detrás no se ejecuta: no dice nada, ni bueno ni malo. Al citar un rojo (en un PR, en un control negativo, en un informe) se nombra el aserto que falló y lo que recibió, **leído del log**, y nada de lo que el test comprueba después. Lo que se deduzca de ese rojo se escribe como deducción, y lo que no se ha medido, «sin medir», con esas palabras. Los `expect.soft` no paran el test: de esos sí corre lo de después, y el log lo dice. _Norma del responsable del 2026-11-06, tras #510: en la mutación M2 escribí «no se firma nada», y el aserto que contaba las firmas iba detrás del que falló y no llegó a correr._

## Verificaciones antes de abrir un PR

Tras implementar y antes de abrir el PR, deben pasar en local:

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest run
npm run build       # next build — obligatorio (ver regla abajo)
```

No basta con "ya lo correrá la CI / Vercel": `npm run build` debe ejecutarse y salir con **exit 0** localmente antes de abrir el PR.

### Regla: `npm run build` obligatorio en PRs que toquen archivos `'use server'`

Para cualquier PR que **añada, modifique o renombre** archivos con la directiva `'use server'` en la primera línea (en este repo: todos los `src/features/**/actions/*.ts`, y cualquier otro archivo que lleve la directiva), **DEBE** ejecutarse `npm run build` en local antes de abrir el PR. Este check es **obligatorio**, no opcional.

**Razón**: Vitest carga los módulos como JS normal y **no** enforza la regla de Next.js 16 _"a 'use server' file can only export async functions"_. El `typecheck` tampoco la captura: el tipo del export puede ser válido pero el bundler lo rechaza en runtime (p. ej. `export const VENTANA_ANULACION_MS = 5 * 60 * 1000` junto a server actions). Solo el bundler de Next.js o el runtime real la detectan.

**Síntoma típico cuando falla**: en los logs de Vercel tras deploy aparece
`Error: A "use server" file can only export async functions, found <tipo>.`

**Cómo verificar**: tras los pre-PR habituales (`npm run typecheck`, `npm test`), correr `npm run build` y confirmar **exit 0**.

> ⚠️ **Matiz de rutas dynamic**: en rutas `ƒ (dynamic)` el chunk no se evalúa durante `Generating static pages`, así que `npm run build` puede pasar en local y el error solo aparecer en `npm run start` o en el primer request de Vercel. Si el PR toca `'use server'` en una ruta dynamic (p. ej. `/messages/*`), además del build haz un smoke con `npm run start` y carga la ruta afectada.

> **Lección [PR #30](https://github.com/CognixLabs-Nido/NIDO/pull/30)** (mergeado 2026-05-29): el bug entró en el PR #25 (F5.6-B) — `export const VENTANA_ANULACION_MS` top-level en `marcar-mensaje-erroneo.ts` y `marcar-anuncio-erroneo.ts` (ambos `'use server'`). Vitest no lo detectó y, al ser `/messages/*` rutas dynamic, el build local tampoco saltó; llegó a producción y rompió la mensajería hasta el hotfix. Ver el body del PR #30 (y `docs/specs/phase-5b-*.md`) para el caso real.

### Regla: guardas de equivalencia en migraciones que se aplican por SQL Editor

El SQL Editor de Supabase **reescribe los cuerpos de función** al aplicar: guarda los saltos como CRLF en vez de LF y, a veces, se come comentarios `--` dentro del cuerpo. Una guarda que compare el md5 de `prosrc` byte a byte pasa en el ensayo (Management API, LF) y **salta al aplicar por SQL Editor**.

Toda guarda de equivalencia por md5 en una migración **DEBE normalizar y comparar lógica, no bytes**: quitar `\r`, quitar comentarios `--` hasta fin de línea y colapsar espacios. El md5 esperado se calcula **con esa misma expresión en Postgres** (sobre el cuerpo vivo y sobre el del fichero; deben coincidir), no fuera. El ensayo tiene que cubrir la vía real (migración con CRLF y algún comentario quitado) e incluir controles negativos: un cambio de lógica ficticio debe hacer saltar la guarda.

> **Lección [PR #304](https://github.com/CognixLabs-Nido/NIDO/pull/304)** (2026-10-04): la guarda posterior de `20261004120000` pasó en el ensayo y saltó al aplicarla por SQL Editor. Abortó entera (no se aplicó nada); se rehízo con guardas normalizadas.

### Regla: ningún ensayo de volumen contra producción

Las mediciones con volumen (miles de filas o más) van en la **BD efímera del CI** (`supabase start`, como `rls-local.yml`), nunca en producción. En producción solo ensayos pequeños, de unas decenas de filas, con rollback.

**Razón**: un rollback deshace los datos pero **no devuelve el espacio**: las filas muertas siguen en el fichero hasta un `VACUUM FULL`. El proyecto está en el plan gratuito de Supabase, donde la base pasa a **solo lectura al llegar a 500 MB de tamaño de base** (no de disco), y entonces la app se queda sin escrituras.

> **Lección (2026-10-28)**: seis ensayos de unas 370 000 filas en `audit_log`, cada uno con rollback, dejaron la base en 724 MB y en solo lectura. Se recuperó con `VACUUM FULL public.audit_log` por psql a través del session pooler (el SQL Editor no deja), de 615 MB a 97 MB. Si un ensayo en producción escribe algo más que unas filas, mira `pg_database_size` antes y después.

## Convenciones rápidas

- **Archivos**: PascalCase para componentes React (`AgendaForm.tsx`), kebab-case para el resto (`format-date.ts`).
- **Carpetas y rutas**: kebab-case.
- **BD**: tablas plural snake_case, columnas snake_case.
- **Variables y funciones**: camelCase. Constantes: UPPER_SNAKE_CASE.
- **TypeScript**: strict, sin `any`, sin excepciones.
- **Zod schemas como fuente de verdad de tipos**: `type X = z.infer<typeof XSchema>`.
- **Server Components por defecto.** Client Components solo cuando sea imprescindible.
- **Server Actions para mutaciones**, no API routes (salvo webhooks externos).
- **`useEffect` con fetch prohibido.** Server Components o TanStack Query.
- **Patrón Result en Server Actions**: `{ success: true, data } | { success: false, error }`. Nunca `throw` visible al cliente.
- **`console.log` prohibido en producción.** Logger compartido en `src/shared/lib/logger.ts`.
- **Imports ordenados**: external → `@/...` → relative. `eslint-plugin-import` lo enforza.
- **Specs y comentarios en español. Código (nombres, tipos) en inglés.**

Detalle completo en `@./docs/conventions.md`.

## Modelo de datos (89 tablas)

- **Core (14)**: centros, cursos_academicos, aulas, aulas_curso, usuarios, roles_usuario, ninos, info_medica_emergencia, datos_pedagogicos_nino, matriculas, vinculos_familiares, profes_aulas, familias, familia_tutores.
- **Operativo (29)**: agendas_diarias, comidas, biberones, suenos, deposiciones, asistencias, ausencias, dias_centro, plantillas_menu_mensual, menu_dia, conversaciones, mensajes, lectura_conversacion, anuncios, lectura_anuncio, recordatorios, eventos, confirmaciones_evento, citas, cita_invitados, autorizaciones, firmas_autorizacion, administraciones_medicacion, plantillas_informe, informes_evolucion, campanas_informe, publicaciones, media, media_etiquetas.
- **Transversal (8)**: audit_log, consentimientos, invitaciones, auth_attempts, push_subscriptions, preferencias_usuario, platform_admins, avisos_plataforma.
- **Altas y admisiones (13)**: lista_espera, acuses_alta, cambios_pendientes, rollover_finaliza, documentos_centro, documentos_centro_versiones, firmas_documentos_centro, peticion_servicio, gastos_gestion_curso, gastos_gestion, firmas_ficha, refirmas_ficha, plantillas_fondo.
- **Cobros (17)**: conceptos_cobro, tarifa_concepto_anio, asignacion_concepto, beca_comedor_elegibilidad, beca_comedor_tramo, beca_comedor_desborde, beca_comedor_transferencia, parte_servicio_diario, metodo_pago_familia, mandatos_sepa, recibos, lineas_recibo, cierre_mensual, remesas, recibos_remesa, remesa_ficheros, remesa_fichero_adeudos.
- **RGPD (8)**: olvido_solicitudes, export_log, retencion_ejecuciones, retencion_pasadas, lecturas_ficha_medica, accesos_datos_bloqueados, retenciones, lecturas_mandato_sepa.

`notificaciones_push` sigue diferida y no existe.

Reglas obligatorias del modelo:

- UUIDs en todas las PKs.
- Soft delete (`deleted_at`) en entidades sensibles. RLS filtra por defecto.
- `centro_id` redundante en tablas operativas para que RLS sea queries simples.
- Triggers de Postgres para audit log automático en tablas auditadas.
- `audit_log` append-only (RLS bloquea UPDATE/DELETE; solo lo tocan las purgas y los plazos del servidor, `20261129120000`).
- Timestamps siempre `timestamptz`.
- Cifrado a nivel columna con pgcrypto en los seis campos de `info_medica_emergencia` (`20261123120000`).

Detalle completo en `@./docs/architecture/data-model.md`.

## Roles y permisos

6 roles: `admin`, `directora`, `profe`, `tutor_legal`, `autorizado`, `service`. `es_admin` es Dirección (admin o directora); lo exclusivo de la admin pasa por `privado.es_responsable`.

Funciones helper Postgres (en schema `public.*`, no `auth.*` — Supabase Cloud lo exige, ver ADR-0002):

- `public.es_admin(centro_id)`, `public.es_profe_de_aula(aula_id)`, `public.es_tutor_de(nino_id)`, `public.tiene_permiso_sobre(nino_id, permiso)`, `public.pertenece_a_centro(centro_id)`.

Default DENY ALL. Service role bypass para Edge Functions, nunca expuesto al cliente.

Ventana de tiempo (Fase 3 y Fase 4, ADR-0013 + ADR-0016 transversal): profe / admin editan **agenda y asistencia** solo durante el **mismo día calendario hora `Europe/Madrid`** (helper `public.dentro_de_ventana_edicion(fecha)`). A las 00:00 hora Madrid del día siguiente, el día anterior queda **read-only para todos** los roles (incluido admin) por RLS. Correcciones de histórico solo vía SQL con `service_role` (queda en `audit_log`). DELETE bloqueado a todos por default DENY — eventos erróneos se marcan con UPDATE `observaciones = '[anulado] '...` (agenda) o `descripcion = '[cancelada] '...` (ausencias). Las ausencias futuras siguen una regla análoga con `public.hoy_madrid()`: tutor solo puede reportar/editar `fecha_inicio >= hoy`. Esta regla **deroga** la anterior ("hasta 06:00 día siguiente, admin edita histórico"). Ver ADR-0011 (huso Madrid), ADR-0013 (mismo día agenda), ADR-0015 (asistencia lazy) y ADR-0016 (día cerrado transversal).

Tests RLS obligatorios por categoría de tabla.

Detalle completo en `@./docs/architecture/rls-policies.md`.

## Plan de implementación

Fases secuenciales. Cada fase termina con producción actualizada, ADR escrito, y entrada en `/docs/journey/progress.md`.

| #    | Fase                                             | Estado      |
| ---- | ------------------------------------------------ | ----------- |
| 0    | Fundaciones                                      | ✅ Cerrada  |
| 1    | Identidad y acceso                               | ✅ Cerrada  |
| 2    | Entidades core + RLS + audit log                 | ✅ Cerrada  |
| 3    | Agenda diaria + bienestar (B, D)                 | ✅ Cerrada  |
| 4    | Asistencia + ausencias                           | ✅ Cerrada  |
| 4.5a | Calendario laboral del centro                    | ✅ Cerrada  |
| 4.5b | Menú mensual + pase de lista comida              | ✅ Cerrada  |
| 5    | Mensajería (+ 5.5 push, 5.6 admin↔familia)       | ✅ Cerrada  |
| 6    | Recordatorios bidireccionales (E)                | ✅ Cerrada  |
| 7    | Calendario y eventos (+ 7b agenda de citas)      | ✅ Cerrada  |
| 8    | Autorizaciones + firma digital                   | ✅ Cerrada  |
| 9    | Informes de evolución                            | ✅ Cerrada  |
| 10   | Fotos y publicaciones                            | ✅ Cerrada  |
| 11   | Pulido final + producción                        | 🔶 En curso |
| 12   | Funcionalidad pendiente post-F11 (F12-B cerrada) | 🔶 En curso |

Detalle completo en `@./docs/specs/scope-ola-1.md`.

## Reglas críticas (RGPD, seguridad)

- **Nunca commitear secretos.** Pre-commit hook escanea patrones comunes.
- **Nunca usar `console.log` o logger en producción con datos personales.**
- **Validación server-side Zod siempre.** Nunca confiar solo en validación cliente.
- **`info_medica_emergencia` con cifrado a nivel columna.** Cada lectura queda en `lecturas_ficha_medica` (`20261128120000`); con sesión no se lee directamente.
- **Audit log no se puede modificar nunca.** Política RLS lo bloquea.
- **Datos de menores**: consentimiento explícito, retención limitada, derecho al olvido funcional.
- **Tests de aislamiento** entre aulas y familias son bloqueantes para considerar feature terminada.

## Referencias a documentación

@./docs/conventions.md
@./docs/architecture/data-model.md
@./docs/architecture/rls-policies.md
@./docs/specs/scope-ola-1.md
@./docs/decisions/

Cuando trabajes en una feature concreta, lee también:

- `/docs/specs/[feature].md` si existe
- ADRs relacionados en `/docs/decisions/`

## Comprobación antes de cualquier sesión de trabajo

Si arrancas Claude Code en este repo, lo primero que debes hacer:

1. **`gh auth status`** → debe mostrar `CognixLabs-Nido` como cuenta activa.
2. **`direnv status`** → debe mostrar `.envrc` cargado para este directorio.
3. **`echo $PROJECT_NAME`** → debe responder `nido`.
4. **`git status`** → ver en qué branch estás.

Si algo de esto falla, párate y resuelve antes de tocar código. Si no sabes cómo, pregunta al responsable.
