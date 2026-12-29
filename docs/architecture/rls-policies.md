# Políticas RLS — NIDO

## Principios

- **Default DENY ALL** en todas las tablas.
- Service role bypass para Edge Functions (nunca expuesto al cliente).
- Funciones helper `SECURITY DEFINER` con `STABLE` y `search_path` explícito.
- **Antipatrón prohibido**: subqueries inline `(SELECT col FROM otra_tabla WHERE ...)` dentro de `USING (...)` — causa recursión RLS (SQLSTATE 42P17). Ver [ADR-0007](../decisions/ADR-0007-rls-policy-recursion-avoidance.md).
- **«Para todos» no incluye a `postgres`**: es la llave maestra, por decisión. Ver «La llave de `postgres`».
- **Nada para `anon` ni para `PUBLIC`.** Toda policy de la app es `TO authenticated` y toda función nueva lleva `REVOKE ALL … FROM PUBLIC, anon`. Una RPC solo se da a `authenticated` si la app la llama con sesión. Ver la sección «Postura de seguridad (octubre de 2026)» y [ADR-0053](../decisions/ADR-0053-postura-seguridad-bd.md).
- **«Sin uid» nunca es el servicio.** En una función `SECURITY DEFINER`, `auth.uid()` NULL solo deja pasar a `service_role` o a una sesión directa sin JWT, como el SQL Editor.
- **El superusuario es admin, no profe ni tutor** ([ADR-0061](../decisions/ADR-0061-superusuario.md)). `es_admin(centro)` le da TRUE en todo centro que exista (`is_superadmin()`, tabla `platform_admins` sin policies). Un permiso de admin nuevo pasa por `es_admin`, o por `privado.es_responsable` si es de lo que solo hace la admin del centro (ver «Lo exclusivo de la admin»); si lee el rol de quien llama en `roles_usuario`, deja fuera al superusuario. Nunca en los helpers de profe ni de tutor. Los registros presenciales en nombre de una familia (firma presencial, consentimiento de imagen presencial, mandato SEPA presencial) son solo de la directora: su rama de admin lleva `AND NOT is_superadmin()`.

## La llave de `postgres`

Decisión del 2026-11-05 (#497), el mismo caso que la E de los recibos («Las puertas del recibo» en
`docs/specs/altas-serie.md`) con la llave de `postgres` en vez de la de `service_role`. Vale para
**todas** las defensas de la base, no solo para las de la fase 3. **Es una decisión, no un hueco.**

- **Qué quiere decir «para todos» en este repo.** Cuando un documento o un comentario de migración
  dice que una defensa vale «para todos», «para nadie» o «también `service_role`», son las sesiones
  (`anon`, `authenticated`), el servidor (`service_role`) y `authenticator`. **No `postgres`.**
- **Qué permite esa llave** (medido el 2026-11-05):
  - **quitar o desactivar cualquier trigger:** es el dueño de las tablas de `public` (ninguna es de
    otro), y en `storage.objects`, que es de `supabase_storage_admin`, Supabase se lo da
    (`supautils.drop_trigger_grants`);
  - **apagarlos sin quitar nada**, en su transacción: `SET LOCAL session_replication_role = replica`.
    No es superusuario, pero Supabase le deja ponerlo. Ensayo en producción terminado en RAISE, con
    una tabla temporal: el INSERT que el trigger para con `origin` entra con `replica`. Ningún
    trigger de `public` está en `ENABLE ALWAYS`, que es lo único que dispara en `replica`;
  - **con eso, también las claves foráneas:** en `replica` no disparan sus triggers internos. En el
    mismo ensayo, un `ON DELETE RESTRICT` que con `origin` para el borrado del padre (23503) lo deja
    pasar con `replica`, y entra un hijo huérfano. Un `CHECK` sí aguanta (23514), pero `postgres`
    puede quitarlo;
  - **la llave atraviesa las claves foráneas, no solo los triggers, y lo único que la para en
    `replica` es un trigger propio con `ENABLE ALWAYS`** (ensayos en producción terminados en RAISE,
    2026-11-05, con tablas temporales):

    | Defensa                                       | Con `replica`                              |
    | --------------------------------------------- | ------------------------------------------ |
    | `CHECK`, `UNIQUE`, `NOT NULL`                 | aguanta (23514, 23505, 23502)              |
    | Clave foránea (`RESTRICT`, `NO ACTION`)       | **no aguanta**                             |
    | Poner `ALWAYS` el trigger interno de la clave | no se puede (42501, «is a system trigger») |
    | Trigger propio con `ENABLE ALWAYS` al lado    | **aguanta** (23503)                        |

    Ninguna regla de otra tabla cabe en un `CHECK`, que solo ve su fila: lo que hace dura una clave
    foránea es el trigger `ENABLE ALWAYS` a su lado. `postgres` lo puede seguir quitando, pero eso es
    un cambio de esquema que hay que deshacer; `replica` es una línea, dura una transacción y no
    deja nada en el esquema. **El primero del esquema es el del 3b**, firmas → versiones (J5). Los
    demás son una pieza propia (`docs/follow-ups.md`, «Claves foráneas que aguanten `replica`»);

  - **saltarse la RLS y los privilegios:** es el dueño y tiene `BYPASSRLS`, y ninguna tabla tiene
    `FORCE ROW LEVEL SECURITY`.

- **Nadie más la tiene** (medido en producción el 2026-11-05; control positivo, `postgres`, en la
  misma tanda):
  - `service_role`, `authenticated`, `anon` y `authenticator` reciben **42501** al poner
    `session_replication_role = replica`, con `SET` y con `set_config`;
  - `service_role` y `authenticated` reciben **42501** al desactivar o quitar
    `recibos_dinero_solo_por_funcion` (ensayo terminado en RAISE; `postgres` sí lo desactiva, y el
    trigger sigue encendido después);
  - **ningún camino indirecto:** las 33 funciones que llaman a `set_config` ponen parámetros con
    nombre fijo (31 marcadores `app.*`; las 2 de `realtime`, `role` y `request.*`), así que ninguna
    `SECURITY DEFINER` de `postgres` le pone `replica` a quien la llama;
  - `has_parameter_privilege` da `false` también para `postgres`, que sí lo pone: esto se mide
    intentándolo, no preguntándolo.
- **Por qué se deja:** es la llave maestra, la de las migraciones y del SQL Editor, y la usa el
  responsable. Ninguna defensa de la base puede cerrarse contra quien puede quitarla.
- **Quién la usa hoy:** solo los tests, en la base efímera del CI. `src/test/rls/mandatos-como-postgres.ts`
  desactiva `mandatos_sepa_v1_cerrado` (y, desde `20270204120000`, `zz_digital_v3`) para preparar
  mandatos v1 y los vuelve a encender en la misma función; y `mandato-prueba-sellada.rls.test.ts`
  pone `replica` en una sentencia para fechar hace dos días un PDF del bucket `mandato-sepa` (el
  barrido de huérfanos), que `mandato_sepa_objeto_defensa` no deja cambiar. Ningún guion contra producción: ni `scripts/`, ni `supabase/operaciones/`, ni un runbook
  (`session_replication_role`, `DISABLE TRIGGER` y `DROP TRIGGER`: 0 fuera de las migraciones).
- **La condición:** el día que haga falta corregir algo por fuera de las funciones, se hace con una
  función con nombre y su registro en `audit_log`, nunca quitando o apagando un trigger a mano.
- **Lo que no se reescribe:** los comentarios de las migraciones ya escritas no se editan
  ([ADR-0055](../decisions/ADR-0055-suite-rls-en-bd-efimera.md)). Los que nombran a `postgres` dicen
  de más, y se leen con esta sección: `20261004120000` (líneas 22 y 249, «BYPASSRLS»),
  `20261222120000` (68), `20261223120000` (369), `20261227120000` (137), `20261230120000` (19 y 276)
  y `20270101120000` (17 y 102). Los «para todos» de los demás comentarios, igual.

## Funciones helper

> **Nota:** viven en `public.*`, no `auth.*`. Supabase Cloud no permite crear funciones en el schema `auth`. Decisión documentada en [ADR-0002](../decisions/ADR-0002-rls-helpers-in-public-schema.md).

```sql
-- Fase 1
public.usuario_actual()                                  → uuid
public.es_admin(p_centro_id uuid DEFAULT NULL)           → boolean  -- Dirección: admin o directora + superusuario

-- Multicentro, Fase 3 (ADR-0061)
public.is_superadmin()                                   → boolean

-- Modelo de roles, PR 1 (20261029120000): solo la admin del centro (+ superusuario); NULL → FALSE
privado.es_responsable(p_centro_id uuid)                 → boolean

-- Fase 2 (originales)
public.pertenece_a_centro(p_centro_id uuid)              → boolean
public.es_profe_de_aula(p_aula_id uuid)                  → boolean
public.es_tutor_de(p_nino_id uuid)                       → boolean
public.tiene_permiso_sobre(p_nino_id uuid, p_permiso text) → boolean

-- Fase 2 (añadidas en migración correctiva para evitar recursión)
public.centro_de_nino(p_nino_id uuid)                    → uuid
public.centro_de_aula(p_aula_id uuid)                    → uuid
public.es_profe_de_nino(p_nino_id uuid)                  → boolean

-- Fase 3
public.dentro_de_ventana_edicion(p_fecha date)           → boolean

-- Fase 4
public.hoy_madrid()                                      → date

-- Fase 4.5a
public.tipo_de_dia(p_centro_id uuid, p_fecha date)       → tipo_dia_centro
public.centro_abierto(p_centro_id uuid, p_fecha date)    → boolean

-- Fase 4.5b
public.nino_toma_comida_solida(p_nino_id uuid)           → boolean
public.centro_de_plantilla(p_plantilla_id uuid)          → uuid
public.menu_del_dia(p_centro_id uuid, p_fecha date)      → menu_dia

-- Fase 5
public.centro_de_conversacion(p_conv_id uuid)            → uuid
public.nino_de_conversacion(p_conv_id uuid)              → uuid
public.puede_participar_conversacion(p_conv_id uuid)     → boolean
public.usuario_es_audiencia_anuncio(p_anuncio_id uuid)   → boolean
-- Row-aware: usada en anuncios_select para evitar el gotcha MVCC.
public.usuario_es_audiencia_anuncio_row(
  p_centro_id uuid, p_autor_id uuid,
  p_ambito public.ambito_anuncio, p_aula_id uuid
)                                                        → boolean
```

Todas con `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public`.

> **Desde `20261028120000` (PR 2b de la Fase 4),** `centro_de_nino`, `centro_de_aula`,
> `centro_de_plantilla` y otras 22 auxiliares de las policies viven en el esquema `privado`, que la
> API no expone. Los ejemplos de este documento las escriben con `public.` porque son de antes. Ver
> «Funciones auxiliares fuera de la API».

## Patrón: helpers para lookups en políticas

**Antipatrón** (recursión RLS garantizada):

```sql
CREATE POLICY ime_admin_all ON public.info_medica_emergencia
  FOR ALL USING (
    public.es_admin((SELECT centro_id FROM public.ninos WHERE id = info_medica_emergencia.nino_id))
  );
```

La subquery `SELECT centro_id FROM ninos` se ejecuta en el contexto del invocador y dispara las políticas RLS de `ninos`, que a su vez referencian `matriculas` cruzadamente → recursión.

**Patrón correcto** (lookups en helpers `SECURITY DEFINER`):

```sql
CREATE OR REPLACE FUNCTION public.centro_de_nino(p_nino_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT centro_id FROM public.ninos WHERE id = p_nino_id;
$$;

CREATE POLICY ime_admin_all ON public.info_medica_emergencia
  FOR ALL USING (public.es_admin(public.centro_de_nino(nino_id)));
```

Ver detalle completo en [ADR-0007](../decisions/ADR-0007-rls-policy-recursion-avoidance.md).

## Gotcha MVCC: helpers en policies SELECT evaluadas vía `INSERT … RETURNING`

> **Aprendizaje crítico de Fase 5** (migración correctiva `20260525201151_phase5_fix_audience_returning.sql`). Cualquier nueva policy que se evalúe sobre filas recién insertadas por la misma sentencia debe seguir esta regla.

### Síntoma

Un cliente PostgREST (o supabase-js) hace `from('tabla').insert(...).select('id')`. El INSERT pasa la WITH CHECK pero la operación entera devuelve `42501 — new row violates row-level security policy for table "tabla"`. El error parece confuso porque el INSERT estaba autorizado.

### Causa

PostgREST traduce `.insert(...).select(...)` a `INSERT INTO tabla (...) VALUES (...) RETURNING ...`. La cláusula `RETURNING` evalúa la **policy de SELECT** sobre la fila recién insertada **dentro de la misma sentencia**. Si la USING de SELECT invoca un helper `STABLE SECURITY DEFINER` que hace un lookup interno a la propia tabla (p. ej. `SELECT * FROM tabla WHERE id = NEW.id`), Postgres garantiza que esa función **no ve los cambios producidos por la sentencia que la invoca** — la fila aún no es visible para el helper STABLE. Resultado: el helper devuelve FALSE, la policy de SELECT rechaza, y el cliente recibe `42501`.

El INSERT en sí ocurrió (la fila se persiste). Lo que falla es el `RETURNING`. Por eso un `.insert(...)` sin `.select()` parece "funcionar" — la fila se inserta pero el cliente no recibe el id.

### Regla

> **Si un helper SQL se usa en la policy de SELECT de una tabla, y la aplicación hace `INSERT … RETURNING` sobre esa misma tabla, el helper NO debe hacer lookup interno a la tabla. Debe ser "row-aware": recibir los campos de la fila por parámetro y operar sobre ellos sin re-leer.**

### Patrón anti-MVCC (anti-patrón)

```sql
-- ❌ Falla en INSERT … RETURNING sobre `anuncios`
CREATE FUNCTION public.usuario_es_audiencia_anuncio(p_anuncio_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.anuncios%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.anuncios WHERE id = p_anuncio_id;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  -- ... lógica usando a.centro_id, a.autor_id, etc.
END $$;

CREATE POLICY anuncios_select ON public.anuncios
  FOR SELECT
  USING (public.usuario_es_audiencia_anuncio(id));
```

### Patrón row-aware (correcto)

```sql
-- ✅ Recibe los campos por parámetro; no hace lookup a `anuncios`
CREATE FUNCTION public.usuario_es_audiencia_anuncio_row(
  p_centro_id uuid,
  p_autor_id  uuid,
  p_ambito    public.ambito_anuncio,
  p_aula_id   uuid
) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- ... lógica usando p_centro_id, p_autor_id, etc.
END $$;

CREATE POLICY anuncios_select ON public.anuncios
  FOR SELECT
  USING (public.usuario_es_audiencia_anuncio_row(centro_id, autor_id, ambito, aula_id));
```

### Cuándo aplica y cuándo no

- **Aplica**: SELECT policy sobre una tabla cuya INSERT con `RETURNING` ejecuta cliente. Caso típico: cualquier tabla que se inserte y se lea inmediatamente desde la app (la mayoría).
- **No aplica**: helpers que leen una tabla **distinta** a la que se está insertando (la fila ya existe en la otra tabla en sentencias previas, sin conflicto MVCC). Por ejemplo `puede_participar_conversacion(conversacion_id)` se usa en la policy de SELECT/INSERT de `mensajes`: el helper consulta `conversaciones`, que ya existía. Sin problema.
- **No aplica**: SELECT directos sin INSERT en la misma sentencia (lectura normal).

### Cómo se descubre

Sintomatología típica que delata el bug:

1. Tests RLS de "el usuario X puede insertar" fallan con `42501` aunque la WITH CHECK del INSERT esté correcta.
2. Hacer `client.from('tabla').insert(payload)` sin `.select()` devuelve `error: null` — la fila se insertó.
3. Hacer la misma operación con `.select()` falla.
4. Los helpers de SELECT, ejecutados por separado vía RPC desde la misma sesión, devuelven `true`.

Si tienes 3 de 4, es este gotcha. Convierte el helper en row-aware y la policy se evalúa contra los valores del NEW.

### Aplicación en F5

- `anuncios_select` se reescribió para usar `usuario_es_audiencia_anuncio_row(centro_id, autor_id, ambito, aula_id)`.
- `usuario_es_audiencia_anuncio(uuid)` (versión por id) se mantuvo: sigue siendo correcta para `lectura_anuncio_insert.WITH CHECK`, donde el anuncio ya existe en sentencias previas.

### Implicaciones para fases siguientes

F8 (autorizaciones), F9 (informes), F10 (publicaciones) tendrán este patrón cuando inserten filas que luego se leen con RLS. Antes de escribir una policy SELECT que invoque un helper, comprobar: ¿el helper lee la misma tabla del INSERT? Si sí, hacer el helper row-aware.

## Cifrado de columnas sensibles

Las funciones `public.set_info_medica_emergencia_cifrada(...)` y `public.get_info_medica_emergencia(...)`:

- Son `SECURITY DEFINER` con `search_path = public, extensions` (pgcrypto vive en `extensions`).
- Leen la clave de Supabase Vault con `name='medical_encryption_key'` vía la función interna `public._get_medical_key()`.
- Incorporan autorización (admin del centro / profe del aula actual / tutor con `puede_ver_info_medica=true`) antes de descifrar.
- Contrato del setter: NULL = preservar campo (no sobrescribe con NULL). Ver ADR-0004.
- **Una pantalla que escribe la ficha la tiene que haber leído.** NULL preserva, pero lo tecleado
  sustituye y `''` vacía: sobre una ficha que no se leyó, se pisa lo que nadie vio (medido en el
  alta, 2026-11-12). Se lee con `leerInfoMedicaParaEditar`, que distingue «no hay ficha» (0 filas,
  sin error) de «no se leyó» (cualquier error, también «No autorizado» al tutor sin
  `puede_ver_info_medica`), y sin leerla no se ofrece guardar. Test:
  `alta-no-pisa-ficha-medica.rls.test.ts`.
- **Los seis campos van cifrados** (`20261123120000`; hasta entonces solo `alergias_graves` y
  `notas_emergencia`). Los dos setters (`set_info_medica_emergencia_cifrada` y `..._tutor`) cifran
  los seis y `get_info_medica_emergencia` descifra los seis. **Vacío = NULL:** un texto vacío o
  solo de espacios se guarda como NULL (vacía el campo), así una columna no NULL siempre tiene
  contenido. En `audit_log` los seis entran cifrados (`\x…`); la migración cifró las copias
  anteriores que tuvieran texto en claro.
- **Con sesión, la tabla solo se lee** (`20261124120000`). `ime_admin_all` era `FOR ALL`: Dirección
  podía escribirla directamente por PostgREST, saltándose los setters, y guardar texto en claro en
  las columnas `bytea`. Ahora es `ime_admin_select` (misma condición, solo SELECT) y
  `authenticated` no tiene INSERT, UPDATE, DELETE ni TRUNCATE en la tabla: cada cerrojo basta solo.
  Escriben únicamente funciones `SECURITY DEFINER` (los dos setters, `borrar_info_medica_nino_tutor`
  y las dos purgas) y `service_role`. **Una escritura nueva de la ficha va por función, nunca por
  policy.** Test: `info-medica.rls.test.ts`.

Las listas del aula (pase de lista, agenda del aula y los dos pases de lista del comedor) no
descifran: piden a `alertas_medicas` si hay alergia grave y medicación (sí o no) y pintan «Alergia
grave» y «Medicación». Hasta `20261128120000` leían la tabla con la sesión. La tabla **no tiene `deleted_at`**: hasta
octubre de 2026 las cuatro consultas filtraban por esa columna, PostgREST contestaba 42703, el
error se ignoraba y ningún niño salía con el aviso. Ahora un fallo de esa consulta lanza y la lista
no sale: nunca se pinta como «sin alergia». Tests: `alertas-medicas.rls.test.ts` (con la sesión de
la profe, contra el esquema real) y `src/test/alertas-medicas/fallo-no-es-sin-alergia.test.ts`.

### La ficha médica bloqueada tras la baja (F11-B, punto 6, PR-6)

Migración `20261204120000_feat_retencion_expediente`; spec `docs/specs/retencion-plazos.md`. El
expediente del niño de baja se conserva 5 años y lo ve Dirección, pero la ficha médica se bloquea
(art. 32 LOPDGDD) cuando termina el curso de la baja (`privado.ficha_medica_bloqueada_desde`).

- **Nadie la lee ni la escribe**, tampoco Dirección ni la familia: `get_info_medica_emergencia`,
  los dos setters y `borrar_info_medica_nino_tutor` contestan, tras su autorización, 55000 con la
  fecha en DETAIL. A quien no está autorizado se le sigue diciendo «No autorizado»: el bloqueo no
  revela la baja a nadie de fuera. La lectura bloqueada no se registra.
- **`alertas_medicas`** deja fuera las bloqueadas.
- **En la app** se dice «bloqueada desde» con la fecha (`fichaMedicaBloqueadaDesde` lee el error;
  `getInfoMedica` lo devuelve aparte, así cada página tiene que tratarlo), y el export dice que
  existe, que está bloqueada, desde cuándo, por qué y cómo pedirla, sin entregarla.
- **Reincorporar al niño** (`desarchivar_nino`) la desbloquea: deja de estar de baja.
- **El niño purgado** (`20261210120000`): bloqueada desde la purga (`purgado_en`, o el archivado),
  con la misma respuesta. Antes el predicado solo miraba al niño de baja: con uno purgado,
  Dirección pasaba la autorización, `get_info_medica_emergencia` dejaba su lectura sobre la ficha
  vaciada y los setters podían volver a escribirla.
- **La admin la lee con motivo** (`20261211120000`, art. 32 LOPDGDD): `ver_datos_bloqueados` entrega
  la ficha bloqueada del niño de baja a `privado.es_titular` (ni la directora ni el superusuario),
  con tipo y texto de motivo, solo para leer, y deja su fila en `accesos_datos_bloqueados` y en
  `lecturas_ficha_medica` (origen `datos_bloqueados`). `sujetos_bloqueados` lista a esos niños.
- Test: `src/test/audit/retencion-expediente.test.ts` y `estado-retencion-nino.test.ts`.

### El estado de conservación del niño (PR-B2)

Migración `20261211120000_feat_estado_retencion_nino`; spec `docs/specs/retencion-plazos.md`.

- **`estado_retencion_nino(niño, plazos…)`** (`SECURITY DEFINER`, `EXECUTE` solo para
  `authenticated`): Dirección del centro del niño (`es_admin`; el niño que no existe, como el de
  otro centro, 42501). Devuelve cada dato con su estado y su fecha, o el motivo de que no la haya.
  Los plazos los pasa la app (`getEstadoRetencionNino`, con las constantes del cron); plazos menores
  que 1, 22023.
- **Una sola regla por fecha:** `privado.plazo_vence` y `privado.curso_vence` dan el día en que se
  cumplen `plazo_cumplido` y `curso_vencido`; `privado.operativa_fechas` da la fecha de cada
  registro de la operativa, y `operativa_vencida` la lee de ahí. Las tres, cerradas a las sesiones.
- **`puede_ver_bloqueado`**: la admin (`privado.es_titular`) y algo que ver (el niño purgado o la ficha
  bloqueada). La app enseña el camino solo entonces.
- Test: `src/test/audit/estado-retencion-nino.test.ts`.

### El bloqueo de lo que se conserva por obligación legal (F11-B, punto 6, PR-7)

Migración `20261205120000_feat_retencion_bloqueo`; spec `docs/specs/retencion-plazos.md`. Lo que se
conserva tras la purga queda bloqueado (art. 32 LOPDGDD): nadie lo ve ni lo toca en el uso diario.

- **Una política `RESTRICTIVE` por tabla** (`bloqueo_retencion`, `FOR ALL TO authenticated`), que se
  cumple además de las que ya había, sin reescribirlas: `firmas_autorizacion`, `acuses_alta`,
  `consentimientos`, `autorizaciones` y `administraciones_medicacion`. Son las primeras de la casa.
  La guarda comprueba que todas las políticas de esas tablas son de `authenticated`, que `anon` no
  lee ninguna y que no hay ninguna otra restrictiva: **lo fiscal no se oculta** (recibos, líneas,
  remesas, mandatos, método de pago, parte de servicios, conceptos, becas). Desde `20270221120000`, del mandato
  de un titular purgado se cierran sus **datos personales** (los siete del titular y su PDF), no el mandato: ver
  «El titular del mandato cerrado, bajo llave».
- **Las preguntas** viven en `privado` (`nino_bloqueado`, `firma_bloqueada`,
  `consentimiento_bloqueado`, `usuario_olvidado_en`, `cuenta_olvidada`), SECURITY DEFINER y abiertas
  a `authenticated` porque las usan las políticas; solo contestan sí o no.
- **La titular lo ve con motivo**: `ver_datos_bloqueados(centro, tipo, sujeto, motivo_tipo, motivo,
accion)`. Solo `privado.es_titular` (`es_responsable` sin el superusuario): la directora, la
  profe y la plataforma reciben 42501. Sin motivo válido, 22023; de quien no está bloqueado en ese
  centro, 55000; ninguno deja fila. Si pasa, escribe su fila en `accesos_datos_bloqueados` en la
  misma transacción y devuelve lo bloqueado entero (`privado.contenido_bloqueado`).
  `sujetos_bloqueados` (la lista, sin nada bloqueado) y `accesos_datos_bloqueados_centro` (el
  registro) tienen la misma puerta. La tabla no tiene políticas ni privilegios para las sesiones y no
  entra en `audit_log` (el motivo es texto libre).
- **Las funciones del servidor** (SECURITY DEFINER) siguen leyendo lo bloqueado. La exportación
  (`export_datos_sujeto`) lo deja fuera y añade `datos_bloqueados` (`privado.datos_bloqueados`, las
  mismas preguntas) y `consultas_datos_bloqueados` (tipo de motivo y fecha de cada consulta).
  `ninos.purgado_en` da la fecha.
- **El olvido del tutor**: `olvido_bloqueos` cuenta como hijos los de sus vínculos y los de sus
  familias; `olvido_pendientes` no lista la petición de un usuario con algo que la bloquee, y
  `purgar_sujeto_db` la rechaza (55000, `hay_bloqueos`).
- Test: `src/test/audit/retencion-bloqueo.test.ts`.

### La retención por procedimiento abierto (F11-B, punto 6, PR-8)

Migración `20261206120000_feat_retencion_retenciones`; spec `docs/specs/retencion-plazos.md`. La
destrucción al vencer no se deshace, y un requerimiento puede llegar el último mes del plazo: antes
de construirla, el freno.

- **Solo la titular** (`privado.es_titular`): `sujetos_retencion` (todos los sujetos del centro:
  cada niño, activo, de baja o purgado, y cada tutor de sus familias o con vínculo con sus niños,
  con lo que ya se ve de ellos y si están retenidos), `poner_retencion`, `quitar_retencion` y
  `retenciones_centro` (el registro). La directora, la profe y el superusuario reciben 42501.
- **Poner y quitar van por lotes** de 1 a 1000 sujetos, todo o nada: un sujeto que no es del centro
  (`privado.sujeto_del_centro`) tumba la llamada (22023, HINT `sujetos`). Poner pide tipo y motivo
  de 10 a 1000 caracteres; quitar, motivo (22023, HINT `motivo`). Ninguno de los fallos deja fila.
  Poner a quien ya está retenido, o quitar a quien no, no cuenta.
- **`retenciones`** no tiene políticas ni privilegios para las sesiones y no entra en `audit_log`
  (el motivo es texto libre). Una viva por sujeto y centro (índice único parcial).
- **Lo que frena**: `privado.retenido(centro, tipo, sujeto)`, que miran las destrucciones por plazo.
  La purga del expediente: `expedientes_vencidos` no lista al niño retenido y
  `purgar_expediente_nino` lo vuelve a mirar antes de purgar. Desde `20261207120000`, también la
  destrucción de las firmas y la purga de la cuenta del tutor (ver la sección siguiente).
- **Frena también el olvido** (art. 17.3.e): `privado.olvido_bloqueos` añade el bloqueo `retenido`
  (con su `motivo_tipo`, sin el texto), así que `confirmar_peticion_olvido` no confirma y la
  petición queda pendiente; la familia lo ve en `mis_peticiones_olvido`. Al retener, una petición
  confirmada y sin purgar vuelve a pendiente (`privado.olvido_volver_a_pendiente`, el cuerpo de
  `deshacer_confirmacion_olvido`, que ahora la llama); `poner_retencion` devuelve cuáles, y la app
  manda a su familia el correo de «deshecha». `olvido_pendientes` no lista al retenido y
  `purgar_sujeto_db` lo rechaza (55000, HINT `retenido`).
- **En la app**: «Datos bloqueados» → «Retener datos ante un procedimiento abierto», con filtro por
  clase, tipo y estado, búsqueda por nombre o familia y selección múltiple.
- Test: `src/test/audit/retencion-retenciones.test.ts`.

### Las firmas y la cuenta del tutor al vencer (F11-B, punto 6, PR-8)

Migración `20261207120000_feat_retencion_firmas_cuenta`; spec `docs/specs/retencion-plazos.md`.

- **Solo el servicio** (el cron): `firmas_vencidas`, `destruir_firmas_nino`, `cuentas_vencidas`,
  `abrir_purga_cuenta` y `destruir_consentimientos_cuenta`. Nadie con sesión las ejecuta, tampoco
  la titular. Los predicados viven en `privado`, cerrados a las sesiones.
- **Las firmas**: del niño ya purgado (`deleted_reason = 'purga_rgpd'`), a los 5 años de su baja
  (`privado.fecha_baja_destruccion`, que sirve también con el niño purgado) y sin retener.
  `destruir_firmas_nino` vuelve a mirarlo con el niño bloqueado y borra, con
  `app.borrar_sin_copia`, la medicación administrada, las firmas, los acuses, los consentimientos,
  las autorizaciones del niño y de sus eventos y los eventos de ámbito niño. Lo de un tutor
  retenido en el centro se queda, y la autorización de la que cuelga su firma también. El registro
  de accesos (`accesos_datos_bloqueados`) del niño se va cuando no le queda nada conservado ni
  lecturas de la ficha; el de cada firmante en el centro, cuando no le queda nada suyo allí.
- **La cuenta**: `privado.cuenta_vencida` (sin purgar en el centro, todos sus hijos de baja, ningún
  otro rol vivo, el plazo cumplido desde la baja del último, sin retener y sin nada que frene la
  purga por plazo). Desde `20261208120000` eso es `privado.bloqueos_por_plazo`: los bloqueos del
  olvido, salvo `recibos_pendientes` (cualquier recibo sin cerrar), que se cambia por el dinero vivo
  de sus familias (`dinero_vivo`, ver la sección siguiente); un borrador sin deuda dentro ya no la
  frena. `purgar_sujeto_db` mira lo mismo para la petición por plazo, y los bloqueos del olvido
  para las demás. `abrir_purga_cuenta` crea la petición por
  plazo (`olvido_solicitudes.por_plazo`: del centro, sin solicitante, confirmada y sin gracia;
  CHECK `olvido_por_plazo_coherente`) y la app la purga con la purga del olvido (`purgarUno`), sin
  correo. `olvido_pendientes` no la lista (la purga su paso del cron), `poner_retencion` no la
  devuelve a pendiente, y `purgar_sujeto_db` vuelve a mirar que siga purgable (55000, HINT
  `plazo`). `peticiones_olvido_centro` y `mis_peticiones_olvido` devuelven `por_plazo`, para la
  etiqueta.
- **Los consentimientos de la cuenta** (sin niño): con la cuenta purgada en todos sus centros, el
  plazo cumplido en cada uno y sin retener en ninguno (`privado.cuenta_entera_vencida`).
- Test: `src/test/audit/retencion-firmas-cuenta.test.ts`.

### Lo fiscal al vencer (F11-B, punto 6, PR-8)

Migración `20261208120000_feat_retencion_fiscal`; spec `docs/specs/retencion-plazos.md`.

- **Solo el servicio** (el cron): `familias_fiscal_vencidas`, `destruir_fiscal_familia`,
  `destruir_cuentas_olvidadas` y `cuentas_auth_huerfanas`. Los predicados viven en `privado`,
  cerrados a las sesiones.
- **Vencida** (`privado.familia_fiscal_vencida`): sus niños, al menos uno, todos purgados, sin nada
  conservado (las firmas, la pieza anterior), sin lecturas de la ficha ni registro de accesos;
  sus adultos (los tutores con cuenta y quien tiene vínculo con sus niños) purgados en el centro o
  con otro rol vivo allí; nadie retenido; sin dinero vivo; y el plazo cumplido desde el último
  recibo pagado (`privado.familia_ultimo_pago`: el cobro a mano o el envío al banco) o, sin
  ninguno, desde el final del curso de la baja de su último hijo (`privado.curso_vencido`).
- **El dinero vivo** (`privado.familia_dinero_pendiente`): un recibo pendiente con importe que
  cobrar (`total_centimos > 0`), un devuelto sin resolver, un borrador con una línea de deuda
  (`arrastre_de_recibo_id`) o de saldo (`sobrante_de_desborde_id`), un exceso de beca o una
  transferencia pendientes. Lo mira también la purga por plazo de la cuenta del tutor.
- **La destrucción** vuelve a mirarlo con la familia bloqueada y borra con `app.borrar_sin_copia`,
  en el orden de las FK: los enlaces con las remesas (y la remesa que se queda vacía), las
  transferencias, las líneas, los desbordes, los tramos, los recibos (primero los que nadie nombra:
  un re-giro o una diferencia apuntan a su origen), la elegibilidad, el parte, las asignaciones, los
  mandatos, el método de pago, lo que sujeta a los niños, los niños, los tutores, la familia y las
  retenciones ya quitadas de sus niños. Después, las copias que quedaban en `audit_log` de filas de
  la familia borradas antes. Las rutas de los mandatos y de los DNI las da la lista, y la app las
  borra de Storage antes; si falla, no toca la BD.
- **La cuenta** (`privado.cuenta_destruible`): purgada en todos sus centros, sin perfil de tutor en
  ninguna familia, sin rol vivo, no es de la plataforma y nadie la retiene. Cada una se borra de
  `usuarios` en su subtransacción; si algo la nombra todavía (una FK: `audit_log.usuario_id`, una
  petición de olvido suya…), espera. La app borra después de Auth las que la purga dejó con el
  email `borrado+<id>@borrado.invalid` y ya no tienen fila.
- Test: `src/test/audit/retencion-fiscal.test.ts`.

### El alta que no se termina (F11-B, punto 6, PR-8)

Migración `20261209120000_feat_altas_sin_terminar`; spec `docs/specs/retencion-plazos.md`.

- **La lista es de Dirección**: `altas_sin_terminar(centro, días)` (`SECURITY DEFINER`, `EXECUTE`
  para `authenticated`; `es_admin` del centro, y con el centro NULL, 42501). Solo los niños con la
  matrícula `pendiente` que nunca tuvieron una en `lista` ni activada (`privado.alta_sin_terminar`).
- **El botón es del servidor** (`datos_anular_alta`, `anular_alta`, `reinvitar_alta`: solo
  `service_role`). La app comprueba la sesión con la lista y pasa quién actúa; la base lo vuelve a
  mirar (`privado.es_direccion`, 42501) y exige la acción que la app vio (40001 si el alta cambió
  entre medias). Así borra sin copia en `audit_log`: con una persona delante, un DELETE se audita
  siempre.
- **Lo que no deja**: alguien del alta retenido (55000, `retenido`), un recibo validado
  (`con_cobros`), operativa del niño (`con_actividad`); y `reinvitar_alta` con el alta empezada
  (`alta_iniciada`).
- **Las cuentas**: la de quien entró pierde el rol `tutor_legal` o `autorizado` en el centro si no
  le queda allí otro niño ni otra familia; si no le queda nada en ningún sitio, se borra de
  `usuarios` en su subtransacción (antes, las copias de su propio perfil, que la nombran como
  autora); si algo más la nombra, espera. La app la borra después de Auth, y si falla, le deja el
  email de la purga para que `cuentas_auth_huerfanas` la vuelva a encontrar.
- **La pantalla «Altas en proceso»** (`/admin/altas`, 2026-11-04, sin migración): lee con la
  sesión de Dirección `altas_sin_terminar`, las matrículas en `lista` y las invitaciones del
  segundo tutor sin aceptar, y lo que lleva hecho cada alta de `ninos`, `familia_tutores`,
  `mandatos_sepa`, `consentimientos`, `existe_consentimiento_imagen` y, desde el 4b-2,
  `documentos_firma_nino` (antes, las normas por `acuses_alta` y `firmas_autorizacion`), todas
  abiertas a Dirección del centro. Si una lectura falla, la lista no sale (NULL), nunca vacía.
- **El segundo tutor** (`20261231120000`): `cancelar_invitacion_tutor2(niño, actor,
email_que_se_queda)`, solo `service_role`. La app comprueba la sesión (`usuarioAdminEn`) y pasa
  quién actúa; la base lo vuelve a mirar (`privado.es_direccion`, 42501). Borra sin copia las
  invitaciones sin aceptar del segundo tutor del niño, salvo la del email que se queda, y las
  cuentas provisionales que crearon y nunca entraron (el filtro de `reinvitar_alta`); la app las
  borra de Auth. La pantalla lista al segundo tutor sin cuenta de una familia con un niño ya
  validado, con invitación o sin ella, y lee `vinculos_familiares` (`es_admin` del centro del niño).
- **La cola invita al segundo tutor** (sin migración, 2026-11-04): `aprobarCambio` lee su email
  antes de aplicar y, si es nuevo y el alta está validada, le invita con el núcleo del botón
  (`invitarTutor2`), con la sesión de la directora que aprueba. Desde B2 (`20270209120000`) la
  decisión se guarda en la fila (`invita_tutor2`) al reservar el cambio la primera vez, y un reintento
  la lee en vez de recalcularla; la invitación va antes de marcar 'aprobado' (ver «La cola no saca un
  cambio que no se aplicó»). La limpieza recorre todos los
  hermanos: `cancelar_invitacion_tutor2` una vez por niño, y la base vuelve a mirar quién actúa en
  cada llamada.
- Test: `src/test/audit/altas-sin-terminar.test.ts`, `src/test/rls/altas-en-proceso.rls.test.ts`,
  `src/test/rls/invitacion-tutor2.rls.test.ts` y `src/test/rls/cola-invita-tutor2.rls.test.ts`.

### La cola no saca un cambio que no se aplicó (censo C, B2)

Migración `20270209120000_fix_cola_no_sale_sin_aplicar`; spec `docs/specs/fallos-leidos-c.md`, «B2…».
«Un cambio NUNCA sale de la cola si no se aplicó» (Jose, 2026-11-26).

- **La reserva:** `reclamar_cambio_pendiente(cambio)` (SECURITY INVOKER, `EXECUTE` solo para
  `authenticated`): con la RLS de siempre (`cambios_pendientes_update`, `es_admin`), pone
  `aplicando_desde` sin sacar la fila de 'pendiente'. Vale 2 minutos contra el `now()` de la base
  (60 s de `maxDuration` de la página de pendientes, más 8 s del `statement_timeout` de
  `authenticated`, más margen; lo vigila `src/test/guards/reserva-cola.test.ts`). Con otra vigente
  contesta `aplicandose`; a una fila que no ve, `no_pendiente`.
- **El fallo:** `marcar_fallo_cambio_pendiente(cambio, desde, motivo)` deja, en una escritura y solo
  sobre la reserva propia, `fallo_aplicar_at` y `fallo_aplicar_motivo` (un código,
  `^[a-z_]{1,60}$`) y quita la reserva. Si esa escritura falla también, la fila sigue pendiente y
  reservada, y a los 2 minutos se puede volver a aprobar.
- **Las cuatro columnas nacen vacías**, inserte quien inserte (`privado.cambios_pendientes_nace_limpio`):
  la política de INSERT del tutor no mira columnas.
- **El export art. 15 no las saca** (decisión del 2026-11-28, para F11-B): describen el estado de
  nuestro proceso, no a la familia ni al niño.
- Medido en producción el 2026-11-27 (ensayo terminado en RAISE, LF y CRLF iguales; aplicada dos
  veces, salta la guarda previa).
- Tests: `aprobar-cambio-doble-fallo.rls.test.ts`, `cola-invita-tutor2.rls.test.ts`,
  `aplicar-cambio-dos-veces.rls.test.ts` y `src/test/guards/reserva-cola.test.ts`.

### El curso no se cierra con un niño sin destino (censo C)

Migración `20270210120000_fix_cerrar_curso_completo`; spec `docs/specs/fallos-leidos-c.md`, «El cierre de
curso…» (2026-11-28) y «una sola definición de «resuelto»».

- **Una sola regla:** `privado.ninos_sin_resolver(destino)`, cerrada a todas las sesiones y a
  `service_role`. Sin destino es el niño vivo con matrícula activa, sin baja y viva en el curso activo
  del centro del destino, que no tiene matrícula pendiente viva en el destino ni fila en
  `rollover_finaliza`.
- **El cierre la pregunta:** `cerrar_curso` (reescrita desde su definición viva, guarda de md5
  normalizado), antes de escribir nada, contesta P0001 HINT `incompletos` si queda alguno, y no cambia
  nada. `confirmarRollover` ya no la calcula: traduce el HINT.
- **La pantalla la lee:** `ninos_sin_resolver_rollover(destino)` (`SECURITY DEFINER`, solo
  `authenticated`; Dirección del centro del destino, `es_admin`; a cualquier otro, y a un destino que
  no existe, 42501). Un solo valor jsonb (`total`, `ninos`): el límite de filas de la API no lo corta.
  Si lo que dice no cuadra con lo leído, la tabla de revisión no sale (`construirFilasRollover`).
- **El límite de filas de la API** (`max_rows`, 1000): las lecturas de los niños activos, las
  propuestas y los «finaliza» de `getEstadoRolloverCore` piden el recuento exacto y, si no coincide,
  lanzan `LecturaFallida`. Medido en la base efímera: ninguna de las lecturas cruza centros, también
  con una admin de 21 centros y 1260 filas visibles.
- **Los niños activos, por función** (`20270219120000`, D11, decisiones del 2026-11-30 y del 2026-12-01):
  `ninos_activos_del_curso(curso)` (`SECURITY DEFINER`, `STABLE`, `EXECUTE` para `authenticated` y
  `service_role`) mira una sola vez que quien llama es Dirección del centro del curso (`es_admin`) o el
  servidor; a cualquier otro, y a un curso que no existe, 42501. Devuelve **solo los niños del centro del
  curso** (`n.centro_id` = el del curso): la regla de Jose, nada cruza entre centros. Una matrícula del curso
  cuyo niño ya es de otro centro (el estado que cierra `20270214120000`) no sale aquí: sale en
  `ninos_sin_resolver_rollover` como ajena, sin el niño, y la pantalla cuadra las dos. La misma migración
  añade `idx_matriculas_curso` (`matriculas (curso_academico_id) WHERE fecha_baja IS NULL AND deleted_at IS NULL`, el
  predicado de la lectura; decisiones del 2026-12-01, índices antes que reescribir la consulta y V5b): medido en la BD
  efímera con 50 000 niños alrededor de un centro de 150, la lectura queda plana, 0,2–2,4 ms, con las estadísticas al
  día y con las de las dos tablas tomadas vacías, sin recorrer entera ninguna tabla. En `ninos` no hizo falta ninguno:
  el join va por `ninos_pkey` y el filtro, por `idx_ninos_centro`. La función **no ordena** (el orden de las filas
  depende del plan): la pantalla ordena en memoria por apellidos, nombre e id (`ordenDeLaPantalla`, con su test).
  **Lo que no cubre, a propósito:** con `ninos` analizada vacía y la tabla ya llena, el planificador la cree de 1 fila
  y recorre `ninos_pkey` entera (14–25 ms a 50 000); ningún índice ni forma de la consulta lo evita (cuatro variantes
  medidas; una lectura en dos pasos tendría el mismo empate). Solo lo produce la base del CI: en producción el
  autovacuum (1 min, umbral 50 filas + 10 %) no lo deja durar más de un ciclo, y está lejos del límite de 8 s.
  **El test permanente** de «ninguna tabla se recorre entera» es D4 de `ninos-activos-del-curso.rls.test.ts`, a su
  propio volumen (10 centros de 300, las dos tablas analizadas): sin el índice se pone rojo por el plan (y D3); con la
  consulta reescrita conservando el índice, es el único rojo. No demuestra la planitud a 50 000: eso lo respaldan las
  mediciones (decisión del 2026-12-02).
  `idx_ninos_centro`. Con la sesión, la policy de `ninos` se
  evaluaba fila a fila y, con un centro grande justo después de meter muchas matrículas (estadísticas
  viejas), la lectura pasaba del límite de 8 s de `authenticated`: **a la directora la pantalla de pasar
  de curso le daba error**, y D11 caía en la CI (6 de 21 ejecuciones medidas). La función sigue sometida
  al límite de filas y se pide con recuento exacto. La profe, que leía su parte por la RLS, ya no la lee
  por aquí: la pantalla es solo de Dirección. Tests: `ninos-activos-del-curso.rls.test.ts` y, con el niño de
  otro centro, `nino-cambia-de-centro.rls.test.ts`.
- Medido en producción el 2026-11-28 (ensayo terminado en RAISE, LF y CRLF iguales; aplicada dos veces,
  salta la guarda previa).
- Tests: `cerrar-curso-completo.rls.test.ts`, `cerrar-curso.rls.test.ts`, `proponer.test.ts` y
  `get-estado-rollover.test.ts`.

### El niño con matrícula viva no cambia de centro, y el curso puede salir (2026-11-30)

Migración `20270214120000_fix_nino_no_cambia_de_centro_con_matricula_viva`; decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-11-30-el-nino-que-cambia-de-centro-*.md`.

- **El estado:** quien es Dirección de dos centros podía mover a otro centro un niño con matrícula viva en
  un curso del primero (`ninos_admin_all` era `FOR ALL` con el `WITH CHECK` implícito, `es_admin` del centro
  nuevo, y `ninos_centro_coherente` solo mira la familia). La matrícula se quedaba en un curso que ya no
  era el del niño: el curso de ese centro no se podía cerrar (`ninos_sin_resolver` lo contaba y nadie podía
  darle destino), y la facturación del centro nuevo fallaba entera con un concepto del viejo. Medido en
  producción el 2026-11-30 (ensayo terminado en RAISE, con datos sintéticos).
- **Dos defensas, la misma regla** (`privado.tiene_matricula_viva_en_otro_centro`, `SECURITY DEFINER`:
  matrícula pendiente, lista o activa, sin baja y sin borrar, en un curso de otro centro): el `WITH CHECK`
  explícito de `ninos_admin_all` (las sesiones, 42501) y el trigger
  `ninos_no_cambia_de_centro_con_matricula_viva` al cambiar `centro_id` (cualquier escritor, también el
  servidor; 23514 HINT `matricula_viva_en_otro_centro`). Un niño sin matrícula viva cambia de centro como
  antes.
- **La salida, si ya pasó:** `ninos_sin_resolver_rollover` devuelve además `ajenas` (matrícula, aula y fecha
  de alta, sin el nombre ni el id del niño), y `total` = `ninos` + `ajenas`; la pantalla de pasar de curso
  las enseña aparte. `dar_de_baja_matricula_ajena(matrícula)` (`SECURITY DEFINER`, solo `authenticated`):
  Dirección del centro del CURSO la da de baja (hoy, motivo «el niño ya no es del centro»); a cualquier otro
  y a una que no existe, 42501; a una que no es ajena, P0001 HINT `no_es_ajena`.
- **Las cuotas del niño que cambia de centro:** la asignación (`asignacion_concepto`) guarda el centro del
  concepto, y al cambiar el niño de centro se quedaba viva sin que ninguna pantalla la enseñara («Asignación
  permanente» lista solo los niños del centro con matrícula activa, y filtra por el centro de la asignación); el
  centro nuevo no podía generar los recibos del mes de nadie (23514 en `lineas_recibo`). Medido por el cambio
  legítimo y por la salida. `privado.cerrar_asignaciones_de_otro_centro` (cerrada a todos) les pone `deleted_at`
  al cambiar el niño de centro (trigger `ninos_cierra_asignaciones_de_otro_centro`, AFTER) y al dar de baja la
  matrícula ajena (`asignaciones_cerradas` en la respuesta). La guarda de entrada exige que no haya ninguna
  colgando (0 en producción).
- Tests: `get-sin-resolver.test.ts`, `baja-matricula-ajena.test.ts` y `nino-cambia-de-centro.rls.test.ts` (las dos defensas por separado, el cambio legítimo con sus cuotas y la salida; B factura después).

### La matrícula de otro centro no vuelve a la vida (2026-11-30)

Migración `20270215120000_fix_matricula_no_revive_en_otro_centro`; decisión
`docs/specs/fallos-leidos-c/decisiones/2026-11-30-los-centros-no-se-cruzan.md` (Jose: «los dos centros no deben de
cruzarse en ningun momento»).

- **El estado:** `matriculas_admin_all` (`es_admin(centro_de_nino(nino_id))`, sin WITH CHECK propio) da la matrícula al
  centro ACTUAL del niño, y `zz_centro_coherente` solo salta al cambiar `nino_id`, `aula_id` o `curso_academico_id`.
  Tras un cambio de centro legítimo, Dirección del centro nuevo, sin rol en el viejo, devolvía a `activa` la matrícula
  dada de baja en un curso del viejo: el niño volvía a tener una matrícula viva en otro centro. Medido en producción el
  2026-11-30 (ensayo terminado en RAISE, con `20270214120000` aplicada y datos sintéticos).
- **Dos defensas, la misma regla** (`privado.matricula_es_del_centro_del_nino(niño, curso)`, `SECURITY DEFINER`): el
  `WITH CHECK` explícito de `matriculas_admin_all` (una sesión no escribe una matrícula de un curso de otro centro que
  el del niño; 42501) y el trigger `matriculas_no_revive_en_otro_centro` (una matrícula que PASA a viva tiene que ser de
  un curso del centro del niño, para cualquier escritor; 23514 HINT `matricula_de_otro_centro`). Dar de baja no la hace
  viva: la salida de `20270214120000` sigue funcionando.
- La guarda de entrada exige 0 matrículas de un curso de otro centro que el del niño (0 en producción).
- Test: `nino-cambia-de-centro.rls.test.ts`.

### Ninguna matrícula viva en un centro sin curso activo (2026-12-17)

Migración `20270228120000_feat_la_profesora_ve_su_centro` (punto 4); decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-12-17-regla-matricula-viva-solo-con-curso-activo-y-antes-el-numero.md` y
`…-adelante-con-los-siete-pasos-de-la-regla.md`. El trigger `matriculas_viva_exige_curso_activo`
(`privado.matricula_viva_exige_curso_activo`, `SECURITY DEFINER`) rechaza con 23514 HINT `sin_curso_activo` que una
matrícula quede viva si el centro de su curso no tiene curso activo, para cualquier escritor. Antes, una sesión de
Dirección creaba por la API un niño y su propuesta en un centro sin curso activo, y el primer «Activar» lo dejaba fuera.
Un centro solo está sin curso activo antes de su primer «Activar»; la puerta del curso activo impide que se quede sin
él después. Guarda de entrada: 0 matrículas vivas en un centro sin curso activo (0 en producción el 2026-12-17). Test:
`primer-activar.rls.test.ts`.

### El export de una persona es del centro desde el que se pide (2026-11-30)

Migraciones `20270216120000_fix_export_de_una_persona_por_centro` y
`20270217120000_fix_consentimientos_no_cruzan_de_centro`; decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-11-30-el-export-de-una-persona-*.md`,
`…-el-export-propio-se-construye-centro-por-centro.md`, `…-el-articulo-15-se-entrega-entero.md`,
`…-los-consentimientos-no-cruzan-y-el-de-cuenta-lo-ven-la-persona-y-el-superusuario.md` y
`2026-12-01-el-consentimiento-de-cuenta-lo-sigue-viendo-direccion.md`, que sustituye el criterio del de cuenta.

- **El estado:** el export de una persona por la ruta de Dirección (`/export/usuario/[id]`) leía sus filas de
  todos los centros donde quien exportaba era Dirección, también los de otro centro que el de la sesión, y
  `export_datos_sujeto` hacía lo mismo con las secciones que añade la base. `consentimientos_admin_select`
  dejaba a la Dirección de un centro leer todos los consentimientos de una persona con rol en él, también
  los del niño de otro centro. Medido en producción el 2026-11-30 (ensayos terminados en RAISE, con
  datos sintéticos de dos centros).
- **`export_datos_sujeto(tipo, sujeto, p_centro_id DEFAULT NULL)`**: con centro, cada sección con centro da
  solo las de ese centro, y quien pide tiene que ser responsable de ese centro con la persona con rol vivo
  en él (42501). Sin centro, la persona entera de todos sus centros: ella misma o el superusuario; a la
  Dirección, después de autorizarla, 22023 «falta el centro». El niño y el tutor (fila de
  `familia_tutores`), con centro, solo si son de ese centro (42501); sin centro, el niño su tutor legal o el
  superusuario, el tutor solo el superusuario. Devuelve además `_alcance` (los centros y los niños de la
  persona, del centro pedido o de todos), que la app usa para acotar sus lecturas de sesión y no entrega.
  `privado.datos_bloqueados` y `privado.consultas_datos_bloqueados` ganan `p_centro_id` con el mismo filtro.
- **La app** (`recolectar.ts`): `CentroDelExport` es obligatorio en cada llamada. Las diez lecturas de sesión
  del export de una persona filtran por `centro_id` o por `nino_id` del alcance; la de los consentimientos de
  cuenta (`nino_id IS NULL`) es la única sin centro, marcada: no son de ningún centro y salen en el export
  de Dirección de cada centro de la persona. Las ausencias que la persona reportó se leen con el servicio,
  como los mandatos, tras autorizar la base y dentro del alcance (decisión del 2026-12-01): con la sesión,
  `ausencia_select` solo las deja ver con `puede_ver_agenda` sobre un vínculo vivo y su `/export/me` perdía las
  de un niño con el que ya no lo tiene. El filtro es «la reportó ella»; la policy no cambia. Sin centro (ella misma o
  el superusuario), sus hilos Dirección↔familia (`admin_familia`, `tutor_id` = la persona) y sus mensajes, igual: con
  sesión solo los ven quien abrió el hilo y la familia, y el export del superusuario no los traía (decisión del
  2026-12-01). El export de Dirección los lee con la sesión, como antes. `recolectarNino` y `recolectarTutor` devuelven
  `null` si el sujeto es de otro centro (la segunda defensa). La ruta toma el centro de la sesión
  (`getEstadoCentro`); la persona entera, `?alcance=persona`, solo el superusuario; `/export/me`, sin centro.
- **`consentimientos_admin_select`**: para quien no es superusuario, en un centro donde es Dirección y la
  persona tiene rol vivo, los de cuenta (sin niño: la prueba de que la persona aceptó los términos, decisión del
  2026-12-01) y los del niño de ese centro. El del niño de otro centro, solo el superusuario. Un subconjunto
  estricto: nadie gana una fila. En producción la Dirección real no pierde ninguna (la admin ve las mismas 17
  filas antes y después, comparadas por id; ensayo del 2026-12-01).
- Guard de lecturas entre centros: 19 (29 − 11 + la de los consentimientos de cuenta). 18 desde `20270223120000`: las
  invitaciones de la persona purgada las tacha la base, no `purgarUno`.
- Test: `export-por-centro.rls.test.ts`.

### El niño purgado y su familia: qué ve Dirección (2026-12-01 y 2026-12-02)

Migración `20270220120000_fix_etiqueta_familia_bajo_llave`; decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-12-01-la-etiqueta-de-la-familia-del-nino-purgado-se-borra-si-no-queda-nadie.md`,
`2026-12-02-la-etiqueta-se-borra-aunque-haya-recibos-y-la-identidad-sigue-por-datos-bloqueados.md` y
`2026-12-02-la-etiqueta-va-bajo-llave-antes-de-borrarse.md`.

- **El vínculo del niño purgado** (medido el 2026-12-01 sobre el código vivo de `privado.purgar_nino`): la
  purga le pone `deleted_reason = 'purga_rgpd'`, `deleted_at` y `descripcion_parentesco = NULL`; `parentesco` y
  `permisos` son del adulto, y del niño solo queda `nino_id`. Por él, Dirección (`ninos_admin_all`) lee la fila del
  niño ya reescrita: nombre y apellidos `'[borrado]'`, nacimiento 1900-01-01, el resto de datos personales NULL. Se
  quedan `centro_id`, las fechas, `requiere_ambos_firmantes`, `puede_aparecer_en_fotos` y `familia_id`.
- **La etiqueta de la familia nace con el nombre y los apellidos del niño** (`crear_o_anadir_a_familia`) y la lee
  Dirección (`familias_select`, `es_admin`; la profe y los tutores de otras familias, no) en «Familias», la ficha de
  la familia, el filtro del historial de recibos y, con filas fiscales, en recibos, mandatos y becas. Medido el
  2026-12-02 (ensayo en producción terminado en RAISE): con el único niño purgado, la etiqueta seguía a la vista, en
  `sujetos_bloqueados`, en `sujetos_retencion` y en `audit_log`.
- **Cuando la familia se queda sin nadie** (ningún niño sin purgar ni ningún tutor con datos; tutor con datos =
  fila viva, o dada de baja con alguno de los doce datos personales que la purga vacía), `privado.cerrar_etiqueta_familia`:
  copia la etiqueta a `privado.etiquetas_familia_bloqueadas` (sin privilegios para nadie; se va con la familia, que
  `destruir_fiscal_familia` borra al vencer lo fiscal), la pone a `'[borrado]'` y redacta `etiqueta` en `audit_log`.
  La disparan dos triggers: `ninos_cierra_etiqueta_familia` (el niño pasa a `purga_rgpd`: el olvido y el plazo del
  expediente) y `familia_tutores_cierra_etiqueta_familia` (la fila del tutor queda dada de baja y sin datos: las dos
  ramas de `purgar_sujeto_db`). Con un hermano vivo o un tutor con sus datos, la etiqueta es de ellos y se queda.
- **La trazabilidad del recibo, con motivo:** `ver_datos_bloqueados` (la titular, con motivo y su fila en
  `accesos_datos_bloqueados`) devuelve el apartado `etiqueta_familia` (familia, etiqueta y fecha) por el niño purgado
  y por el tutor purgado de esa familia; `privado.datos_bloqueados` lo cuenta para el export del sujeto. Hasta esta
  migración, esa vía no devolvía nada fiscal, y el nombre del niño **no** está congelado en la línea del recibo
  (`lineas_recibo.nino_nombre` solo existe para el niño que cambió de centro).
- Medido en producción el 2026-12-02 (ensayo terminado en RAISE, LF y CRLF iguales).
- Tests: `etiqueta-familia-purgada.rls.test.ts` y `export-por-centro.rls.test.ts` (sus dos niños purgados).

### El titular del mandato cerrado, bajo llave (2026-12-02)

Migración `20270221120000_fix_mandato_titular_bajo_llave`; decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-12-02-*mandato*.md` y `2026-12-02-el-nombre-del-titular-*.md`.

- **El estado:** la purga del titular no toca `mandatos_sepa`, y Dirección seguía leyendo, sin motivo, sus siete
  datos personales: nombre, documento, dirección, nombre tecleado, trazo de la firma, IP y navegador; el PDF del
  mandato los lleva dentro. Medido en producción el 2026-12-02 (ensayo terminado en RAISE).
- **Cerrado** (`privado.mandato_cerrado`, regla c): quien lo firmó está purgado en el centro, o la familia se quedó
  sin nadie (`privado.familia_sin_nadie`, la regla de la etiqueta, que ahora usan las dos). Se calcula al leer. El
  mandato en sí (identificador, estado, últimas cifras, fechas) sigue a la vista: es fiscal.
- **Las sesiones no leen las siete columnas** (`GRANT SELECT` por columnas: 23 de 30). Las piden a
  `titular_mandatos(ids)` (las filas de `mandatos_sepa_select` que no están cerradas). **Cada columna nueva de
  `mandatos_sepa` necesita su `GRANT SELECT (columna)` o su sitio en la función.** Los lectores de la app
  (el alta, `get-mandato-familia`, `get-alta-documentacion`, la cola) pasan por `titularesDeMandatos`; un fallo de esa
  lectura lanza, nunca «sin titular». La lectura del alta salió de la página a `getMandatoDelAlta`.
- **La remesa:** `get_mandatos_remesa` (nombre del titular e IBAN descifrado) solo la ejecuta el servidor; ninguna
  sesión, tampoco la admin a pelo (42501). La ruta del XML autoriza la sesión (la remesa por `remesas_select`, y
  `get_datos_acreedor`) y la llama con el servicio. El fichero lleva el nombre: es para el banco, y cada descarga ya
  queda registrada (decisión del 2026-12-02). El generador no saca un adeudo sin nombre del deudor
  (`sin_titular`, con los identificadores de mandato; y `generarPain008` lanza).
- **El PDF:** ninguna sesión lee el bucket `mandato-sepa` (se quitan sus dos políticas de SELECT). Medido en la CI
  (sonda, 2026-12-02): una URL firmada sobrevive a quitar la política hasta que caduca, y subir sin `upsert` no la
  necesita; así que la única forma de que no haya URLs vivas de un PDF cerrado es que ninguna sesión pueda emitirlas.
  La ruta `/mandato-sepa/[id]` lee los bytes con el servidor tras `abrir_documento_mandato`, que niega el cerrado
  (55000 `mandato_bloqueado`) antes de dejar lectura. Con motivo: `abrir_mandato_bloqueado` (la titular; deja su fila
  en `accesos_datos_bloqueados` y en `lecturas_mandato_sepa`, origen `datos_bloqueados`) y la ruta POST
  `/datos-bloqueados/mandato` (el motivo no va en la URL).
- **Las URLs ya emitidas** (decisiones del 2026-12-02, «la ventana de las URLs firmadas»): medido en la CI, una sesión
  con SELECT firmaba URLs de la duración que quisiera (10 y 100 años, sin recorte), el token va atado a la RUTA y no
  pasa por la RLS al bajarse. Quitar la política no las corta; mover el objeto, o copiarlo y borrar el viejo, sí. Los
  tres PDF de producción pasaron a una ruta nueva en su carpeta (`20270222120000`; Jose copió y borró con la API de
  Storage) y en producción una URL de cada ruta vieja dio 200 antes de borrar y 400 después. **Vale para cualquier
  bucket donde una sesión tenga SELECT**: el día que se cierre otro documento, la misma medida y el mismo cierre.
- **La ruta del PDF cambia solo por una función con nombre** (`20270222120000`): `zz_firma_inmutable` acepta el
  cambio de `documento_path`, y nada más, con el marcador local `app.cambiar_ruta_pdf_mandato` = el id del mandato y
  sin humano; lo pone solo `privado.cambiar_ruta_pdf_mandato` (cerrada a las sesiones y a `service_role`), que exige
  la copia en el bucket con el mismo tamaño y todos o ninguno. Ningún trigger se apaga (la condición de «La llave de
  `postgres`»).
- **Lo bloqueado:** `contenido_bloqueado` da el apartado `titular_mandato` (los siete datos y si hay PDF) por el
  niño de la familia y por quien firmó o fue tutor; `datos_bloqueados` lo cuenta. El export no entrega de un mandato
  cerrado los siete datos ni su `documento_path`.
- **`audit_log`** no cambia: ya excluía los siete datos del mandato (`20261229120000`; medido: 0 filas).
- Medido en producción el 2026-12-02 (ensayo terminado en RAISE, LF y CRLF iguales).
- Tests: `mandato-titular-bajo-llave.rls.test.ts` (el cierre y el control positivo de los lectores), `pdf-mandato-ruta.rls.test.ts` (la ruta por la función y el marcador), `f12b-5-remesas`,
  `f45-remesa-familia`, `f2c2-iban-ultimos4`, `f2c4-domiciliacion-storage-familia`, `prueba-tras-validar` (la cola) y,
  en unit, `preparar-remesa`, `generar-pain008` y la ruta del XML.

### La purga de una cuenta, en una sola transacción (2026-12-02)

Migración `20270223120000_fix_purga_de_la_cuenta_en_una_transaccion`; decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-12-02-la-purga-de-una-cuenta-es-una-sola-transaccion-y-se-revoca-la-decision-b.md`
y las siete del mismo día que cita.

- **El estado:** `purgarUno` tachaba las invitaciones de la persona por `ilike` (`_` y `%` casaban el email de otra
  persona, medido) y dejaba viva la pendiente; si ese UPDATE fallaba, la purga se marcaba igual y la solicitud salía de
  la cola con el email en `audit_log`. La cuenta de Auth la anonimizaba la Admin API, fuera de la transacción.
- **`purgar_sujeto_db`** lee el email de `auth.users` y, en la misma transacción, tacha las invitaciones por el email
  exacto sin mayúsculas y cierra las pendientes con `rejected_at` (el sello de `revocarInvitacionProfe`: aceptarla da
  `invalid`). En su último centro, todas, y anonimiza Auth: email `borrado+<id>@borrado.invalid`, metadatos `{}`,
  `banned_until` a 100 años y el email de `auth.identities.identity_data` (la columna `email` es generada). Si le queda
  otro centro, las de ese centro y Auth no se toca. Si algo falla, no se marca nada: la solicitud sigue en
  `olvido_pendientes`.
- **Se revoca la Decisión B para la cuenta** (`20260614130000`: las partes no transaccionales, antes del commit): la
  app ya no llama a la Admin API ni tacha invitaciones. Storage sigue antes, y es lo único fuera.
- **Escribir en `auth`:** solo esas columnas, con la guarda de md5 normalizado de las dos funciones y la comprobación
  de que `postgres` tiene UPDATE en `auth.users` y `auth.identities`. Medido: con `banned_until`, GoTrue rechaza el
  token y el refresco.
- **«Sin cumplir»:** `peticiones_olvido_centro` devuelve `sin_cumplir` (confirmada, sin purgar, gracia vencida hace
  más de 2 días, no retenida y, la de un usuario, sin bloqueos: lo mismo que `olvido_pendientes`). Dirección la ve
  marcada en `/admin/olvido`.
- **El perfil:** si falla la lectura de las opciones del olvido, dice que no pudo leerlas, en vez de esconder la
  sección.
- Tests: `purga-de-la-cuenta.rls.test.ts`, `purga-cierre.test.ts` y `grupo1b-audit.test.ts`.

### El nombre de la cuenta invitada (2026-12-02)

Migración `20270224120000_fix_nombre_de_la_cuenta_invitada`; decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-12-02-el-nombre-de-la-cuenta-invitada-va-antes-que-la-correspondencia.md` y
`2026-12-02-visto-bueno-al-pr-del-nombre-de-la-cuenta-invitada.md`.

- **El estado:** una invitación a un email sin cuenta crea la cuenta provisional con `inviteUserByEmail`, sin nombre en
  los metadatos, y `handle_new_user` pone en `usuarios.nombre_completo` lo de delante de la arroba. Al aceptar, el
  nombre tecleado iba solo a los metadatos de Auth. Las pantallas leen `usuarios` (la cabecera, el perfil, el
  personal, la mensajería, los anuncios, las autorizaciones, la auditoría…), y la firma de una autorización compara el
  nombre tecleado con `usuarios`: la persona no podía firmar con su nombre real. Medido en producción el 2026-12-02: 6
  cuentas así (3 profes y 3 tutoras legales).
- **Al aceptar** (`acceptInvitationCore`, la cuenta provisional): el nombre y el idioma van también a `usuarios`. Si esa
  escritura falla, se deshace la cuenta (`deshacerCuentaNueva`) y la invitación sigue abierta.
- **Las que ya están:** `privado.corregir_nombre_cuenta_invitada()` (solo `postgres`) pone el nombre de los metadatos
  donde el de `usuarios` es exactamente lo de delante de la arroba y los metadatos traen uno; sin nombre en los
  metadatos, la fila se queda como está. El cambio queda en `audit_log` con su actor.
- Test: `nombre-cuenta-invitada.rls.test.ts` y, en unit, `accept-invitation.stub.test.ts`.

### La correspondencia con Dirección es del centro (2026-12-03)

Migración `20270225120000_fix_correspondencia_del_centro`; decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-12-02-la-persona-dada-de-baja-de-la-direccion-sale-de-sus-hilos.md`,
`2026-12-02-los-hilos-con-direccion-son-del-centro.md`, `2026-12-02-el-export-de-direccion-sigue-a-la-pantalla.md`,
`2026-12-02-lo-que-lee-un-token-ya-emitido-de-una-persona-purgada-se-mide-aparte.md` y las siete del 2026-12-03.

- **El estado:** las policies de `admin_familia` miraban solo `admin_id = auth.uid()` y `tutor_id = auth.uid()`, sin
  rol vivo. Medido en la base efímera (m21): tras `baja_de_direccion`, la directora sin rol seguía leyendo el hilo con
  la familia, escribía y lo reabría (`conversaciones_update_admin_familia` miraba solo `admin_id`); la Dirección viva
  del centro no lo veía. Medido (m23, con la purga de entonces): con un token emitido antes de la purga, la persona
  purgada leía su hilo con Dirección y sus mensajes.
- **Quién está en el hilo:** la Dirección viva del centro (`es_admin`: admin o directora con rol vivo, y el
  superusuario, que ya lee así los hilos profe↔familia) y la familia del hilo mientras sea tutora en el centro
  (`es_tutor_en_centro`: un vínculo vivo con un niño vivo del centro, el criterio que ya pedía abrirlo). Lo mismo
  para leer el hilo (`conversaciones_select`), leer y escribir mensajes (`puede_participar_conversacion`,
  `puede_postear_en_conversacion`), reabrirlo (`conversaciones_update_admin_familia`) y anular un mensaje propio en
  sus 5 minutos (`mensajes_update_autor`, que antes solo miraba al autor). La persona dada de baja de la Dirección, y
  la purgada con su token todavía vivo, no pasan.
- **Uno por familia y centro:** índice único `idx_conv_admin_familia_tutor_centro_unique (tutor_id, centro_id)`.
  `admin_id` es quién lo abrió. Abrir con una familia que ya tiene hilo en el centro lo reabre, lo abriera quien lo
  abriera (`abrirConversacionAdminFamiliaCore`).
- **El hilo no cambia de dueño:** con el UPDATE abierto a toda la Dirección, cambiar `tutor_id` se llevaría el hilo,
  con sus mensajes, a otra familia. `privado.conversaciones_admin_familia_inmutable` (trigger `BEFORE UPDATE`, cerrada
  a todos) no deja cambiar el tipo, `admin_id`, `tutor_id`, `centro_id` ni `nino_id` de un hilo `admin_familia`
  (23514, HINT `hilo_inmutable`).
- **En la app:** la pestaña Dirección, el contador de no leídos y el detalle leen el hilo del centro, no el de quien lo
  abrió; en el detalle, quien no es la familia del hilo es Dirección. El aviso de un mensaje de la familia va a toda
  la Dirección viva del centro (filas vivas `admin` y `directora`); el de Dirección, a la familia solo si sigue siendo
  tutora en el centro, preguntado a la base (`destinatariosDeAdminFamilia`). A la exdirectora no le llega nada.
- **El export:** el de Dirección lee con la sesión y sigue a la pantalla: trae el hilo que abrió otra persona de
  Dirección. La familia que ya no tiene un niño vivo en el centro pierde el hilo en pantalla y su `/export/me` se lo
  sigue entregando (art. 15): lo lee con el servicio por `tutor_id`, dentro de su alcance, que incluye el centro de
  cualquier hilo suyo.
- **Lo que lee una persona purgada con un token ya emitido** (el token vale hasta que caduca, hasta 1 hora: medido en
  m22, ni la Admin API ni `banned_until` lo cortan frente a la API). Medido en `correspondencia-del-centro.rls.test.ts`
  con la purga de `20270223120000` y un censo de cada tabla y vista de `public` que `authenticated` puede leer, frente
  a una cuenta sin nada: su hilo con Dirección y sus mensajes, ya no. Lee **sus propias filas dadas de baja: 2 de
  `roles_usuario` (profe y tutor legal), 1 de `vinculos_familiares` y 1 de `profes_aulas`**, y nada más. Es la persona
  leyendo lo suyo, ya dado de baja, sin nada de otra persona: **no es un defecto** (decisión
  `2026-12-03-m23-sus-propias-filas-no-son-nada-ajeno.md`), y no se toca. El censo se pone rojo si aparece otra.
- Medido en producción el 2026-12-03 (ensayo terminado en RAISE, con datos sintéticos en CEI Ejemplo: la baja con la
  sesión de la admin real; LF y CRLF iguales; aplicada dos veces, salta la guarda previa).
- Tests: `correspondencia-del-centro.rls.test.ts`, `admin-family-messaging.rls.test.ts`,
  `export-por-centro.rls.test.ts` y, en unit, `destinatarios-admin-familia.test.ts` y `enviar-mensaje-admin-push.test.ts`.

### Lo que queda del censo C (2026-12-03, PR 2)

Migración `20270226120000_fix_lo_que_queda_censo_c`; decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-12-03-*.md` (las del PR 2, entre ellas `el-pr-2-cierra-el-censo-c`,
`los-7-de-la-forma-d-entran-en-el-pr-2` y las cuatro de producto de ese día). Con ella se cierra el censo C.

- **La forma (d) en la columna:** catorce DEFAULT que guardaban un valor como si alguien lo hubiera elegido se
  quitan: `biberones.tomado_completo`, `profes_aulas.tipo_personal_aula` y `fecha_inicio`, `lineas_recibo.cantidad`,
  cuatro de `conceptos_cobro` (`signo`, `ambito`, `aplicacion`, `tipo_valor`), `ninos.requiere_ambos_firmantes` e
  `idioma_principal`, `familias.metodo_pago`, `asignacion_concepto.cantidad_default` y `metodo_firma` de
  `firmas_autorizacion` y `consentimientos`. Quien no manda la columna falla (NOT NULL) en vez de guardar lo que nadie
  eligió. `ninos.idioma_principal` y `familias.metodo_pago` admiten NULL: «sin contestar» y «sin elegir». Los
  escritores de la base que no la mandaban se reescriben desde su definición viva (guarda de md5 normalizado):
  `crear_o_anadir_a_familia` (el niño con `requiere_ambos_firmantes = false`, «a priori es un tutor», a la vista; sin
  idioma ni método), las cuatro de asignaciones (`cantidad_default = 1`), `firma_imagen_sync` (copia el método de la
  firma), y `registrar_mandato_sepa` y `decidir_mandato_propuesto` (el mandato firmado o aprobado domicilia a la
  familia SIN método elegido, por cualquier camino). La familia de producción que nació «efectivo» sin que nadie lo
  eligiera, sin mandato, recibos ni matrícula activada, vuelve a NULL. Los que quedan, cada uno con su motivo, en
  `forma-d-en-la-columna.rls.test.ts`; los `.default(` de zod, en `forma-d-en-zod.test.ts`.
- **`get_info_medica_emergencia`** lanza «No autorizado» con 42501 y «Niño no encontrado» con P0002: el export del
  art. 15 distingue «no puede verla» (la nota) de «no se pudo leer» (el export no sale) por el código.
- **`resolver_desborde_beca(desborde, vía, restos)`** (`SECURITY INVOKER`, solo `authenticated`): reclama el desborde y
  aplica su efecto en una transacción (transferencia, o diferir con los restos repartidos que tienen que sumar el
  exceso, HINT `descuadre`). Antes la app lo marcaba resuelto y aplicaba después: si el efecto fallaba y la vuelta
  atrás también, quedaba resuelto sin aplicar y nadie podía reintentarlo.
- **`avisos_plataforma`**: lo que solo iba a Sentry y solo puede resolver quien opera (el intento de entrada que no se
  apuntó, el avatar de una cuenta borrada, el export sin registrar, la pasada de retención con fallos). La escribe
  `avisar_plataforma`, solo el servidor (una sesión, 42501); uno abierto por tipo y clave, que suma `veces`. La lee
  solo el superusuario (RLS `is_superadmin()`) en `/plataforma`, y la cierra con `resolver_aviso_plataforma`. Con
  ella se enciende la forma 7 de `nido/lectura-mira-el-error` (`soloASentry`): ningún sitio queda sin `// aviso:` ni
  `// basta-sentry:` (recuento exacto en `marcas-de-sentry.test.ts`).
- **El superusuario no tiene roles propios** (ADR-0061): `roles_usuario_sin_superusuario` y
  `platform_admins_sin_roles` (23514, HINT `superusuario_con_rol`).
- **Ningún rol vivo sin el acuse de la cuenta**: `roles_usuario_con_acuse` (`SECURITY DEFINER`, para que la lectura de
  `consentimientos` no pase por la RLS de quien inserta) no deja dar un rol vivo (insertarlo, reactivarlo o cambiarlo
  de cuenta) a quien no tiene términos y privacidad sin revocar (23514, HINT `sin_acuse`). Cubre el panel de Supabase
  y las migraciones. Las filas vivas que ya están sin acuse (2 en producción) no se tocan: la puerta del acuse se lo
  pide al entrar. La app traduce las dos HINT (`errorDeLaCuenta`) y la cuenta nueva registra el acuse antes del rol.
- Medido en producción el 2026-12-03 (ensayo terminado en RAISE, con datos sintéticos: centro, cuentas, familias y
  niño creados en la transacción; LF y CRLF iguales; aplicada dos veces, salta la guarda previa).
- **Orden de despliegue** (decisión del 2026-12-03): la app primero y la migración justo después. En el intervalo
  fallan, a la vista, resolver un desborde de beca, el export de un tutor sin permiso médico y la lista de avisos de
  `/plataforma`; al revés se romperían cuatro flujos de la app vieja.
- Tests: `forma-d-en-la-columna`, `desborde-beca-atomico`, `ficha-medica-codigos`, `avisos-plataforma`,
  `superusuario-sin-roles`, `acuse-al-dar-un-rol`, `forma-d-funciones` y `metodo-pago-familia` (`.rls.test.ts`), y en
  unit `forma-d-en-zod`, `marcas-de-sentry`, `barridos-con-fallos` y los de los formularios en blanco.

### Lo apuntado fuera del censo C (2026-12-03, PR 3)

Migración `20270227120000_fix_lo_apuntado_fuera_del_censo`; decisión
`docs/specs/fallos-leidos-c/decisiones/2026-12-03-lo-apuntado-fuera-del-censo-va-en-un-pr-corto.md`.

- **`lineas_recibo.origen` sin DEFAULT** (la forma (d), y de dinero): `crear_recibo_esporadico` guardaba
  `'automatico'` en las líneas que teclea Dirección, y `resolver_devolucion` en las dos del re-giro. El motor no toca
  esos recibos, pero la pantalla solo deja tocar las líneas `manual`. Ahora el motor (`generar_recibos_mes`) escribe
  `'automatico'` en sus 11 líneas y todo lo demás es `'manual'`, como ya lo eran el arrastre, el sobrante y el cargo
  puntual (`COMMENT` de la columna). En producción no había ninguna línea mal marcada (la guarda previa lo exige).
- **`matriculas.estado` sin DEFAULT**: nacía `'activa'`, la que se cobra, sin que nadie lo dijera. Quien la escribe dice
  el estado (`cambiar-aula` desde este PR; las funciones y `proponer-matriculas` ya lo hacían).
- **`usuarios.idioma_preferido` sin DEFAULT, y `handle_new_user` sin `'es'` de reserva**: una cuenta sin idioma en los
  metadatos no nace (23502, HINT `sin_idioma`), tampoco desde el panel de Supabase. Los tres caminos que crean cuentas
  lo mandan: la invitación (el idioma a la vista, con el castellano propuesto), aceptarla (lo elige la persona) y el
  tutor que da de alta Dirección.
- **`acuses_alta.metodo` sin DEFAULT**: no tiene escritor; si vuelve a tenerlo, lo manda.
- **El aviso `cuenta_auth_sin_borrar`**: si al borrar una cuenta de Auth fallan el borrado y la anonimización,
  `cuentas_auth_huerfanas` ya no la encuentra; `borrarCuentasDeAuth` lo deja en el panel de plataforma.
- **El guard `forma-d-en-la-columna`** ya no tiene las categorías «dudosa» ni «sin escritor»: los cuatro que quedaban
  en ellas se quitaron.
- **No son defectos** (decisión del 2026-12-03, `…-el-cheque-guarderia-y-el-42501-de-la-beca-no-son-defectos.md`): el
  cheque guardería en la ficha de la familia, y el 42501 de `resolver_desborde_beca` que una sesión no alcanza (son dos
  cerrojos).
- **Orden de despliegue:** la app primero y la migración justo después. Con la migración antes, la app vieja no puede
  cambiar a un niño de aula (no manda el estado).
- Medido en producción el 2026-12-03 (ensayo terminado en RAISE, con datos sintéticos; LF y CRLF iguales; aplicada dos
  veces, salta la guarda previa). El re-giro lo mide la CI (`historial-recibos-familia`): exige un mandato SEPA activo.
- Tests: `lo-apuntado-fuera-del-censo.rls.test.ts`, `forma-d-en-la-columna.rls.test.ts`,
  `f43-motor-recibos-familia.rls.test.ts`, `historial-recibos-familia.rls.test.ts`, `correos-auth-idioma.rls.test.ts` y,
  en unit, `cuenta-auth-sin-borrar.test.ts` y `marcas-de-sentry.test.ts`.

### El barrido de huérfanos de los 8 buckets de adjuntos (censo C, #549)

Migración `20270211120000_feat_barrido_adjuntos_huerfanos`; spec `docs/specs/fallos-leidos-c.md`, «el barrido
de los 8 buckets» (2026-11-25) y «quién alerta y quién cuenta» (2026-11-26).

- **`adjuntos_huerfanos()`** (`SECURITY DEFINER`, solo `service_role`; una sesión recibe 42501): los objetos
  de `ninos-fotos`, `usuarios-fotos`, `libro-familia`, `sip-ninos`, `dni-tutores`, `justificantes-gestion`,
  `documentos-centro` y `recogida-adjuntos`, de más de un día, que ninguna fila nombra. Las filas se miran
  todas (también las borradas en blando y las de otros centros): ante la duda, el fichero se queda. Las
  miniaturas cuentan como nombradas con su original, y un cambio pendiente sin decidir nombra su documento.
- **El cron** (`barrerAdjuntosHuerfanos`, paso 11d) los cuenta y los borra; `retencion_pasadas` lleva la
  clave decimosexta, `adjuntosHuerfanos`. Avisa por Sentry, con el bucket y el número y sin la ruta: los
  huérfanos de los seis buckets con datos personales o prueba (también en simulación), y **siempre** un
  borrado que falla en cualquiera de los 8. Un borrado no se da por hecho por la respuesta de Storage: lo que
  no vuelve en ella se busca otra vez en la lista.
- **La purga del art. 17** recoge también los huérfanos del sujeto, sin esperar al barrido: la foto de perfil y
  los DNI de la carpeta del niño, por carpeta; y en las carpetas donde vive el DNI de un tutor, lo que no es el
  DNI de nadie. Lo que nombra el DNI de otra persona (un perfil de tutor, también sin cuenta, o un cambio
  pendiente suyo) se queda. Los listados de Storage van página a página (sin `limit`, `list` da 100).
- **Una columna con forma de ruta nueva** sin sitio en la función, o fuera con su motivo, pone roja
  `adjuntos-huerfanos.rls.test.ts`. Las de jsonb (`firmas_autorizacion.datos`, `cambios_pendientes.payload`)
  están declaradas a mano: una nueva de jsonb no la ve ese test.
- Medido en producción el 2026-11-28 (ensayo terminado en RAISE, LF y CRLF iguales; aplicada dos veces, salta
  la guarda previa): 0 huérfanos en los 8, 12 objetos.
- Tests: `adjuntos-huerfanos.rls.test.ts`, `huerfano-sobrevive-olvido.test.ts`, `adjuntos-huerfanos.test.ts` y
  `fuentes-adjuntos-lecturas-caidas.test.ts`.

### Los documentos del centro (serie de altas, fase 3, 3a)

Migración `20270101120000_feat_documentos_centro`; spec `docs/specs/altas-serie.md`, «Fase 3».

- **Las tablas** `documentos_centro` y `documentos_centro_versiones`: RLS sin políticas y sin
  privilegios para nadie, tampoco `service_role`. Solo las funciones.
- **Las funciones son de la admin del centro (J1):** `crear_documento_centro`,
  `editar_documento_centro`, `registrar_version_documento`, `borrar_version_documento` y
  `documentos_centro_admin` (`SECURITY DEFINER`, `EXECUTE` solo para `authenticated`). Todas pasan
  por `privado.documentos_centro_puerta`, que exige sesión y `privado.es_responsable` del centro; la
  directora, la profe y cualquiera de fuera reciben 42501. La guarda posterior comprueba que cada una
  pasa por la puerta.
- **El bucket `documentos-centro`**: privado, PDF, 10 MB, sin políticas en `storage.objects`. Sube
  el servidor con el servicio, tras comprobar la sesión (`usuarioResponsableEn`); el fichero se llama
  por el sha256 de los bytes subidos. Registrar comprueba la ruta y que el objeto está, con su tamaño
  y su tipo.
- **Varias versiones vivas a la vez:** no hay «la vigente» de un documento, hay la vigente **de cada
  curso** (la de número mayor de ese documento y ese curso); `documentos_centro_admin` la marca así.
- **Una versión no cambia nunca**, tampoco para `service_role`, ni para `postgres` mientras los
  triggers estén puestos y encendidos ([su llave](#la-llave-de-postgres)): `documentos_centro_versiones_defensa` impide todo
  `UPDATE` de la fila y el `DELETE` salvo con el marcador local `app.borrar_version_documento` = su
  id, que solo pone `borrar_version_documento` (J5: sin firmas, con su evento). En `storage.objects`,
  `documentos_centro_objeto_defensa` (solo `bucket_id = 'documentos-centro'` y solo sobre un objeto al
  que apunta una versión) impide sustituirlo, moverlo o borrarlo, también a `service_role`. Deja
  pasar la lectura: ignora `updated_at`, `last_accessed_at` y las columnas generadas
  (`path_tokens`), leídas del catálogo.
- **`postgres` conserva la llave sobre los dos triggers**, también el de `storage.objects`
  ([su llave](#la-llave-de-postgres)). Ningún guion la usa sobre estas tablas: la limpieza de los tests borra versiones como
  `postgres`, pero por el marcador de la función.
- **J2 y J6, en la base:** el curso de una versión es obligatorio en un documento de curso y
  prohibido en otro, del centro y no cerrado (23514); «de curso» no cambia en un documento con
  versiones (23514, `de_curso_fijo`).
- Test: `src/test/rls/documentos-centro.rls.test.ts`.

### Las firmas de los documentos del centro (serie de altas, fase 3, 3b)

Migración `20270102120000_feat_firmas_documentos_centro`; spec `docs/specs/altas-serie.md`, «3b».

- **`firmas_documentos_centro`**: `SELECT` para `authenticated` y nada más (ni `INSERT`, `UPDATE`
  ni `DELETE`; `service_role`, nada). La política `firmas_documentos_centro_select`: quien firmó, los
  tutores del niño (`es_tutor_de`) y la Dirección del centro (`es_admin`). La profe no. Nadie
  escribe con sesión: la función de firmar es del paso 2.
- **El bloqueo de la retención**: la misma `bloqueo_retencion` `RESTRICTIVE` que
  `firmas_autorizacion` (`NOT privado.firma_bloqueada(nino_id, firmante_id)`). La guarda posterior
  comprueba que son esas dos políticas y nada más.
- **Con el dedo o en persona** (`metodo_firma`): con el dedo, el tutor y su trazo; en persona,
  Dirección la registra con rol `admin` y sin trazo, y la prueba es el papel
  (`firmas_documentos_centro_forma_por_metodo`). La tabla lo dice en su `COMMENT`.
- **La firma no cambia nunca** (`privado.firma_documento_defensa`, `firma_inmutable`), y la copia
  de lo firmado (título, número, curso, `sha256`) la pone el trigger desde la versión. El niño
  tiene que ser del centro del documento (`centro_ajeno`, 23514).
- **Una versión firmada no se borra nunca, tampoco con la llave de `postgres`**: los dos primeros
  triggers `ENABLE ALWAYS` del esquema, `documentos_centro_versiones_firmada` (fila) y
  `documentos_centro_versiones_firmada_truncate` (sentencia), con `privado.version_documento_firmada`
  (`version_firmada`, 23503). Disparan también en `session_replication_role = replica`, donde el
  `RESTRICT` de la clave no. **No se quitan ni se pasan a `ENABLE` al refactorizar**: son lo único
  que sostiene el J5. La guarda previa exige que sean los primeros ALWAYS de `public`, y la posterior
  que sigan en `A`. `borrar_version_documento` (3a) contesta lo mismo, y la app lo dice
  (`documentos_centro.errors.version_firmada`).
- **La retención** pasa por las mismas funciones que la de `firmas_autorizacion`, reescritas desde
  su definición viva (guarda de md5 normalizado): `datos_bloqueados`, `contenido_bloqueado`,
  `queda_conservado_nino`, `quedan_firmas_usuario`, `destruir_firmas_nino`, `_claves_pii_nino` y
  `audit_trigger_function`.
- Test: `src/test/rls/firmas-documentos-centro.rls.test.ts`.

### La pantalla de la admin (serie de altas, fase 3, 3c)

Sin migración; spec `docs/specs/altas-serie.md`, «3c». `/admin/documentos-centro`.

- **Solo la admin del centro (J1)**: la página y la entrada del menú exigen `esResponsable`, el mismo
  criterio que `privado.es_responsable`. Una directora no las tiene, y si llega, la base le contesta
  42501 en cada función del 3a.
- **Lo que lee, con la sesión de la admin**: la lista de `documentos_centro_admin`, los cursos del
  centro y, para enseñar cuántas firmas tiene cada versión, `version_id` de
  `firmas_documentos_centro` (la Dirección la lee, 3b). Si una de las tres lecturas falla no hay
  pantalla: una lista vacía diría «no hay documentos», y unas firmas vacías ofrecerían borrar una
  versión firmada. El botón de borrar sale solo con cero firmas visibles, pero no es la regla: la base
  vuelve a mirarlo (`version_firmada`), también con una firma que la admin no ve porque está
  bloqueada.
- **Ver el PDF** (`/{locale}/admin/documentos-centro/version/{id}?centro=…`): un enlace firmado de
  60 segundos con el servicio, solo si la versión está en la lista de la admin para ese centro
  (`enlaceVersionDocumento`). La ruta sale de la lista, no de lo que manda el navegador.
- **Crear y editar** van por `crear_documento_centro` y `editar_documento_centro` con la sesión. Un
  23505 ahí solo puede ser el título repetido (`documentos_centro_titulo_vivo`); fuera de esas dos
  funciones no se traduce así.
- Test: `src/test/rls/documentos-centro-pantalla.rls.test.ts`.

### El fondo de la ficha y del mandato (punto 9, pieza 1: la pantalla)

Migración `20270305120000_feat_plantillas_fondo`; decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-12-22-las-plantillas-de-la-ficha-y-del-mandato.md` y las cinco
`2026-12-22-fondo-*.md`.

- **El fondo** es el PDF del centro sobre el que se componen la ficha de solicitud v2 y el mandato SEPA v4. Lleva el
  nombre de un centro real: no entra en el repositorio, lo sube la admin del centro.
- **La tabla `plantillas_fondo`**: RLS sin políticas y sin privilegios para nadie, tampoco `service_role`. Solo sus
  dos funciones, `registrar_plantilla_fondo` y `plantillas_fondo_admin` (`SECURITY DEFINER`, `EXECUTE` solo para
  `authenticated`), que pasan por `privado.documentos_centro_puerta` (sesión y `privado.es_responsable` del centro):
  la directora, la profe y cualquiera de fuera reciben 42501.
- **El bucket `plantillas-fondo`**: privado, PDF, 10 MB, sin políticas. Sube el servidor con el servicio tras
  comprobar la sesión (`usuarioResponsableEn`) y el PDF entero: que empieza por `%PDF-`, que se abre, y las páginas y
  medidas de su plantilla (A4 vertical, 2 páginas). Un rechazo dice lo que se esperaba y lo que llegó. El fichero se
  llama por su sha256; registrar comprueba la ruta, el tamaño y el tipo.
- **Un fondo no cambia ni se borra nunca**, tampoco para `service_role` (no `postgres`: [su
  llave](#la-llave-de-postgres)): ni la fila (`plantillas_fondo_defensa`, UPDATE y DELETE) ni su fichero
  (`plantillas_fondo_objeto_defensa` en `storage.objects`, solo sobre un objeto que nombra una fila). Una ficha
  firmada se vuelve a componer con su fondo cada vez que se descarga: un fondo borrado sería un documento firmado que
  ya no se puede enseñar. El fichero que ninguna fila nombra (una subida cuyo registro falló) sí se borra, y lo borra
  la propia subida.
- **Ningún barrido llega al bucket** (medido el 2026-12-22): el barrido de huérfanos recorre una lista fija de 8
  buckets (`BUCKETS_BARRIDOS` y `adjuntos_huerfanos`), el olvido sus `FUENTES_ADJUNTOS` y la retención sus
  `FUENTES_RETENCION`, y ninguna nombra `plantillas-fondo`. `documentos-centro`, en cambio, sí se barre: un fondo
  guardado allí, sin versión que lo nombre, se habría borrado a las 24 horas. El guard
  `fondo-fuera-del-barrido.test.ts` se pone rojo si alguna lista o algún fichero que borra en Storage lo nombra, y
  `plantillas-fondo.rls.test.ts` mide con el barrido real y con el borrado del servicio que el fondo sigue ahí.
- **Sin fondo**, la firma sigue con la ficha v1 y el mandato v3 (decisión del 2026-12-22): un centro recién creado da
  altas sin subir nada.
- Test: `plantillas-fondo.rls.test.ts`, y en unit `comprobar.test.ts` y `fondo-fuera-del-barrido.test.ts`.

### La ficha firma sobre el fondo (punto 9, pieza 2)

Migración `20270306120000_feat_ficha_firma_sobre_el_fondo`; decisiones
`docs/specs/fallos-leidos-c/decisiones/2026-12-22-fondo-*.md`.

- **`firmas_ficha.plantilla_fondo_id`**: el fondo sobre el que se firmó. La plantilla 1 va sin fondo y la 2 con él
  (CHECK `firmas_ficha_fondo_por_plantilla`); FK `RESTRICT` a `plantillas_fondo`. **Cerrada para la sesión**, sin
  `GRANT`: sale solo por `leer_ficha_firmada`, con el sha256 y la ruta del fondo (`fondo_sha256`, `fondo_ruta`; NULL
  en la 1). La sesión sigue leyendo las diez columnas de la 10b-3. Con la columna, la tabla cruza el niño con el
  fondo y lleva su `zz_centro_coherente` (`privado.firmas_ficha_centro_coherente`): los dos, del mismo centro, para
  cualquier escritor (23514 HINT `centro_ajeno`).
- **La firma** (`privado.firmar_ficha_comun`, reescrita desde su definición viva con la guarda de md5 normalizado):
  con fondo de ficha vigente en el centro (`privado.fondo_vigente`, el último subido, cerrada a todos), la plantilla
  del fondo y ese fondo; sin él, la 1, como antes. Nunca bloquea, y el sello no cambia: la plantilla no entra en
  `privado.ficha_hash`. Lo firmado sigue con su fondo aunque se suba otro.
- **Ver para firmar** (`ficha_para_firmar`, reescrita desde su definición viva con la misma guarda) dice en
  `plantilla_pdf_version` la plantilla con la que se firmaría en ese momento, con la regla de la firma; hasta aquí
  decía siempre la 1. Si entre ver y firmar se sube un fondo, la firma usa el nuevo: la plantilla no está en el sello.
- **La descarga** baja el fondo con `bajarFondoDeFirma`, solo con `download`, y si sus bytes no dan el sha256 de la
  firma no compone nada (500). La ruta de la copia, su lectura y las plantillas siguen sin Storage (10c).
- **`fondo_vigente_mandato(centro)`** (`SECURITY DEFINER`, solo `service_role`): el sha256 y la ruta del fondo
  vigente del mandato, para que el servidor componga el mandato v4. Una sesión, 42501. El mandato no guarda su fondo
  (decisión `2026-12-22-fondo-el-mandato-no-guarda-su-fondo.md`): su PDF se guarda y su sha256 ya está en el sello.
- **El mandato firma sobre el fondo** (`firmarMandatoDigital`): con fondo de mandato vigente, el servidor lo baja con
  `bajarFondoDeFirma`, compone la plantilla 4 y la registra con `plantilla_pdf_version = 4` y `documento_idioma =
'es'`, que es la lengua del documento del centro (decisión `2026-12-22-fondo-el-mandato-v4-esta-en-castellano.md`);
  la pantalla lo dice antes de firmar, en es, en y va (`alta.sepa.documento_en_castellano`, en el paso SEPA del alta y
  en el diálogo de Recibos; no en el alta en papel). Sin fondo, la v3 en el idioma de la página, como antes. **Si el
  centro tiene fondo y no se puede leer** (la consulta falla, Storage no lo da o su sha256 no casa), la firma no
  entra: nada se sube ni se registra, `logger.error` y la familia ve el error de guardado de siempre (decisión
  `2026-12-22-fondo-del-mandato-que-no-se-lee-no-firma.md`). La base solo pide `plantilla_pdf_version >= 1`, y el
  sello que recalcula lleva la plantilla y el idioma.
- Test: `ficha-fondo.rls.test.ts` y `mandato-v4-sobre-fondo.rls.test.ts` (la base acepta la plantilla 4 en castellano
  y el fichero es esa plantilla sobre ese fondo), y en unit `bajar-fondo-de-firma.test.ts`, `plantillas.test.ts`,
  `firmar-mandato-sobre-fondo.test.ts`, y `ficha-pdf/__tests__/v2.test.ts` y `mandato-pdf-v4.test.ts` (el dorado, el
  determinismo y cada dato en su sitio).

### Firmar los documentos del centro (serie de altas, fase 4, 4a)

Migración `20270103120000_feat_firmar_documentos_centro`; spec `docs/specs/altas-serie.md`, «Fase 4».

- **`privado.documentos_del_nino(niño)`**: lo que le toca firmar, con su estado (`falta_documento`,
  `por_firmar` con `disponible_desde`, o `firmado`, de cualquier versión del mismo documento y curso
  salvo que una posterior pidiera volver a firmar (4d):
  J4). Sin puerta propia: cerrada a todas las sesiones y a `service_role`, la llaman las funciones de
  abajo después de la suya.
- **Leer:** `documentos_firma_nino(niño)` (`es_tutor_legal_de` o `es_admin` del centro del niño) y
  `documentos_firma_centro(centro)` (`es_admin`, y con el centro NULL, 42501). El autorizado y la
  profe, 42501.
- **Firmar:** `firmar_documento_centro` (el tutor legal, con el dedo) y
  `registrar_firma_documento_presencial` (`es_admin AND NOT is_superadmin()`, sin trazo, rol
  `admin`). Las dos solo sobre la versión vigente que le toca al niño y está por firmar
  (`privado.version_por_firmar`: `version_no_vigente`, `ya_firmado`), y con un cerrojo por niño, para
  que dos tutores a la vez no firmen dos veces. La fila la escribe la función: la tabla sigue sin
  `INSERT` para nadie (3b).
- **El PDF:** `ruta_version_documento_nino` da la ruta de una versión que le toca o que ya firmó, a
  quien puede leer sus documentos. A cualquier otra cosa, 42501, sin decir por qué.
- **Las cinco** son `SECURITY DEFINER` con `EXECUTE` solo para `authenticated`; la guarda posterior
  comprueba eso y que cada una tiene su puerta.
- **U-3 en la base:** `marcar_matricula_lista` exige el acuse médico de quien cierra **para ese
  niño** (`consentimientos.nino_id`), como `finalizarAlta` desde U-3. Antes bastaba el de cualquier
  niño (`tiene_consentimiento`): una llamada directa cerraba el alta del 2.º hijo con el acuse del
  1.º (medido en producción el 2026-11-05, en un ensayo terminado en RAISE).
- Test: `src/test/rls/firmar-documentos-centro.rls.test.ts`.

### El alta se cierra con los documentos firmados (serie de altas, fase 4, 4b-2)

Migración `20270109120000_feat_alta_cierra_con_documentos_firmados`; spec `docs/specs/altas-serie.md`,
«4b» y «Decisiones (2026-11-06)».

- **La puerta en la base:** `marcar_matricula_lista`, con la matrícula pendiente, rechaza (P0001,
  HINT `documentos_por_firmar`) si `privado.documentos_del_nino` da algún documento obligatorio
  `por_firmar`, también a la Dirección. Uno que el centro no ha subido (`falta_documento`) no frena
  (P-6), ni uno opcional: hasta que el centro suba sus normas, el alta se cierra sin ellas, el único
  momento de la historia del producto en que pasa. La app (`finalizarAlta`, `frenaElAlta`) aplica la
  misma regla antes de llamar, y ante el HINT dice lo que falta.
- **La casilla de las normas, cerrada:** `acuses_alta` ya no tiene política de INSERT y
  `authenticated` no tiene el privilegio; cada cerrojo basta solo (ensayo en producción, terminado en
  RAISE, quitándolos de uno en uno). `service_role` conserva el INSERT: ningún código de la app
  escribe ahí y los tests montan con él el histórico. Las filas se quedan y se siguen leyendo
  (`acuses_alta_select`).
- Medido en producción el 2026-11-06 (ensayo terminado en RAISE, LF y CRLF, sobre el alta pendiente
  de CEI Ejemplo con tres documentos creados dentro): antes, la tutora y la admin cerraban con un
  obligatorio por firmar y la tutora marcaba la casilla; después, las dos reciben
  `documentos_por_firmar`, firmado el obligatorio cierra (con uno sin subir y uno opcional
  pendientes), y la casilla da 42501.
- Test: `src/test/rls/alta-cierra-documentos.rls.test.ts` y `acuses-alta-cerrada.rls.test.ts`.

### La refirma (serie de altas, fase 4, 4d)

Migración `20270111120000_feat_refirma_documentos_centro`; spec `docs/specs/altas-serie.md`, «4d».

- **Pedirlo es de la admin del centro, al subir:** `registrar_version_documento` gana
  `p_pide_refirma` (DEFAULT `false`, para la app de antes) y sigue pasando por
  `privado.documentos_centro_puerta`. En la primera versión de ese documento y curso, P0001
  `sin_version_anterior`; NULL, 22023. `EXECUTE` solo para `authenticated`, como antes: la tutora
  recibe 42501 de la puerta, y `service_role`, sin privilegio.
- **Qué firma vale:** `privado.documentos_del_nino` da `firmado` solo si la versión firmada es la
  misma o posterior a la última con `pide_refirma`. Si no, `por_firmar` con la firma de antes en
  `firma_id`. Firmar (`privado.version_por_firmar`), la puerta del cierre (`marcar_matricula_lista`),
  el PDF y las lecturas de los inicios leen de ahí: ninguna cambia.
- Medido en producción el 2026-11-07 (ensayo terminado en RAISE, LF y CRLF, sobre el alta pendiente
  de CEI Ejemplo con tres documentos creados dentro): antes, una versión corregida no podía pedir nada
  y la firma seguía valiendo; después, pedirlo devuelve a la tutora a «por firmar» la vigente, el
  cierre se frena (`documentos_por_firmar`) hasta que firma la vigente, y subir con cuatro argumentos
  no pide nada.
- Test: `src/test/rls/refirma-documentos.rls.test.ts`.

### Campos del niño (serie de altas, fase 5, 5a)

Migración `20270112120000_feat_campos_nino_base`; spec `docs/specs/altas-serie.md`, «Fase 5».

- **`apellidos` y `apellidos_nino`, derivadas por la base** (columnas generadas de los dos apellidos):
  nadie las escribe, tampoco la Dirección ni `service_role` (428C9). Es el principio de «Rutas e
  identificadores del cliente: se validan en la BD contra la fila» (#507): lo que la base puede
  derivar, no lo acepta del cliente. Los dos apellidos los escribe quien los sabe, en dos casillas, y
  nadie los parte.
- **Quién escribe los campos nuevos:** la tutora legal por `actualizar_identidad_nino_tutor`
  (`es_tutor_legal_de`; firma nueva, `EXECUTE` solo para `authenticated` y `service_role`), la
  provincia por `actualizar_familia_nino` (con su regla de siempre: con el alta validada, la tutora va
  a la cola) y la Dirección directamente (`ninos_admin_all`). Las reglas de cada campo son CHECK, así
  que valen por los tres caminos: el DNI o NIE con su letra (`privado.dni_nie_valido`), los hermanos
  juntos y en rango, «otro» con su texto y el texto solo con «otro», el segundo apellido solo con el
  primero.
- **Un CHECK que da NULL deja pasar la fila.** Las dos reglas en pareja (hermanos y «otro») escriben
  el `IS NOT NULL` a la vista; sin él, el ensayo midió que «otro» sin texto entraba.
- **La purga** (`privado.purgar_nino`) los borra, y `_claves_pii_nino` los redacta de `audit_log`
  (también los dos apellidos del prospecto).
- **Cerrado el 2026-11-08** (la sección siguiente): `actualizar_identidad_nino_tutor` no miraba si el
  alta estaba validada, y la tutora legal cambiaba la identidad de su hijo sin pasar por la cola.
- Test: `src/test/rls/campos-nino-base.rls.test.ts`.

### La puerta de identidad (serie de altas, entre la 5a y la 5b)

Migración `20270113120000_fix_puerta_identidad_nino`; spec `docs/specs/altas-serie.md`, «La puerta de
identidad».

- **Con el alta validada** (`alta_validada_de_nino`), `actualizar_identidad_nino_tutor` rechaza con
  42501 y HINT `cola_validacion` un CAMBIO en los ocho campos que identifican al niño. Mandar el mismo
  valor no es un cambio: se compara con las mismas expresiones que el UPDATE. Los otros seis campos
  siguen directos; sin el alta validada, todo directo. La Dirección no pasa por esta función: escribe
  la ficha directamente (`ninos_admin_all`), y así aplica la cola al aprobar.
- **La cola es la vía** (`cambios_pendientes`, entidad `ninos_identidad`): la escribe la tutora legal
  con su sesión (`cambios_pendientes_insert`) y la aprueba la Dirección, que la aplica con su sesión.
  La entrada lleva el DNI: la auditoría no copia el payload y `privado.purgar_nino` borra las
  entradas del niño (la guarda posterior mira las dos cosas).
- Medido en producción el 2026-11-08 (ensayo terminado en RAISE, LF y CRLF).
- Test: `src/test/rls/campos-nino-puerta.rls.test.ts`.

### El alta exige los datos del niño, y la Dirección los escribe (serie de altas, fase 5b)

Migración `20270114120000_feat_alta_exige_datos_nino`; spec `docs/specs/altas-serie.md`, «5b».

- **`marcar_matricula_lista`**, con la matrícula pendiente, frena (P0001, HINT
  `datos_nino_por_completar`) si falta el lugar de nacimiento, la nacionalidad o los hermanos, o los
  apellidos o la fecha. Esos dos frenaban **en silencio** hasta aquí (0 filas, NULL). No es
  retroactivo; la puerta, el acuse médico y los documentos no cambian, y el acuse sigue frenando
  antes. La app (`finalizarAlta`) aplica la misma regla antes de llamar y traduce el HINT.
- **La Dirección escribe la ficha con su sesión** (`ninos_admin_all`), también en el alta en papel:
  la función de la tutora (`actualizar_identidad_nino_tutor`) le da 42501, porque su puerta es
  `es_tutor_legal_de`. Lo decide el servidor (`esAdminDeCentroDeNino`), no el cliente, y no pasa por
  la cola: Dirección no se valida a sí misma. Los CHECK de la 5a le valen igual. Para la tutora y el
  autorizado ese camino no existe: sin política de UPDATE, 0 filas.
- **Qué leía el autorizado de `ninos`** (medido el 2026-11-11, ensayo terminado en RAISE): la fila
  entera, porque `ninos_tutor_select` es `es_tutor_de` (cualquier vínculo vivo) y `authenticated` no
  tenía permisos por columna. Cerrado en `20270115130000` (la sección siguiente).
- Medido en producción el 2026-11-11 (sonda sin migración y ensayo LF y CRLF, terminados en RAISE).
- Test: `src/test/rls/alta-exige-datos-nino.rls.test.ts`.

### El autorizado lee solo lo suyo (serie de altas, entre la 5b y la fase 6)

Migraciones `20270115120000_feat_lecturas_por_funcion` (las funciones; solo añade) y
`20270115130000_fix_autorizado_lee_solo_lo_suyo` (el cierre); spec `docs/specs/altas-serie.md`, «El
autorizado: lo que ve y lo que no». Medido abierto antes (en producción, ensayo terminado en RAISE con
un autorizado simulado; la exportación, en la base efímera con el `GET` real de la ruta).

- **`ninos`, por columnas** (el mecanismo de `matriculas.motivo_baja`, ADR-0053): `authenticated` no
  tiene el SELECT de tabla, solo el de las 20 columnas de identidad, con la RLS de siempre. Las 14 de
  gestión (notas de Dirección, DNI, observaciones, dirección con la provincia, estado civil, libro de
  familia, hermanos y «cómo nos conoció») salen por **`ficha_gestion_ninos(niños)`**: la Dirección del
  centro y el tutor legal. Ni la profe ni el autorizado. Las filas que no le tocan a quien llama no
  vienen, sin error. **Cada columna nueva de `ninos` necesita su `GRANT SELECT (columna)` o su sitio
  en la función.** Las escrituras no cambian: el UPDATE no es por columnas.
- **`firmas_autorizacion`, por columnas**: la fila (quién, qué decidió, cuándo) la siguen viendo los
  de `firmas_select`; el trazo, la IP, el navegador, el nombre tecleado, el comentario y `datos`, solo
  por **`contenido_firmas(firmas)`**: quien firmó, el tutor legal, la profe del niño y la Dirección,
  respetando el bloqueo de la retención (`privado.firma_bloqueada`).
- **`autorizaciones_select`**: además de la audiencia de siempre, una de ámbito niño la ven la
  Dirección, la profe del niño, el tutor legal, quien la creó, quien la firmó
  (`privado.firmo_autorizacion`, que lee otra tabla: sin el problema de MVCC) y, si es de medicación,
  quien tiene `puede_ver_info_medica`.
- **`adm_med_select`**: la Dirección, la profe del niño y quien tiene `puede_ver_info_medica`, como la
  ficha médica. Antes, cualquier vínculo.
- **`recogida_adjuntos_select_tutor`** (Storage): el tutor legal, o quien subió el fichero
  (`owner_id`) si tiene vínculo con el niño. Antes, cualquier vínculo. _(El lado del personal,
  `recogida_adjuntos_select`, no se tocó: cualquier profe del centro ve la foto, y desde el
  2026-11-20 eso es una decisión de Jose escrita, no un hueco. Ver «La recogida firmada:
  la subida, la lectura y el aviso».)_
- **`puede_exportar_nino(niño)`**: la puerta de la exportación del niño (`recolectarNino`): la
  Dirección, la profe del niño y el tutor legal. La ruta no mira el rol y el servicio firma después
  el libro de familia; por eso la puerta va antes, y lo de gestión llega por su función.
- Medido cerrado en producción (ensayo terminado en RAISE, LF y CRLF). La guarda posterior comprueba
  que ninguna columna cerrada es legible, que las abiertas son 20 y 11, la forma de las funciones y
  las políticas; sus controles (un `GRANT` de más, `es_tutor_de` en la medicación, `EXECUTE` para
  `anon`) la hacen saltar.
- **Va en dos** para que no haya ventana rota: la primera solo añade las funciones (la app de antes no
  las llama) y se aplica antes; la segunda cierra después del despliegue de la app nueva, y su guarda
  previa exige la primera con el md5 normalizado de cada cuerpo. Ensayadas en serie, las mismas
  medidas que juntas.
- Tests: `src/test/rls/lecturas-por-funcion.rls.test.ts` (la primera) y
  `src/test/rls/autorizado-lee-solo-lo-suyo.rls.test.ts`.

### La recogida firmada: la subida, la lectura y el aviso (2026-11-20)

Migración `20270202120000_fix_recogida_subida`; spec `docs/specs/altas-serie.md`, «7, DECIDIDO por
Jose el 2026-11-20» y «El autorizado: lo que ve y lo que no». La autorización de recogida nueva vale
desde que la familia la firma, sin cola (opción B).

- **La lectura de la foto del DNI de recogida es de cualquier profe del centro, A PROPÓSITO.**
  `recogida_adjuntos_select` (`es_admin` o `es_profe_en_centro` de la carpeta del centro) no se
  estrecha: «puede que la profe titular no sea la que entrega a los niños» (Jose). La salida la hace
  quien está en ese momento. Quien mida y vea que cualquier profe lee las fotos de DNI de recogida de
  todos los niños está viendo esta decisión; la política lo lleva en su `COMMENT`, y la guarda
  posterior lo comprueba.
- **La subida, solo quien firma la recogida.** Medido con sesión el 2026-11-20 (ensayo en producción
  terminado en RAISE): subían la profe del aula, la de otra aula, una profe sin aula, Dirección y el
  autorizado sin permiso de firmar. En la app solo sube la familia, al firmar (`/recogida/dni`). Se
  borra `recogida_adjuntos_insert` (la del personal: ninguna pantalla suya sube, y ADR-0046 ya decía
  «La dirección NO sube DNIs») y `recogida_adjuntos_insert_tutor` pasa de `es_tutor_de` a
  `tiene_permiso_sobre(niño, 'puede_firmar_autorizaciones')`, el permiso que pide `firmas_insert`.
- **El aviso al móvil** (sin migración): firmar una recogida nueva o volver a firmar la lista
  (añadir una persona) manda un push a las profes del aula del niño y a Dirección
  (`avisarRecogidaFirmada`, con `enviarPushPorIdioma`, el motor de los mensajes y los eventos), con un
  texto sin datos y el enlace a la autorización en su panel. Revocar no. El aviso de dentro de la app
  («Ha llegado una firma nueva») se queda. **No se amplía** a todo el claustro (2026-11-21): quien
  está en la puerta necesita CONSULTAR, no una notificación de cada niño del centro.
- **La lista, con el mismo alcance que la foto, A PROPÓSITO (2026-11-21).** Consecuencia de la
  decisión de Jose: «Una foto sin la lista no sirve para nada: la profe vería una cara y un
  documento sin saber si esa persona está autorizada a llevarse a ese niño». Medido antes (ensayo
  en producción terminado en RAISE): la profe de otra aula veía la foto y no la autorización, ni sus
  firmas, ni la lista, ni de qué niño era. Cualquier profe del centro consulta ahora la recogida (no
  la plantilla, no la medicación):
  - `autorizaciones_select` suma `tipo = 'recogida' AND NOT es_plantilla AND es_profe_en_centro`;
  - `firmas_select` suma `privado.recogida_para_profe_del_centro(autorizacion_id)`: la fila de la
    firma, con ids y no nombres;
  - `contenido_firmas` le da, de una firma de recogida, solo `datos` (personas, DNI escrito y la
    referencia a la foto); el trazo, el nombre tecleado, la IP, el navegador y el comentario le llegan
    NULL. Quién firmó no se abre;
  - `nombres_de_recogidas(autorizaciones)`: el nombre y los apellidos del niño SOLO a través de su
    recogida, a la profe del centro y a Dirección, si el niño tiene matrícula activa del curso activo
    y no está bloqueado (los mismos niños cuyo nombre ya ve cualquier profe del centro en
    `listado_pase_servicios`, medido con sesión). No abre la ficha ni los vínculos, y no sirve para
    listar niños por otro camino: entra una lista de recogidas y sale el niño de cada una.
  - El estado de la recogida (firmada, revocada) se calcula en el servidor con el servicio TRAS
    autorizar, porque esa profe no ve los vínculos del niño; de ese cálculo solo sale el estado. Sin
    él, una recogida revocada se le enseñaría «sin firmar».
  - El listado de la profe (`/teacher/autorizaciones`) pone el nombre en cada fila: primero las de
    sus aulas y después las del centro.
    Cada política y función lleva el motivo en su `COMMENT`, la guarda posterior lo comprueba, y el
    test se pone rojo si se estrecha. Quien mida y vea que una profe de otra aula lee la lista de
    recogida de cualquier niño del centro está viendo esta decisión, no un agujero.
- Medido cerrado en producción (ensayo terminado en RAISE, LF y CRLF iguales; la migración aplicada
  dos veces salta en la guarda previa).
- Test: `src/test/rls/recogida-subida-y-aviso.rls.test.ts`.

### La tarjeta sanitaria del niño (serie de altas, fase 7)

Migraciones `20270119120000_feat_sip_nino` (antes del despliegue) y `20270119130000_feat_alta_exige_sip`
(después); spec `docs/specs/altas-serie.md`, «Fase 7».

- **`ninos.sip` y `ninos.sip_documento_path`**, sin `GRANT SELECT`: nacen cerradas, como `dni`. La
  Dirección las escribe con su sesión (`ninos_admin_all`); el tutor legal, por
  `actualizar_identidad_nino_tutor` (`p_sip`) y `fijar_sip_documento_nino`, que con el alta validada
  contestan 42501 `cola_validacion` a un cambio (la misma ruta o el mismo número, no).
- **`sip_de_ninos(niños)`**: el número a la Dirección del centro, al tutor legal y a la profe del niño;
  la ruta de la imagen, solo a los dos primeros (`ve_documento`). El autorizado y la profe de otra aula
  no reciben filas.
- **El bucket `sip-ninos`**: las políticas de `libro-familia` (Dirección o tutor legal, con
  `ruta_coherente`; borrar, solo la Dirección). La profe no abre la imagen.
- **El cierre**: `marcar_matricula_lista` exige el número (`datos_nino_por_completar`). No retroactivo.
- **El olvido y los buckets**: `catalogo-buckets.rls.test.ts` compara los buckets que existen con
  `FUENTES_ADJUNTOS` y `BUCKETS_FUERA_DEL_OLVIDO` (cada uno con quién lo borra). Un bucket nuevo sin
  sitio pone la CI en rojo.
- Medido abierto y cerrado en producción (ensayos terminados en RAISE, LF y CRLF).
- Tests: `tarjeta-sanitaria.rls.test.ts`, `alta-exige-datos-nino.rls.test.ts`, `purga-rgpd-nino.test.ts`
  y `catalogo-buckets.rls.test.ts`.

### La fecha de incorporación (serie de altas, fase 8a)

Migraciones `20270120120000_feat_fecha_incorporacion` (antes del despliegue) y
`20270120130000_feat_facturacion_desde_incorporacion` (después); spec `docs/specs/altas-serie.md`,
«Fase 8».

- **`ninos.fecha_incorporacion`**, con `GRANT SELECT` a la sesión (la fila la filtra la RLS de
  siempre). La escribe la Dirección: con su sesión (`ninos_admin_all`), al validar (`validar_alta`) o
  al reincorporar (`desarchivar_nino` de tres argumentos).
- **`validar_alta(matrícula, fecha)`** (`SECURITY DEFINER`, `EXECUTE` para `authenticated` y
  `service_role`): Dirección del centro del niño (42501), con fecha (22004,
  `falta_fecha_incorporacion`), y solo una matrícula `lista`; si no lo estaba, NULL.
- **La base lo exige para todos** (sesión, `service_role` y funciones; no `postgres`, [su
  llave](#la-llave-de-postgres)): `privado.matriculas_exige_incorporacion` (una matrícula `activa`
  de un niño sin fecha, 23514) y `privado.ninos_incorporacion_no_se_quita` (quitarla a un niño con
  matrícula activa, 23514). Las dos, `SECURITY DEFINER` y cerradas a las sesiones.
- **El motor:** `generar_recibos_mes` solo cuenta un hijo activo si está incorporado ese mes o
  antes, en sus seis consultas. Nada de un mes anterior; el de la incorporación, por días desde
  `20270121120000` (el prorrateo: `altas-serie.md`, «El prorrateo del mes de incorporación»).
- Medido abierto y cerrado en producción (ensayos terminados en RAISE, LF y CRLF).
- Test: `fecha-incorporacion.rls.test.ts` y `desarchivar-nino.rls.test.ts`.

### La petición de servicios (serie de altas, fase 8b)

Migraciones `20270122120000_feat_peticion_servicios` (antes del despliegue) y
`20270122130000_feat_alta_exige_servicios` (después); spec `docs/specs/altas-serie.md`, «8b».

- **`peticion_servicio`**: RLS con una sola política, `peticion_servicio_select` (`es_tutor_legal_de`
  o `es_admin` del centro). `authenticated` solo tiene `SELECT`: **la familia nunca escribe en la
  facturación, ni en su petición directamente**. El autorizado y la profe no la leen (la profe ve lo
  pedido en su pase).
- **Escriben solo dos funciones** (`SECURITY DEFINER`, `EXECUTE` para `authenticated`, nada para
  `anon`): `guardar_peticion_servicios` (tutor legal o Dirección del centro del niño, antes de
  validar; con el alta validada, `alta_validada`) y `aplicar_peticion_servicios` (Dirección, con el
  alta validada: la cola al aprobar). Las dos miran que cada opción se ofrezca hoy
  (`opcion_no_ofrecida`), y un trigger, que el concepto es del centro, del servicio y del tipo.
- **`servicios_alta(niño)`**: lo que el centro ofrece, con el precio, al tutor legal y a la Dirección.
  La familia no lee `conceptos_cobro` (su RLS es de Dirección).
- **Las asignaciones** las escriben `validar_alta` (desde el mes siguiente a la incorporación) y
  `aplicar_peticion_servicios`, como definidor. `asignacion_concepto` sigue siendo de Dirección.
- **`listado_pase_servicios(centro, fecha)`** da además `mensuales` y `pedidos`: lo ve quien ya veía
  el pase (Dirección y cualquier profe del centro).
- **El cierre** (`marcar_matricula_lista`): `servicios_por_contestar`. No retroactivo.
- **Solo «No» o «Todos los meses»** (`20270304120000`, decisión del 2026-12-22): la respuesta es `no` o
  `mensual` en la tabla (CHECK `peticion_servicio_respuesta_check`) y en `privado.respuestas_servicio`;
  un servicio se contesta, y el cierre lo exige, solo si tiene un mensual ofrecido
  (`privado.servicios_sin_contestar`). `servicios_alta` sigue dando el diario con su precio, para el
  aviso del paso. Guarda previa: 0 filas `dias_sueltos` en la tabla y en la cola.
- Las auxiliares (`servicios_ofrecidos`, `servicios_sin_contestar`, `respuestas_servicio`,
  `escribir_respuestas_servicio`, `mes_siguiente`, `poner_mensual`, `quitar_mensual` y el trigger)
  viven en `privado`, cerradas a todas las sesiones y a `service_role`.
- Medido abierto y cerrado en producción (ensayos terminados en RAISE, LF y CRLF).
- Test: `peticion-servicios.rls.test.ts`.

### Los gastos de gestión (serie de altas, fase 9a)

Migraciones `20270123120000_feat_gastos_gestion` (antes del despliegue) y
`20270124120000_feat_alta_exige_gastos_gestion` (después); spec `docs/specs/altas-serie.md`, «Fase 9».

- **`gastos_gestion_curso` y `gastos_gestion`**: RLS con una política de SELECT cada una (el importe
  del curso, Dirección; los de un niño, su tutor legal y la Dirección del centro). `authenticated`
  solo tiene `SELECT`: **escriben solo las funciones**. El autorizado y la profe no los leen.
- **Las funciones** (`SECURITY DEFINER`, `EXECUTE` para `authenticated`, nada para `anon`):
  `fijar_gastos_gestion_curso` (Dirección; un curso cerrado no), `gastos_gestion_nino` (tutor legal
  o Dirección), `declarar_gastos_gestion` (tutor legal antes de validar, `alta_validada` después;
  Dirección siempre), `fijar_importe_gastos_gestion` y `marcar_cobro_gastos_gestion` (Dirección) y
  `gastos_gestion_pendientes` (Dirección). Las auxiliares (`gastos_del_nino`, `gastos_sin_contestar`,
  `gastos_curso_del_nino` y los triggers) viven en `privado`, cerradas a todos.
- **Qué debe cada niño**: el curso de su alta (el primero del niño, no cerrado y con importe).
  Hasta `20270124120000` contaba cada matrícula viva, también la propuesta de «pasar de curso»: la
  renovación no es de esta fase (2026-11-16), y la B la quita de `gastos_del_nino`, de la que beben
  todas. La B también pone la puerta del cierre: `marcar_matricula_lista` para con
  `gastos_por_contestar`, salvo con importe 0.
- **La ruta del justificante** es del propio niño (CHECK `gastos_gestion_ruta_del_nino`, PDF o
  imagen) y solo con transferencia; en la cola, el CHECK `cambios_pendientes_ruta_documento_del_nino`
  admite la entidad `gastos_gestion` con la misma regla.
- **El bucket `justificantes-gestion`**: PDF e imágenes, 15 MB, con las políticas de `sip-ninos`
  (Dirección o tutor legal, con `ruta_coherente`; borrar, solo Dirección). Lo recorre el olvido por
  prefijo (`FUENTES_ADJUNTOS`), y con él `anular_alta`.
- Medido abierto y cerrado en producción (ensayos terminados en RAISE, LF y CRLF).
- Test: `gastos-gestion.rls.test.ts` (con la purga de verdad sobre los ficheros del bucket),
  `purga-rgpd-nino.test.ts` y `catalogo-buckets.rls.test.ts`.

### Las cuatro de gravedad media y baja (serie de altas, antes de la fase 10)

Migraciones `20270125120000_feat_contenido_firmas_documentos` (la función; solo añade) y
`20270125130000_fix_cierra_gravedad_media` (el cierre, después del despliegue); spec
`docs/specs/altas-serie.md`, «Las cuatro de gravedad media y baja». Medido abierto en producción el
2026-11-16 (ensayo terminado en RAISE, 21/21).

- **`firmas_documentos_centro`, por columnas** (opción b, como `firmas_autorizacion`):
  `authenticated` no tiene el SELECT de tabla, solo el de las 14 columnas de la fila (quién firmó,
  en calidad de qué, qué y cuándo). El trazo, la IP, el navegador y el nombre tecleado salen por
  **`contenido_firmas_documentos(firmas)`**: quien firmó, el tutor legal y la Dirección, respetando
  `privado.firma_bloqueada`. La profe no, porque la política tampoco le deja la fila. **Cada columna
  nueva necesita su `GRANT SELECT (columna)` o su sitio en la función.**
- **`confirmaciones_evento`**: «solo confirman los padres» (Jose, 2026-11-13; ADR-0038 sustituida en
  D2). SELECT, INSERT y UPDATE pasan de `es_tutor_de` a `es_tutor_legal_de`; la profe del niño y la
  Dirección siguen leyendo. El autorizado ve el evento en su calendario, no la confirmación.
- **`acuses_alta_select`**: `es_tutor_legal_de` o `es_admin` (decisión del responsable del
  2026-11-16).
- `matriculas` se queda abierta: el autorizado lee el aula del niño, y `motivo_baja` ya estaba
  cerrada por columna.
- Tests: `contenido-firmas-documentos.rls.test.ts` (la primera) y `cierra-gravedad-media.rls.test.ts`.

### Firmar fuera del alta y lo pendiente en el inicio (serie de altas, fase 4, 4c)

Sin migración; spec `docs/specs/altas-serie.md`, «4c». Usa las funciones del 4a con la sesión de
quien mira, y la base decide:

- **La ficha del niño:** `documentos_firma_nino` (el tutor legal y la Dirección del niño) y firmar
  con `firmar_documento_centro` o `registrar_firma_documento_presencial`, como en el alta. La app solo
  lo pide para el tutor legal: al autorizado la base le daría 42501, y no se le pregunta.
- **El inicio de la familia:** `documentos_firma_nino` por cada hijo del que es tutor legal y que no
  está en el alta.
- **El inicio de Dirección:** `documentos_firma_centro` (`es_admin`: la admin, la directora y el
  superusuario) y los nombres de esos niños de `ninos`, acotados al centro.
- **Una lectura fallida no es «nada pendiente»:** la pantalla lo dice.
- Test: `src/test/rls/firmar-fuera-del-alta.rls.test.ts`.

### Los consentimientos, solo por sus funciones (2026-11-06)

Migración `20270104120000_fix_consentimientos_solo_por_funcion`. El consentimiento de imagen decide
si se publican fotos de un menor (`ninos.puede_aparecer_en_fotos`, derivado), y lo podía dar
cualquiera con cuenta para cualquier niño, por la tabla (`consentimientos_insert` era
`usuario_id = auth.uid()`) y por `registrar_consentimiento`, que aceptaba cualquier tipo y niño. Los
arreglos de #284 y #286 tocaron las funciones y no la tabla. Medido en producción el 2026-11-06, en un
ensayo terminado en RAISE: el tutor de otro niño y una profe ponían el flag de un niño ajeno a true.

- **La regla, en un sitio:** `privado.puede_consentir(tipo, niño)`, para quien tiene sesión.
  `terminos` y `privacidad`, de la cuenta y sin niño. `datos_medicos`, de un niño: su tutor legal
  miembro de su centro (`es_tutor_legal_de` y `pertenece_a_centro`) o la Dirección de su centro (la
  puerta de `marcar_matricula_lista`). `imagen`, lo mismo, con la Dirección en persona y sin el
  superusuario (ADR-0061). Un niño que no existe no tiene centro, y nadie consiente por él
  (`es_admin(NULL)` sería TRUE para cualquier persona de Dirección). Sin `ELSE`: un tipo nuevo falla.
- **Tres cerrojos, y cada uno basta solo** (el ensayo los quitó uno a uno):
  1. la sesión no escribe la tabla: sin INSERT, UPDATE, DELETE ni TRUNCATE para `authenticated`.
     Escriben solo funciones `SECURITY DEFINER` (otorgar, registrar, revocar, el trigger de la firma
     de imagen y las purgas) y `service_role`;
  2. `consentimientos_insert` mira la regla, por si volviera el privilegio;
  3. `registrar_consentimiento` ya no registra la imagen (22023, HINT `imagen`: va por
     `otorgar_consentimiento_imagen`), con sesión exige la regla (42501) y sin sesión, la forma (de
     la cuenta sin niño, de un niño con él; 22023, HINT `nino_id`). `otorgar_consentimiento_imagen`
     exige la regla.
- **Lo que no cambia:** quién lee; las filas que ya hay; que la Dirección en persona atribuya la
  imagen a un tutor (`p_tutor`, #284).
- **Una escritura nueva de un consentimiento va por función, nunca por policy**, como la ficha médica.
- Test: `consentimientos-solo-por-funcion.rls.test.ts` (también con dos centros).

### El «no» de la imagen (serie de altas, fase 10, 10a-1 y 10a-2)

Migraciones `20270126120000_feat_consentimiento_imagen_denegada` (el tipo) y
`20270127120000_feat_no_imagen`; spec `docs/specs/altas-serie.md`, «Las cinco, resueltas», «Cada
tutor responde por sí» y «10a-2: el diseño».

- **Cada tutor responde por sí, y con un «no» vigente de cualquiera no hay consentimiento**
  (decisión del responsable del 2026-11-17). El «no» es una fila de `consentimientos` con
  `tipo = 'imagen_denegada'`: hereda la purga, la retención y el bloqueo de la tabla, y los lectores
  del «sí» lo miran expresamente.
- **Una sola consulta decide**: `tiene_consentimiento_imagen` (SQL, una sentencia) y
  `existe_consentimiento_imagen` preguntan a la vez por el «sí» y por la falta de «no». El indicador
  `ninos.puede_aparecer_en_fotos` se recalcula también cuando entra o sale un «no», y de él beben
  `privado.nino_puede_aparecer` (etiquetar, la foto del niño) y `publicacion_tiene_nino_sin_permiso`.
- **`denegar_consentimiento_imagen`**: la puerta de `otorgar` (tutor legal, el suyo; Dirección en
  persona sin el superusuario, el de un tutor legal del niño; si no lo es, 22023
  `no_es_tutor_legal`). Retira el propio «sí» de ese tutor, nunca el de otro. Uno vigente por tutor y
  niño (`consentimientos_un_no_imagen_vigente`); repetirlo devuelve el mismo.
- **El «sí» de un tutor** (`otorgar`, y `firma_imagen_sync` al firmar) retira solo su propio «no».
- **`retirar_denegacion_imagen`**: el tutor, el suyo; Dirección (sin el superusuario), el de
  cualquiera. El de otro deja su rastro en `audit_log` (`imagen_no_retirado`, por
  `privado.retirar_no_imagen`, cerrada a todas las sesiones y a `service_role`).
- **`registrar_consentimiento`** rechaza `imagen_denegada` como `imagen` (22023, HINT `imagen`).
  `revocar_consentimiento_imagen` no cambia: retira los «sí» de todos y deja los «no».
- Medido abierto en producción el 2026-11-17 (7 de 7 puertas daban al niño por autorizado contra el
  «no» del otro tutor) y cerrado (ensayo terminado en RAISE, LF y CRLF).
- Test: `src/test/rls/no-imagen.rls.test.ts`.

### La ficha firmada (serie de altas, fase 10, 10b-1)

Migración `20270128120000_feat_ficha_firmada` (solo añade; antes del despliegue); spec
`docs/specs/altas-serie.md`, «10b: el diseño», «Las dos, resueltas» y «La imagen, fuera del hash».

- **`firmas_ficha` y `refirmas_ficha`, nacidas cerradas.** RLS, sin privilegios de escritura para
  nadie (tampoco `service_role`) y `SELECT` por columnas: de la firma, quién, en calidad de qué, cómo,
  cuándo, las dos versiones y el sello; de la petición, el niño y la fecha. Políticas
  `firmas_ficha_select` y `refirmas_ficha_select` (tutor legal o Dirección del centro del niño) y la
  `bloqueo_retencion` `RESTRICTIVE` de las firmas. El autorizado y la profe no las leen. Las dos son
  inmutables (`privado.ficha_firmada_inmutable`, 23514 `firma_inmutable`).
- **La foto y el sello los pone la base:** `privado.ficha_canonica(niño, versión)` compone todo lo
  declarado (niño, tutores, pedagógicos, servicios, gastos, imagen y los seis campos médicos,
  descifrados), y `privado.ficha_hash` es su sha256 sin el bloque de imagen. La foto se guarda
  cifrada con la clave médica. **No hay triggers en las tablas de los datos**: la firma vale mientras
  la foto recompuesta dé su sello (`privado.firma_ficha_vigente`), sea la última y no haya una
  petición de refirma posterior.
- **Ver para firmar** (`ficha_para_firmar`): el tutor legal con `puede_ver_info_medica` o Dirección
  (sin el superusuario). Deja su fila en `lecturas_ficha_medica` (origen `alta`), y con la ficha
  médica bloqueada contesta 55000. Al tutor legal sin el permiso, 42501 con HINT
  `sin_acceso_ficha_medica` («Nadie firma lo que no puede leer»).
- **Firmar:** `firmar_ficha` (el tutor legal, con su trazo) y `registrar_firma_ficha_presencial`
  (Dirección en persona, rol `admin`, sin trazo). Un cerrojo por niño; lo que se firma es el sello
  que se vio (`ficha_cambiada` si cambió entre medias); con la matrícula `pendiente` exige la
  respuesta de imagen de quien firma (`imagen_sin_respuesta`) y cierra el alta
  (`marcar_matricula_lista`); en `lista`, firma de nuevo si la firma no vale; con una que vale,
  `nada_que_firmar`.
- **`pedir_refirma_ficha`** (Dirección), **`estado_firma_ficha`** (tutor legal o Dirección: firmada,
  vigente, refirma pedida y `puede_firmar`: `si`, `sin_acceso_ficha_medica`, `presencial` o `no`) y
  **`contenido_firmas_ficha`** (el trazo, la IP, el navegador y el nombre: quien firmó, el tutor legal
  y la Dirección, respetando `privado.firma_bloqueada`). Las seis públicas son `SECURITY DEFINER` con
  `EXECUTE` solo para `authenticated`; las de `privado`, cerradas a todos.
- **La purga del niño** (`privado.purgar_nino`) borra las dos tablas. La foto no sale en el export:
  sale la fila y el sello, y el export dice que la copia firmada existe y de qué fecha es (el
  «cómo obtenerla», con la 10c).
- `marcar_matricula_lista` y `validar_alta` no cambian aquí: las endurece la 10b-3.
- Medido abierto y cerrado en producción el 2026-11-18 (ensayos terminados en RAISE, LF y CRLF).
- Test: `src/test/rls/ficha-firmada.rls.test.ts`.

### Las pantallas de la ficha firmada (serie de altas, fase 10, 10b-2)

Sin migración: usa las funciones de la 10b-1 con la sesión de quien mira. Spec
`docs/specs/altas-serie.md`, «10b-2: el diseño» y siguientes.

- **Ver la ficha para firmarla deja su lectura** (`ficha_para_firmar`): por eso la app la pide al
  pulsar «Ver la ficha», no al entrar en el paso.
- **Firmar es finalizar:** antes de `firmar_ficha`, el gate de la app (`comprobarAlta`, el mismo que
  «Finalizar») con la matrícula pendiente; el HINT de la base se traduce al mismo checklist
  (`faltanDeHint`). El libro de familia **solo lo mira el gate** (medido: sin él, la firma cerraba el
  alta); la base lo exigirá en la 10b-3.
- **La respuesta de imagen del alta en papel, a nombre del tutor legal** (`titularRespuestaImagen`):
  Dirección anota la de uno de los tutores legales del niño con cuenta, nunca la suya. En la base
  lo cierra la 10b-3 (la sección siguiente).
- **El otro tutor con cuenta** (fase 6: sus datos personales no los ve el tutor 1): el gate no lo lee
  como «no se pudo leer»; lo juzga la base (`tutor_completo`). Si la que no se lee es la fila de quien
  cierra, o falló `tutores_de_familia` (`personalesLeidos`), no se cierra.
- **«Pedir que se vuelva a firmar»** (`pedir_refirma_ficha`) no dejaba pedirlo sin una firma previa
  (`sin_firma`). Lo abre la 10b-3 (la sección siguiente).
- **`comoPostgres`** (los tests que actúan como `postgres`) solo contra `127.0.0.1` o `localhost`,
  sin salida de emergencia: la guarda de la suite mira la URL de la API, no `DB_URL`.
- Test: `src/test/rls/ficha-firmada-pantalla.rls.test.ts`.

### Las puertas de la ficha firmada (serie de altas, fase 10, 10b-3, migración 1)

Migración `20270129120000_feat_ficha_puertas` (antes del despliegue de la app de la 10b-3); spec
`docs/specs/altas-serie.md`, «10b-3: el encargo, lo medido abierto y el orden» y «La precisión de N2».
Medido abierto en producción el 2026-11-19 y cerrado (ensayos terminados en RAISE, LF y CRLF, 48/48).

- **N2, la puerta del «sí» de imagen:** `otorgar_consentimiento_imagen` exige que el **titular**
  (`p_tutor` ya resuelto) sea tutor legal del niño, con el mismo 22023 `no_es_tutor_legal` que
  `denegar`. No mira a quien llama: Dirección registra el papel a nombre del tutor. Antes, Dirección
  otorgaba la imagen a su nombre o al de cualquiera (una profe sin vínculo).
- **N2 por la otra entrada:** `firma_imagen_sync` rechaza (22023 `no_es_tutor_legal`) la firma
  presencial de Dirección sobre una autorización de imagen: no dice de qué tutor es, así que su
  titular sería Dirección. Se rechaza por su titular, no por quién la registra.
- **La firma presencial de la ficha dice de qué tutor es:** `firmas_ficha.tutor_id` (FK `RESTRICT` a
  `usuarios`; CHECK `firmas_ficha_tutor_por_metodo`: la presencial la lleva, la digital no; legible
  por la sesión) y `registrar_firma_ficha_presencial(niño, tutor, …)`, que exige un tutor legal del
  niño y mira **su** respuesta de imagen. La de cinco argumentos ya no existe.
- **El bloqueo mira también al tutor del papel:** `privado.firma_ficha_bloqueada(niño, firmante,
tutor)` en `bloqueo_retencion` de `firmas_ficha` y en `contenido_firmas_ficha`: la firma que
  registró Dirección se oculta si el tutor está olvidado.
- **Pedir la firma de cualquier alta sin ficha firmada:** `pedir_refirma_ficha` ya no exige una firma
  previa (decisión del 2026-11-19). No se obliga a nadie: sin petición, un alta validada sigue sin
  nada que firmar (`nada_que_firmar`).
- **La vista de datos bloqueados:** `privado.contenido_bloqueado` y `privado.datos_bloqueados` con
  `firmas_ficha` (sin la foto cifrada), en la rama del niño y en la del usuario (el firmante o el tutor
  del papel). La del niño no tiene filas mientras la purga del niño las borre; la del tutor olvidado
  con el niño vivo, sí.
- **`oposicion_imagen(niño)`:** si hay un «no» vigente de otro, sin decir de quién; al tutor legal y a
  Dirección (a cualquier otro, 42501). Con ella el tutor que no ha contestado distingue «nadie ha
  dicho que sí» de «otro se ha opuesto».
- **Operación de datos** (decisión del responsable del 2026-11-19): se revoca el «sí» de imagen que N2
  dejó escrito a nombre de quien no es tutor legal del niño (el de la antigua admin, el único de ese
  niño), y su indicador vuelve a false. Se elige por la condición, no por el id; su guarda exige
  exactamente esa fila y ninguna foto del niño etiquetada, o para la migración. En la base del CI no
  hay ninguna.
- `marcar_matricula_lista` y `validar_alta` no cambian aquí: las endurece la segunda migración,
  después del despliegue.
- Tests: `ficha-puertas.rls.test.ts`, `consent-imagen-rpc-seguridad.rls.test.ts`,
  `roles-directora.rls.test.ts`, `superusuario.rls.test.ts` y `ficha-firmada.rls.test.ts`.

### Leer la copia firmada de la ficha (serie de altas, fase 10, 10c)

Migración `20270131120000_feat_leer_ficha_firmada` (antes del despliegue); spec
`docs/specs/altas-serie.md`, «10c: el encargo, lo medido abierto y la condición de la (C)».

- **`public.leer_ficha_firmada(firma)`**, `SECURITY DEFINER`, solo `authenticated`: la foto descifrada
  de una firma de `firmas_ficha` y lo de la firma que enseña el PDF (no la IP ni el navegador). Las
  puertas de `ficha_para_firmar`: Dirección del centro del niño sin el superusuario (rol `admin` o
  `directora` en la lectura), o el tutor legal con `puede_ver_info_medica` (`privado.puerta_firma_tutor`;
  sin el permiso, 42501 `sin_acceso_ficha_medica`). El autorizado, la profe y el tutor de otro niño,
  42501; un id que no es de ninguna firma, el mismo 42501.
- **Los dos bloqueos**: la firma del tutor olvidado (`privado.firma_ficha_bloqueada`, 55000
  `firma_bloqueada`) y la ficha médica tras el curso de la baja o desde la purga
  (`privado.ficha_medica_bloqueada_desde`, 55000 `ficha_bloqueada`, la fecha en DETAIL).
- **El sello**: si la foto descifrada no da `contenido_sha256`, no se entrega (XX001 `sello_distinto`).
- **Cada lectura deja su fila** en `lecturas_ficha_medica`, origen `ficha_firmada` (CHECK ampliado), con
  los campos médicos que lleva la foto. Una lectura rechazada no deja fila.
- **Sin URL pública**: el PDF lo compone el route handler `/[locale]/ficha-firmada/[firmaId]` con la
  sesión de quien lo pide y lo entrega sin caché; no se sube a ningún bucket ni se firma un enlace.

### Quién ha leído la ficha médica (F11-B, punto 4)

Migración `20261128120000_feat_ficha_medica_lecturas`; spec `docs/specs/ficha-medica-lecturas.md`.
Las lecturas no se registraban para nadie, y la tabla se podía leer directamente con sesión (tres
políticas de SELECT), así que un registro solo en la función se podía saltar.

- **Cada lectura autorizada deja su fila** en `lecturas_ficha_medica`, escrita por
  `get_info_medica_emergencia(niño, origen)` en la misma transacción que descifra: quién, por qué pudo
  (`admin`, `directora`, `superusuario`, `profe`, `tutor_legal` o `autorizado`, por la misma vía que
  autoriza), desde dónde (`ficha`, `alta` o `export`), qué campos tenían contenido y cuándo. Una
  lectura no autorizada no deja nada. También se registran las de la propia familia.
- **La tabla de la ficha no se lee con sesión:** sin políticas y sin SELECT para `authenticated`.
  Los avisos de las listas salen de `alertas_medicas(niños)`, con las mismas tres condiciones que
  tenían las políticas (Dirección del centro, profe del niño, vínculo con `puede_ver_info_medica`).
- **El registro** lo leen los tutores legales del niño (con vínculo vivo) y la Dirección del centro
  (`lecturas_ficha_medica(niño)`, `es_admin`; la profe, el autorizado y otro centro reciben 42501),
  en la ficha del niño de cada uno, y sale en el export del niño (`export_datos_sujeto`). La
  Dirección lo ve siempre, también con el niño de baja o el vínculo cerrado. Los dos lo descargan
  (`/{locale}/export/lecturas-ficha-medica/{niño}`, con la misma función): la familia para
  guardarlo, la Dirección para entregárselo al tutor que ya no entra. `lecturas_ficha_medica` no tiene políticas ni
  privilegios para las sesiones y no se audita.
- **Quién leyó, según quién mira** (`20261217120000`; R4, decisión de Jose del 2026-11-01, por quién
  mira y no por qué pantalla): a Dirección (`es_admin`) el nombre, como siempre; a un tutor, el de
  la familia del niño (`rol_lector` tutor_legal o autorizado) y, del personal del centro y del
  soporte, solo el rol. La función devuelve `nombre_oculto`, para que la app no lo confunda con una
  cuenta borrada (`LectorLectura`, tres casos). Es la misma raya en las tres puertas: la pantalla,
  el imprimible (las dos, por `quienLeyo`) y el export del niño (`20261216120000`). La única otra
  vía con el nombre, `privado.contenido_bloqueado`, es de la titular.
- **La purga del niño** ya no borra sus lecturas (`20261205120000`): se conservan bloqueadas y
  `lecturas_ficha_medica` contesta 55000 con la fecha en DETAIL. Con la fila del niño borrada, se
  van en cascada. El plazo provisional (5 años, PENDIENTE política F11-B; `docs/specs/retencion-plazos.md`) lo aplica el
  cron de retención con `purgar_lecturas_ficha_medica` (solo `service_role`), y en simulación solo
  cuenta.
- Tests: `ficha-medica-lecturas.rls.test.ts`, `info-medica.rls.test.ts`,
  `alertas-medicas.rls.test.ts` y los unit `lecturas-ficha-medica-textos.test.ts` y
  `fallo-no-es-sin-alergia.test.ts`.

## Audit log automático

`audit_trigger_function()` SECURITY DEFINER aplicada `AFTER INSERT OR UPDATE OR DELETE` en:

- `centros`, `ninos`, `info_medica_emergencia`, `vinculos_familiares`, `roles_usuario`, `matriculas`, `datos_pedagogicos_nino`, `agendas_diarias`, `comidas`, `biberones`, `suenos`, `deposiciones`, `asistencias`, `ausencias`, `dias_centro`, `plantillas_menu_mensual`, `menu_dia`, `conversaciones`, `mensajes`, `anuncios`, `recordatorios`.

Esa lista es la de Fase 2. Hoy son **64 tablas** (las últimas, `gastos_gestion_curso` y `gastos_gestion`, fase 9); la lista completa, las columnas excluidas y las que no se auditan a propósito están en `data-model.md` («Reglas obligatorias»). Desde `20261011120000` (Grupo 1, PR A) la función quita columnas del JSON antes de grabar: nada entra en `audit_log` que la redacción de la purga RGPD no sepa limpiar.

Deriva `centro_id` con un IF/ELSIF por tabla. RLS en `audit_log`:

- SELECT solo para la admin del centro del registro (`privado.es_responsable(centro_id)`, desde `20261029120000`). Las filas sin centro (las de `usuarios`) solo las lee `service_role`. Hasta esa migración la policy era `es_admin(centro_id)`, y con NULL cualquier admin de cualquier centro las leía.
- INSERT solo desde la función trigger (SECURITY DEFINER bypassa).
- UPDATE/DELETE bloqueados a TODOS los roles (append-only estricto). Solo lo tocan funciones del servidor: la redacción de las purgas, los borrados por plazo que se llevan sus copias (`app.borrar_sin_copia`) y su propio plazo (`purgar_audit_log`, 5 años provisionales; `20261129120000`).
- **También por permisos** (`20261001120000`, #283). `anon` y `authenticated` no tienen `TRUNCATE`, `MAINTAIN`, `UPDATE`, `DELETE`, `INSERT`, `REFERENCES` ni `TRIGGER`, porque `TRUNCATE` y `MAINTAIN` no pasan por RLS. `anon` tampoco tiene `SELECT`. Un UPDATE o DELETE de un usuario da **42501**, no «0 filas».

## Roles

| Rol           | Descripción                                                         |
| ------------- | ------------------------------------------------------------------- |
| `admin`       | Acceso total al centro. Una viva por centro (`20261030130000`)      |
| `directora`   | Dirección: el día a día de `es_admin`, sin lo exclusivo de la admin |
| `profe`       | Sus aulas asignadas (`profes_aulas` activos) con su rol vivo        |
| `tutor_legal` | Sus hijos vía `vinculos_familiares`, con permisos JSONB granulares  |
| `autorizado`  | Como tutor_legal pero con permisos por defecto a `false`            |
| `service`     | Edge Functions (bypass RLS)                                         |

## Ventana de edición y "día cerrado" (transversal — Fase 3 + Fase 4)

> **Cambio respecto a doc previo:** la regla anterior ("hasta 06:00 del día siguiente, admin edita histórico") **queda derogada** por [ADR-0013](../decisions/ADR-0013-ventana-edicion-mismo-dia.md). En Fase 4, [ADR-0016](../decisions/ADR-0016-dia-cerrado-transversal.md) eleva esta regla a **principio transversal del producto**: toda tabla operativa que registra hechos diarios sigue la misma ventana. Aplica a la agenda (5 tablas de F3) y a `asistencias` (F4). Las ausencias futuras se rigen por una regla análoga pero distinta (ver `hoy_madrid()` abajo).

- Profe / admin editan **agenda y asistencia** solo si `fecha = (now() AT TIME ZONE 'Europe/Madrid')::date` (helper `public.dentro_de_ventana_edicion(fecha)`, ver [ADR-0011](../decisions/ADR-0011-ventana-edicion-timezone-madrid.md)).
- A las 00:00 hora Madrid del día siguiente, **read-only para todos los roles** (incluido admin) por RLS.
- Correcciones de histórico solo vía SQL con `service_role` (queda en `audit_log` igualmente).
- `DELETE` bloqueado a todos por default DENY: eventos erróneos se marcan con `UPDATE observaciones = '[anulado] ' || COALESCE(observaciones, '')` (agenda) o con prefijo `[cancelada] ` en `ausencias.descripcion` (F4).

Helpers gemelos (viven en `public.*`):

```sql
CREATE OR REPLACE FUNCTION public.hoy_madrid()
RETURNS date
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (now() AT TIME ZONE 'Europe/Madrid')::date;
$$;

CREATE OR REPLACE FUNCTION public.dentro_de_ventana_edicion(p_fecha date)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_fecha = (now() AT TIME ZONE 'Europe/Madrid')::date;
$$;
```

**Diferencia entre `hoy_madrid()` y `dentro_de_ventana_edicion(fecha)`**:

- `hoy_madrid()` devuelve la fecha "hoy" en huso Madrid. Se usa en las RLS de `ausencias` para "solo desde hoy en adelante" (`fecha_inicio >= public.hoy_madrid()`).
- `dentro_de_ventana_edicion(fecha)` compara una fecha dada con hoy Madrid (`fecha = hoy_madrid()`). Se usa en RLS de agenda y asistencia para "solo el día corriente, ni ayer ni mañana".

## Asistencia y ausencias (Fase 4)

- **`asistencias`**: lazy ([ADR-0015](../decisions/ADR-0015-asistencia-lazy.md)). Solo se crean por la profe vía `upsertAsistencia` / `batchUpsertAsistencias`. RLS de INSERT/UPDATE exige `dentro_de_ventana_edicion(fecha) AND (es_admin(centro_de_nino) OR es_profe_de_nino)`. DELETE bloqueado.
- **`ausencias`**:
  - SELECT: admin del centro, profe del aula actual, o tutor con `puede_ver_agenda=true`.
  - INSERT: admin/profe sin restricción temporal; tutor con `puede_reportar_ausencias=true` solo si `fecha_inicio >= hoy_madrid()`.
  - UPDATE: admin sin restricción; tutor con permiso solo si `fecha_inicio >= hoy_madrid()`; profe solo si `reportada_por = auth.uid()` (su propia ausencia) — el server action enforza que el único cambio aceptable en ese caso es la cancelación con prefijo `[cancelada] `.
  - DELETE: bloqueado a todos.

Auto-link familia → profe (sin pre-creación de filas): la query `getPaseDeListaAula(aulaId, fecha)` hace LEFT JOIN con `ausencias` activas para la fecha. Si existe una y no hay asistencia previa, el cliente pinta la fila con `initial='ausente'` + badge "Ausencia reportada por familia". La profe puede sobrescribir; queda como ausencia avisada-pero-no-cumplida sin flag específico.

## Realtime y RLS

Las 5 tablas de la agenda (`agendas_diarias`, `comidas`, `biberones`, `suenos`, `deposiciones`) y las 2 de F4 (`asistencias`, `ausencias`) están publicadas en `supabase_realtime`. **Las políticas RLS de `SELECT` se aplican también a las notificaciones Realtime**: Supabase descarta los eventos sobre filas que el rol del cliente no podría leer vía `SELECT`. El filtrado client-side por `aula_id` (vista profe) o `nino_id` (vista familia) es **cosmético**, no de seguridad. Manipular ese filtro desde devtools no expone notificaciones de aulas/niños no autorizados.

## Tests RLS obligatorios

Por cada tabla nueva verificar que:

1. Un alumno de aula A no puede ver datos del aula B.
2. Un tutor solo ve datos de sus hijos.
3. Un autorizado no puede ver la agenda (solo recogida).
4. Audit log no es modificable por nadie (ni admin).

Tests Fases 1–4 en `src/test/rls/`:

- `usuarios.rls.test.ts`, `roles.rls.test.ts`, `invitaciones.rls.test.ts` (Fase 1).
- `centros.rls.test.ts`, `aulas.rls.test.ts`, `vinculos.rls.test.ts`, `info-medica.rls.test.ts`, `audit-log.rls.test.ts`, `cifrado.test.ts` (Fase 2).
- `datos-pedagogicos.rls.test.ts` (Fase 2.6).
- `agenda-diaria.rls.test.ts` + `dentro-de-ventana-edicion.test.ts` (Fase 3).
- `asistencia.rls.test.ts`, `ausencia.rls.test.ts` (Fase 4).
- `dias-centro.rls.test.ts` + `tipo-de-dia.test.ts` (Fase 4.5a).
- `menus.rls.test.ts` + `menu-helpers.test.ts` (Fase 4.5b).
- `messaging.rls.test.ts` + `messaging-helpers.test.ts` (Fase 5).
- `push.rls.test.ts` (Fase 5.5).
- `src/test/audit/audit.test.ts` + `agenda-audit.test.ts` + `asistencia-audit.test.ts` + `dias-centro-audit.test.ts` + `menus-audit.test.ts` verifican triggers (INSERT, UPDATE, soft delete, agenda, asistencia, calendario, plantillas y menu_dia + trigger BEFORE validar_fecha).
- `src/test/audit/grupo1-audit.test.ts`: las 8 tablas del Grupo 1, las columnas excluidas y que la purga redacta el nombre en las filas de `usuarios`.
- `src/test/audit/grupo1b-audit.test.ts`: la purga de usuario no deja su nombre ni su parentesco en `audit_log`, `invitaciones` sin `token` y redactada por la purga del usuario, y `actor_sistema`.
- `src/test/audit/purga-rgpd-nino.test.ts`: la purga del niño borra la ficha completa de la tabla y no deja en `audit_log` ninguna columna personal (lista `_claves_pii_nino`, `20261011140000`); la retroactiva redacta a los niños que ya no existen y no toca a los vivos.
- `src/test/audit/olvido-operativa.test.ts`: la purga del niño borra su operativa y todas sus copias en `audit_log`, también las de lo borrado antes; el otro niño y los eventos se quedan (`20261201120000`).
- `src/test/audit/retencion-operativa.test.ts`: la operativa vence 1 año después del final de su curso, con sus copias en `audit_log` y las de lo borrado antes; lo de verano, lo dado de alta hace poco, la conversación con un mensaje reciente, otro centro y los eventos se quedan; solo `service_role` (`20261203120000`).
- `src/test/audit/retencion-expediente.test.ts`: terminado el curso de la baja, la ficha médica no la lee ni la escribe nadie, no deja lectura ni aviso, y el export dice que está bloqueada; reincorporar la desbloquea; a los años del plazo, la purga del niño, solo `service_role` (`20261204120000`); purgado, la ficha queda bloqueada desde la purga (`20261210120000`).
- `src/test/audit/estado-retencion-nino.test.ts`: el cuadro de cada dato con su fecha o su motivo, que cambia con los plazos que recibe; vencido no es borrado; el niño activo, de baja, purgado y retenido; la cuenta del tutor desde la baja de su último hijo; Dirección lo ve y solo la admin tiene camino a lo bloqueado; la admin lee con motivo la ficha bloqueada del niño de baja, que queda en los dos registros y sigue sin poder escribirse (`20261211120000`).
- `src/test/audit/retencion-export-log.test.ts`: `export_log` vence a los años de cada fila; en simulación solo cuenta; lo reciente se queda; solo `service_role` (`20261210120000`).
- `src/test/audit/retencion-bloqueo.test.ts`: purgado un niño, su firma, su consentimiento y su registro de lecturas se conservan y no los ve nadie en el uso diario; solo la titular los ve, con motivo, y queda su fila (la directora, la profe y el superusuario, 42501); lo fiscal sigue a la vista y entero, con el nombre del niño; el export no entrega lo bloqueado y dice que existe y que se consultó; el segundo tutor sin vínculo con sus hijos matriculados no se olvida, ni confirmado por otro camino se purga (`20261205120000`).
- `src/test/audit/retencion-retenciones.test.ts`: retenido, la purga del expediente espera y, quitada, vuelve a cogerlo; solo la titular pone, quita y lee, con motivo, y queda quién, cuándo y por qué (la directora, la profe y el superusuario, 42501); una lista con alguien de otro centro no retiene a nadie (`20261206120000`).
- `src/test/audit/retencion-firmas-cuenta.test.ts`: a los años de la baja, lo conservado del niño purgado se destruye sin copia; el niño retenido no pierde nada y el tutor retenido conserva su firma; el registro de accesos espera a las lecturas; la cuenta del tutor no vence con un hijo vivo, otro rol, dinero vivo de la familia o retenida, y sí con un borrador sin deuda, y vencida se purga por una petición por plazo que el olvido no coge; solo `service_role` (`20261207120000`, `20261208120000`).
- `src/test/audit/retencion-fiscal.test.ts`: lo fiscal de la familia espera a sus tutores purgados, al dinero vivo y a la retención, y no a un pendiente de 0 €; libre, se destruye entera sin copia en `audit_log`, con la cadena del re-giro, y la remesa compartida se queda con lo de la otra familia; sin recibo pagado cuenta el final del curso de la baja; la cuenta espera mientras algo la nombra y después se borra; solo `service_role` (`20261208120000`).
- `src/test/audit/altas-sin-terminar.test.ts`: el barrido ya no borra altas; la lista es de Dirección; el botón es del servidor y la base vuelve a mirar quién actúa y qué vio; con la invitación abierta la cancela; la invitación nueva corrige el email y se lleva el viejo; familia nueva, desaparece todo, también la cuenta; con un hijo anterior, solo el alta (`20261209120000`).
- `src/test/audit/purga-lista-espera.test.ts`: la purga del niño borra su prospecto de `lista_espera` y la del tutor limpia su teléfono y su email, en la tabla y en `audit_log` (también el INSERT); los de otro niño o centro no se tocan (`20261012140000`).
- `src/test/audit/purga-cierre.test.ts`: el cierre de la purga (`20261015120000`): `idioma_principal` a `'zz'` y su CHECK, `_redactar_jsonb` con null, el perfil de `familia_tutores` y su auditoría, foto, preferencias, lecturas, cambios pendientes y comentarios de cita; el manifiesto de adjuntos (DNI por ruta exacta), `promover_a_titular` y la anonimización de Auth contra el GoTrue real (desde `20270223120000`, la hace `purgar_sujeto_db`).

## Calendario laboral (Fase 4.5a)

- **`dias_centro`**: persiste solo overrides; el helper `public.tipo_de_dia(centro, fecha)` resuelve con fallback ISODOW (lun-vie=`lectivo`, sáb-dom=`cerrado`). Ver [ADR-0019](../decisions/ADR-0019-calendario-laboral-default-excepciones.md).
  - SELECT: cualquier miembro del centro (`pertenece_a_centro`).
  - INSERT, UPDATE: solo admin del centro.
  - **DELETE: solo admin del centro** — excepción explícita al patrón habitual del proyecto. La "ausencia de fila" tiene significado semántico (vuelta al default); no procede "anular con prefijo". Trazabilidad preservada en `audit_log` (trigger captura `valores_antes`).
- **Sin ventana de edición**: a diferencia de F3/F4, `dias_centro` no usa `dentro_de_ventana_edicion`. El admin edita cualquier fecha pasada/presente/futura — es planificación administrativa, no un hecho operativo.

## Menús mensuales (Fase 4.5b)

- **`plantillas_menu_mensual`** y **`menu_dia`**: planificación de menús del centro. Ver [ADR-0020](../decisions/ADR-0020-plantilla-menu-mensual.md).
  - SELECT: cualquier miembro del centro (`pertenece_a_centro`).
  - INSERT, UPDATE: solo admin del centro.
  - DELETE: bloqueado a todos (default DENY). Las plantillas se archivan con UPDATE `estado='archivada'`.
- **Trigger BD `menu_dia_validar_fecha_en_plantilla`**: BEFORE INSERT/UPDATE comprueba que `EXTRACT(MONTH/YEAR FROM fecha)` coincide con el `mes`/`anio` de la plantilla padre. RAISE EXCEPTION con SQLSTATE `23514` (check_violation) si no. Es la red de seguridad a nivel BD; el server action valida también con Zod para mensaje UX claro.
- **`comidas` (extensión F4.5b)**: las políticas RLS existentes de F3 NO se tocan. `menu_dia_id` forma parte del row; RLS sigue filtrando por row con el mismo criterio (ventana, profe del aula, admin). ~~`tipo_plato` y el batch del pase de lista~~ — sustituidos el 2026-12-18 (ADR-0067, `20270302120000`): una fila por agenda y momento, que Comedor y la ficha escriben con el mismo upsert y la misma ventana (Comedor desde el 2026-12-19; el 2026-12-18, una pantalla con Comedor y Siesta juntas).

## Mensajería (Fase 5)

5 tablas — `conversaciones`, `mensajes`, `lectura_conversacion`, `anuncios`, `lectura_anuncio` — y el ENUM `ambito_anuncio`. Ver [ADR-0023](../decisions/ADR-0023-modelo-mensajeria-cinco-tablas.md), [ADR-0024](../decisions/ADR-0024-participantes-dinamicos-vs-persistidos.md), [ADR-0025](../decisions/ADR-0025-push-notifications-fuera-de-f5.md).

- **`conversaciones`**: 1 fila por niño (`UNIQUE(nino_id)`). `centro_id` se rellena por trigger BEFORE INSERT vía `centro_de_nino`. `last_message_at` lo actualiza el trigger AFTER INSERT de `mensajes` (SECURITY DEFINER que bypassa RLS).
  - SELECT: `es_admin(centro_id) OR es_profe_de_nino(nino_id) OR tiene_permiso_sobre(nino_id, 'puede_recibir_mensajes')`.
  - INSERT: cualquier participante (auto-creación lazy desde el primer mensaje del server action).
  - UPDATE: SIN policy → default DENY. Solo el trigger interno modifica `last_message_at`.
  - DELETE: SIN policy → default DENY.

- **`mensajes`**: hijos de `conversaciones` con ON DELETE CASCADE. `contenido` ≤ 2010 chars (límite Zod 2000 + 10 chars del prefijo `[anulado] `).
  - SELECT: `puede_participar_conversacion(conversacion_id)`.
  - INSERT: `puede_participar_conversacion(conversacion_id) AND autor_id = auth.uid()` (anti-suplantación).
  - UPDATE: solo el autor (`autor_id = auth.uid()`). El server action `marcarMensajeErroneo` enforza que la única mutación válida es `erroneo=true` + prefijo en `contenido`.
  - DELETE: SIN policy → default DENY.

- **`lectura_conversacion`** y **`lectura_anuncio`**: read-receipts. Cada usuario gestiona solo sus filas (`usuario_id = auth.uid()`). UNIQUE `(usuario_id, conversacion_id)` y `(usuario_id, anuncio_id)`. DELETE bloqueado. NO se auditan (telemetría de usuario, no contenido).

- **`anuncios`**: broadcasts unidireccionales. CHECK estructural `(ambito='aula' AND aula_id IS NOT NULL) OR (ambito='centro' AND aula_id IS NULL)`. `titulo` ≤ 210 chars (límite 200 + 10 del prefijo); `contenido` ≤ 4000.
  - SELECT: `usuario_es_audiencia_anuncio_row(centro_id, autor_id, ambito, aula_id)`. **Row-aware** para evitar el gotcha MVCC en `INSERT…RETURNING` (ver sección arriba).
  - INSERT: `autor_id = auth.uid() AND (es_admin(centro_id) OR (ambito='aula' AND es_profe_de_aula(aula_id) AND centro_de_aula(aula_id)=centro_id))`. Profes solo ámbito aula sobre su aula activa.
  - UPDATE: solo el autor. El server action `marcarAnuncioErroneo` limita la mutación al prefijo en `titulo` + flag.
  - DELETE: SIN policy → default DENY.

- **Multicentro**: la RLS deja leer las conversaciones y los anuncios de todos los centros del usuario. Las consultas de lista y el badge de no leídos (`countNoLeidos`, `getAnunciosDelUsuario`, `getConversacionesDelUsuario`) los acotan al centro de la página, y el detalle de una conversación o de un anuncio (`getConversacionDetalle`, `getAdminFamiliaDetalle`, `getAnuncioDetalle`) devuelve `null` si es de otro centro. Las notificaciones llevan el centro del registro (`?centro=`) y, si es otro de los del usuario, la página pide confirmar el cambio (ADR-0057).

- **Flag global `puede_recibir_mensajes`**: actúa como switch del canal digital entrante. Tutor con flag a `false` no recibe **ni conversaciones ni anuncios** (ni ámbito aula ni ámbito centro). El helper `usuario_es_audiencia_anuncio_row` incluye esta condición; las RLS de `conversaciones`/`mensajes` la heredan vía `tiene_permiso_sobre(nino_id, 'puede_recibir_mensajes')`. Profes y admin siempre reciben anuncios de su ámbito y actúan como puente humano para tutores excluidos.

- **Realtime publication**: solo `mensajes` y `anuncios`. Las `lectura_*` no se publican; el cliente recalcula localmente. Las policies SELECT filtran las notificaciones Realtime — un cliente sin permiso no recibe eventos.

- **Audit log**: triggers en `conversaciones`, `mensajes`, `anuncios`. `centro_id` se deriva: directo en `conversaciones`/`anuncios`, vía `centro_de_conversacion` en `mensajes`. `lectura_*` NO se auditan.

- ~~**Sin ventana de edición**: a diferencia de F3/F4/F4.5b, mensajería es continua. Un mensaje enviado ayer sigue siendo anulable hoy.~~ **Derogado por F5.6-B ([ADR-0031](../decisions/ADR-0031-ventana-anulacion-5min.md))**: el autor solo puede marcar erróneo dentro de los **primeros 5 minutos** desde `created_at`. Aplica a `mensajes` (ambos tipos de conversación) y a `anuncios`. Implementado inline en las policies UPDATE (`created_at > now() - interval '5 minutes'` en `USING` + `WITH CHECK`). Sin moderación admin: cada autor anula lo suyo, nadie más (la app es comunicación adulto↔adulto, no canal hacia menores).

## Mensajería admin↔familia (Fase 5.6-A)

Extensión de F5: la dirección del centro (admin) puede iniciar una conversación 1-a-1 con un tutor sobre temas que no son por niño (cuotas, citaciones, etc.). Ver [ADR-0029](../decisions/ADR-0029-admin-familia-per-par.md), [ADR-0030](../decisions/ADR-0030-admin-familia-timer-trigger.md).

- **ENUM `tipo_conversacion`**: `'profe_familia' | 'admin_familia'`. Las filas F5 quedan en `profe_familia` (DEFAULT).
- **Columnas nuevas en `conversaciones`**: `admin_id`, `tutor_id`, `tipo_conversacion`, `expires_at`. `nino_id` pasa a NULLABLE.
- **CHECK estructural** `conversaciones_tipo_coherencia`:
  - `profe_familia`: `nino_id NOT NULL`, `admin_id/tutor_id/expires_at NULL`.
  - `admin_familia`: `admin_id NOT NULL`, `tutor_id NOT NULL`, `expires_at NOT NULL`, `nino_id NULL`.
- **Índice único parcial** `idx_conv_admin_familia_unique (admin_id, tutor_id) WHERE tipo='admin_familia'` — un solo hilo por par (no por niño). Desde `20261022120000` es `idx_conv_admin_familia_centro_unique (admin_id, tutor_id, centro_id)`: un hilo por centro (ADR-0059). Desde `20270225120000`, `idx_conv_admin_familia_tutor_centro_unique (tutor_id, centro_id)`: un hilo por familia y centro (ver «La correspondencia con Dirección es del centro»).
- **Helpers SQL nuevos**:
  - `es_tutor_en_centro(tutor_id, centro_id)` → boolean
  - `conversacion_activa(conv_id)` → boolean (TRUE si `tipo='profe_familia'` o `expires_at > now()`)
  - `puede_participar_conversacion(conv_id)` extendido: ahora también devuelve TRUE para `admin_id`/`tutor_id` en hilos `admin_familia`.
- **Policies reescritas**:
  - `conversaciones_select`: amplía para incluir `admin_id = auth.uid()` o `tutor_id = auth.uid()` en hilos `admin_familia`. _(Sustituido el 2026-12-03 por `20270225120000`: el hilo es del centro, uno por familia y centro; ver «La correspondencia con Dirección es del centro» en `docs/architecture/rls-policies.md`.)_
  - `conversaciones_insert`: F5 + permite que un admin del centro inserte filas `admin_familia` con `admin_id = auth.uid()`.
  - **`conversaciones_update_admin_familia` (nueva)**: solo el `admin_id` puede cambiar `expires_at` (reapertura). El resto sigue DENY UPDATE (default). _(Sustituido el 2026-12-03 por `20270225120000`: el hilo es del centro, uno por familia y centro; ver «La correspondencia con Dirección es del centro» en `docs/architecture/rls-policies.md`.)_
  - `mensajes_insert` extendida con `conversacion_activa(conversacion_id)`: ningún rol puede mandar a hilos caducados; el RLS rechaza antes de que el cliente llegue siquiera al action.
- **Trigger `mensajes_reset_admin_familia_timer_trg`** (AFTER INSERT en `mensajes`, `SECURITY DEFINER`): renueva `expires_at = now() + 3 days` si el hilo es `admin_familia`. Atómico con el INSERT (ver ADR-0030). El tutor puede renovar sin necesitar `UPDATE` propio en `conversaciones`.

## "USING falso → 0 filas, sin error" (gotcha de UPDATE bajo RLS)

> **Aprendizaje crítico de F5.6-B.** Complementa el gotcha MVCC de F5 documentado arriba (que cubre `INSERT…RETURNING`); este cubre `UPDATE` bajo RLS condicional.

### Síntoma

Una server action hace `client.from('tabla').update(...).eq('id', X)` sobre una fila cuya policy `USING` la rechaza (p.ej. `created_at` fuera de ventana). El cliente recibe **`data: null, error: null`** — operación OK, 0 filas afectadas. La action puede creer erróneamente que el UPDATE pasó si no inspecciona el número de filas afectadas.

### Causa

PostgreSQL evalúa `USING` antes del UPDATE. Si ninguna fila pasa, simplemente no se actualiza nada y el statement termina con éxito. No es un error de permisos (`42501`) — es "no había nada que tocar". Para que devuelva `42501` la fila debe pasar `USING` pero fallar `WITH CHECK` después de aplicar el cambio (caso raro).

### Patrón anti-bug

Hacer el UPDATE con `.select('id').maybeSingle()` y comprobar `data === null` como señal de RLS USING rechazó:

```ts
const { data: updated, error } = await supabase
  .from('mensajes')
  .update({ erroneo: true, contenido: nuevoContenido })
  .eq('id', id)
  .select('id')
  .maybeSingle()

if (error) {
  if (error.code === '42501') return fail('messages.errors.ventana_anulacion_expirada')
  return fail('messages.errors.envio_fallo')
}
if (!updated) {
  // RLS USING rechazó. Típicamente: la ventana caducó entre el SELECT
  // de pre-chequeo y el commit del UPDATE.
  return fail('messages.errors.ventana_anulacion_expirada')
}
```

### Cuándo aplica

Cualquier UPDATE bajo una policy con condición temporal o de estado (ventana de tiempo, flag `closed`, etc.). En F5.6-B aplicamos esto en `marcarMensajeErroneo` y `marcarAnuncioErroneo`. En F6 (recordatorios) volverá a aplicar para "marcar como completado solo si no estaba ya completo".

### USING + WITH CHECK simétricos

La policy de F5.6-B mantiene la condición en `USING` (filtra qué filas son visibles) y en `WITH CHECK` (valida el resultado tras aplicar el patch). Sin `WITH CHECK`, una mutación que NO cambia las columnas referenciadas en `USING` aún podría pasar aunque la condición temporal falle en commit. Pareja simétrica = defensa simétrica.

## Push notifications (Fase 5.5)

1 tabla nueva — `push_subscriptions` — y 4 políticas con aislamiento estricto por usuario. Ver [ADR-0027](../decisions/ADR-0027-push-notifications-arquitectura.md) y [ADR-0028](../decisions/ADR-0028-manifest-minimo-f5-5-vs-pwa-f11.md).

- **`push_subscriptions`**: una fila por (`usuario_id`, `endpoint del navegador`). UNIQUE evita duplicados al reintentar la suscripción. ON DELETE CASCADE desde `usuarios`.
  - SELECT: `usuario_id = auth.uid()`.
  - INSERT: WITH CHECK `usuario_id = auth.uid()` (anti-suplantación).
  - UPDATE: USING + WITH CHECK `usuario_id = auth.uid()` (refresh de `last_active_at`, `p256dh`/`auth` rotados).
  - DELETE: `usuario_id = auth.uid()` (desuscripción manual desde cliente).
- **Sin helpers**: la condición es trivial y sin lookups cross-tabla. No hay riesgo de recursión (ADR-0007) ni del gotcha MVCC (la SELECT policy no mira otras tablas).
- **No se audita**: telemetría operativa, no contenido (igual que `lectura_*` en F5). Si en F6+ aparece compliance por entrega de notificaciones, se añadiría una tabla aparte (`notificaciones_push`) con su propio trigger.
- **No se publica en Realtime**: los clientes no observan suscripciones; cada navegador conoce la suya por `pushManager.getSubscription()`.
- **En el idioma de quien la recibe** ([ADR-0060](../decisions/ADR-0060-push-en-el-idioma-del-destinatario.md)): los envíos pasan por `enviarPushPorIdioma`, que agrupa a los destinatarios por `usuarios.idioma_preferido` (lectura con service role, `idiomasDeUsuarios`) y llama al motor una vez por idioma con el título, el texto y el enlace de ese idioma.
- **Sin contenido** (F11-B, punto 8; la notificación se ve en la pantalla bloqueada): un mensaje lleva el autor y «Tienes un mensaje nuevo», nunca su texto (puede ser de salud); un anuncio, su título y «Tienes un anuncio nuevo»; el alta de un hermano, sin el nombre del niño. Recordatorios y eventos llevan su título. Tests: `enviar-mensaje-admin-push.test.ts`, `publicar-anuncio-centro.test.ts`, `vincular-hijo-push-idioma.test.ts` y `push-notificaciones-keys.test.ts`.
- **Service role bypass en el motor de envío**: `enviarPushANotificarUsuarios` lee suscripciones cross-user vía `createServiceRoleClient()` (`src/lib/supabase/admin.ts`; hasta F11-D era el `createServiceClient` cookie-bound, que con sesión actuaba como el usuario y entregaba a nadie). La auth del autor ya se verificó en la server action que lo invoca; el helper solo computa destinatarios y envía. Esto es coherente con el resto del proyecto: service role nunca se expone al cliente y se usa solo en helpers server-side claramente etiquetados.

## Recordatorios (Fase 6-C — modelo granular)

> **Supera al modelo F6-A.** Ver [ADR-0037](../decisions/ADR-0037-modelo-granular-destinatarios-recordatorios.md) (supera a [ADR-0035](../decisions/ADR-0035-modelo-recordatorios-bidireccionales.md)); [ADR-0036](../decisions/ADR-0036-completar-recordatorio-idempotente.md) sigue vigente. Spec: `docs/specs/reminders-c.md`. Migración `20260601120000_phase6c_reminders_remodel.sql` (destructiva, D1).

ENUM `recordatorio_destinatario` con **6 valores**: `familia_individual` · `familias_aula` · `familias_centro` · `profe_individual` · `profes_centro` · `personal`. **admin/profe son los únicos emisores; tutor/autorizado solo reciben** (revierte el hotfix #44: vuelven a leer `/reminders`, sin botón crear ni capacidad de INSERT en RLS).

- **2 helpers SQL nuevos** (`STABLE SECURITY DEFINER`, usan `auth.uid()`): `es_tutor_en_aula(p_aula_id)` (¿soy tutor de un niño activo del aula?) y `es_profe_en_centro(p_centro_id)` (¿tengo rol profe en el centro?). Se reutiliza `es_tutor_en_centro(p_tutor_id, p_centro_id)` (F5.6-A) invocándolo con `auth.uid()` explícito como 1.er argumento. Reutilizados además: `es_admin`, `es_profe_de_nino`, `es_profe_de_aula`, `tiene_permiso_sobre`, `pertenece_a_centro`, `centro_de_nino`, `centro_de_aula`.
- **El gotcha MVCC NO aplica**: `recordatorios_select` lee columnas del propio row (`centro_id`, `nino_id`, `aula_id`, `usuario_destinatario_id`, `creado_por`, `destinatario`) y delega los lookups a helpers que consultan **otras** tablas (`ninos`/`aulas`/`matriculas`/`vinculos_familiares`/`roles_usuario`). Nunca re-lee `recordatorios`. Test explícito de `.insert().select()` en los 6 destinos lo confirma. Sin helper row-aware.
- **`recordatorios_select`** — visibilidad por destino:
  - `familia_individual`: `es_admin(centro_id) OR es_profe_de_nino(nino_id) OR tiene_permiso_sobre(nino_id, 'puede_recibir_mensajes')`.
  - `familias_aula`: `es_admin(centro_id) OR es_profe_de_aula(aula_id) OR es_tutor_en_aula(aula_id)`.
  - `familias_centro`: `es_admin(centro_id) OR es_tutor_en_centro(auth.uid(), centro_id)`.
  - `profe_individual`: `es_admin(centro_id) OR usuario_destinatario_id = auth.uid()`.
  - `profes_centro`: `es_admin(centro_id) OR es_profe_en_centro(centro_id)`.
  - `personal`: `usuario_destinatario_id = auth.uid()`.
- **`recordatorios_insert`** — `creado_por = auth.uid()` (anti-suplantación) + matriz D9: `familia_individual`/`familias_aula` → admin del centro o profe del niño/aula (con `centro_de_*` = `centro_id`); `familias_centro`/`profe_individual`/`profes_centro` → solo `es_admin`; `personal` → `usuario_destinatario_id = auth.uid()` + ser admin o profe del centro (`es_admin OR es_profe_en_centro`). **Ningún destino es creable por tutor/autorizado** — `personal` se restringió a staff en la migración `20260601130000_phase6c_fix_personal_insert.sql` (la matriz D9 prevalece sobre el SQL laxo de la spec §3.3).
- **`recordatorios_update`** — mismo predicado de visibilidad que SELECT en `USING` y `WITH CHECK` (defensa simétrica). Cubre **completar** (cualquiera que lo vea, sin límite temporal) y **anular** (solo emisor). La restricción de columnas y la **ventana de 5 min** las enforza el server action (ADR-0036, riesgo aceptado): el UPDATE multiplexa ambas y no se separan por tiempo en una policy. Idempotencia: `UPDATE … WHERE completado_en IS NULL` + `.select().maybeSingle()` (gotcha "USING falso → 0 filas").
- **Badge (RPC `contar_recordatorios_pendientes(p_centro_id)`)** — `SECURITY DEFINER STABLE`, usa `auth.uid()`. Solo cuenta los del centro que recibe, el de la página (`20261021120000`; antes, sin centro, sumaba los de todos los centros del usuario). Cuenta pendientes donde el usuario es **destinatario directo** (no mera visibilidad RLS): `personal`/`profe_individual` self; `profes_centro` `es_profe_en_centro`; `familia_individual`/`familias_aula`/`familias_centro` con `creado_por <> auth.uid()` + el helper de pertenencia. Resuelve el caso admin (ve todo del centro pero no es destinatario de lo que crea).
- **DELETE**: SIN policy → default DENY. Sin `deleted_at`; el error se corrige con `erroneo=true` + prefijo `[anulado] ` en `titulo`.
- **Audit log**: trigger `audit_recordatorios` con `centro_id` directo (rama de `audit_trigger_function` sin cambios respecto a F6-A).
- **Realtime**: `recordatorios` publicada para el badge en vivo; la RLS de SELECT filtra los eventos.
- **`puede_recibir_mensajes`**: switch del canal para los broadcasts. La **visibilidad** in-app de `familias_aula`/`familias_centro` sigue la **pertenencia** (sin chequear el flag por niño, intratable en RLS multi-hijo); la **entrega push** (`expandirDestinatariosRecordatorio`) **sí** respeta el flag por niño. Trade-off documentado en ADR-0037.

## Agenda — citas con invitados nominales y RSVP (Fase 7b)

3 tablas — `citas`, `cita_invitados`, `preferencias_usuario` — y 3 ENUMs (`tipo_cita`, `cita_estado`, `rsvp_estado`). Ver [ADR-0039](../decisions/ADR-0039-modelo-agenda-citas-invitados-rsvp.md) y `docs/specs/agenda-citas.md`. Modelo de **invitación nominal** (separado de `eventos`, que es difusión).

- **Helpers nuevos** (`STABLE SECURITY DEFINER SET search_path = public`):
  - `centro_de_cita(p_cita_id)` → uuid; `organizador_de_cita(p_cita_id)` → uuid (leen `citas`).
  - `usuario_es_invitado_cita(p_cita_id)` → boolean (lee `cita_invitados` con `auth.uid()`).
  - **`usuario_es_audiencia_cita_row(p_centro_id, p_organizador_id, p_cita_id)`** → boolean. **Row-aware**: recibe los campos de `citas`, **NO re-lee `citas`** (evita el gotcha MVCC en `INSERT…RETURNING`). Devuelve `es_admin(p_centro_id) OR p_organizador_id = auth.uid() OR usuario_es_invitado_cita(p_cita_id)`. El helper interno consulta `cita_invitados` (tabla **distinta**) → MVCC no aplica.
  - Reutilizados: `es_admin`, `es_profe_de_nino`, `es_profe_de_aula`, `centro_de_nino`, `centro_de_aula`.

- **`citas`**:
  - SELECT: `usuario_es_audiencia_cita_row(centro_id, organizador_id, id)` (admin del centro, organizador, o invitado).
  - INSERT: `organizador_id = auth.uid() AND (es_admin(centro_id) OR (tipo='reunion_familia' AND es_profe_de_nino(nino_id) AND centro_de_nino(nino_id)=centro_id) OR (tipo='reunion_clase' AND es_profe_de_aula(aula_id) AND centro_de_aula(aula_id)=centro_id))`. Claustro/visita → solo admin. **tutor/autorizado no organizan** (sin rama). Espejo de la matriz AG-tipos.
  - UPDATE: `USING + WITH CHECK` simétricos `organizador_id = auth.uid() OR es_admin(centro_id)`. El server action limita columnas (editar/cancelar). Cancelar = UPDATE `estado='cancelada'` con `.select().maybeSingle()` (gotcha "USING falso → 0 filas").
  - DELETE: SIN policy → default DENY.

- **`cita_invitados`** (roster privado, AG-12):
  - SELECT: `usuario_id = auth.uid() OR organizador_de_cita(cita_id) = auth.uid() OR es_admin(centro_id)`. Un invitado solo ve **su** fila; la lista completa es solo para organizador/admin.
  - INSERT: `(organizador_de_cita(cita_id) = auth.uid() OR es_admin(centro_id)) AND centro_id = centro_de_cita(cita_id)`. Solo organizador/admin pueblan invitados (alta y "añadir"); el action expande grupos a personas (snapshot).
  - UPDATE: `USING + WITH CHECK` `usuario_id = auth.uid()` (el invitado responde su fila) `OR organizador_de_cita(cita_id) = auth.uid() OR es_admin(centro_id)` (el organizador marca al externo). El action separa los dos casos, limita columnas y enforza la ventana (hasta `hora_inicio`, AG-11). Idempotencia: `.select().maybeSingle()`.
  - DELETE: `organizador_de_cita(cita_id) = auth.uid() OR es_admin(centro_id)`. **Excepción explícita** al patrón "DELETE bloqueado" (análoga a `dias_centro`): quitar un invitado es gestión de lista; traza en `audit_log`. El invitado **no** puede auto-eliminarse (responde `rechazado`).

- **`preferencias_usuario`**: todas las operaciones con `usuario_id = auth.uid()` (aislamiento estricto, sin helpers; patrón `push_subscriptions`). NO se audita.

- **Audit log**: triggers en `citas` y `cita_invitados` (`centro_id` directo). Registro **administrativo** del RSVP (quién/cuándo), NO autorización legal (≠ F8). `preferencias_usuario` NO se audita.

- **Sin Realtime** en el core (el roster refresca al navegar).

- **Badge (RPC `contar_invitaciones_pendientes(p_centro_id)`, AG-14)**: solo las del centro que recibe (`20261021120000`). `SECURITY DEFINER STABLE`, usa `auth.uid()`. Cuenta `cita_invitados` `pendiente` del usuario JOIN `citas` `programada` y **aún no comenzada** (`(fecha + hora_inicio) AT TIME ZONE 'Europe/Madrid' > now()`), con `organizador_id <> auth.uid()` (el organizador no cuenta sus citas). Bypassa RLS pero solo cuenta filas del propio usuario → sin fuga (igual que la RPC de F6-C). **Sin push ni Realtime**. Test gateado: dos usuarios → cada uno su recuento; el organizador no cuenta las suyas; al aceptar deja de contar.

- **Gotcha MVCC**: `usuario_es_audiencia_cita_row` es row-aware (recibe `centro_id`/`organizador_id` por parámetro) y su lookup interno consulta `cita_invitados` (otra tabla). Igual `cita_invitados`, cuyo helper lee `citas`. Tests `.insert().select()` en ambas tablas como bloqueo de regresión.

## Autorizaciones y firma digital (Fase 8)

3 tablas — `autorizaciones`, `firmas_autorizacion`, `administraciones_medicacion` — y 5 ENUMs. Ver [ADR-0041](../decisions/ADR-0041-modelo-autorizaciones-firma-digital.md) y spec de arranque `docs/specs/autorizaciones-firma.md`. **Documentos legales: las 3 tablas SÍ se auditan** (a diferencia de los RSVP de F7b, que son registro administrativo). Sin Realtime.

> ⚖️ **Aviso legal**: F8 implementa un **mecanismo técnico auditable** (firma electrónica simple), **NO** certifica validez jurídica. Las afirmaciones de validez van marcadas ⚖️ y requieren abogado (eIDAS/LOPDGDD/normativa educativa). Ver ADR-0041 §legal.

### Helpers nuevos (`STABLE SECURITY DEFINER SET search_path = public`, GRANT `authenticated`)

- `centro_de_evento(p_evento_id)` → uuid; `es_profe_de_evento(p_evento_id)` → boolean (profe del aula del evento de ámbito `aula`).
- **`usuario_es_audiencia_autorizacion_row(p_centro_id, p_tipo, p_es_plantilla, p_ambito, p_evento_id, p_nino_id, p_aula_id)`** → boolean. **Row-aware** (recibe los campos por parámetro, **NO re-lee `autorizaciones`** → evita el gotcha MVCC en `INSERT…RETURNING`). admin ⇒ TRUE; plantilla del catálogo ⇒ `pertenece_a_centro`; `salida` ⇒ audiencia del evento; ámbito `nino` ⇒ `es_profe_de_nino OR es_tutor_de` (desde `20270115130000` la política añade que el autorizado solo ve las suyas: ver «El autorizado lee solo lo suyo»); ámbito `aula` ⇒ `es_profe_de_aula OR es_tutor_en_aula`; ámbito `centro` ⇒ `pertenece_a_centro`; legacy (nino_id seteado) ⇒ `es_profe_de_nino OR es_tutor_de` (rama inalcanzable desde `20261016120000`: el CHECK ya no admite esa forma). (Sustituye a la versión de 5 args de F8-0.)
- `autorizacion_aplica_a_nino(p_autorizacion_id, p_nino_id)` → boolean. Lee `autorizaciones` (tabla distinta de la que se inserta —`firmas`—, sin MVCC): plantilla ⇒ FALSE; `salida` ⇒ `evento_aplica_a_nino`; ámbito `aula` ⇒ matrícula activa; ámbito `centro` ⇒ niño del centro; resto ⇒ `nino_id = p_nino_id`.
- `autorizacion_firmable(p_autorizacion_id)` → boolean: `es_plantilla=false AND estado='publicada' AND texto_definitivo AND` dentro de vigencia (`hoy_madrid()`). Enforza el guard de texto PENDIENTE (no se firma un borrador).
- `autorizacion_plantilla_valida(p_plantilla_id, p_centro_id, p_tipo)` → boolean: existe plantilla `es_plantilla=true`, mismo centro+tipo, `publicada` + `texto_definitivo`. Gate del INSERT del tutor (B2).
- `medicacion_administrable_hoy(p_autorizacion_id)` → boolean (F8-3b): espejo SQL de `estado-firma.ts`. Calcula la política efectiva (`ninos.requiere_ambos_firmantes` ⇒ `todos_los_principales`), exige que la **última** decisión (`DISTINCT ON (firmante_id) … ORDER BY firmado_at DESC`) de los tutores principales sea `firmado`, y que `hoy_madrid()` esté dentro de la vigencia del tratamiento (que viaja en `firmas.datos.medicacion.fecha_inicio/fecha_fin`).
- **`archivar_autorizacion(p_autorizacion_id)`** → boolean — **RPC** `SECURITY DEFINER`, GRANT `authenticated`. Solo `tipo='medicacion'` no-plantilla; autoriza **`es_admin OR es_profe_de_nino`** (la familia NO); **idempotente**; setea `archivada_at=now()`, `archivada_por=auth.uid()`. Se hace por RPC **deliberadamente** para no ampliar la policy `autorizaciones_update` (autor|admin) a la profe (eso le abriría publicar/anular/editar el texto); el RPC toca solo las columnas de archivado.

### RLS `autorizaciones`

- **SELECT** `autorizaciones_select`: `usuario_es_audiencia_autorizacion_row(centro_id, tipo, es_plantilla, ambito, evento_id, nino_id, aula_id)` (row-aware).
- **INSERT** `autorizaciones_insert`: `creado_por = auth.uid()` AND ( `es_admin(centro_id)` | profe de salida `tipo='salida' AND es_profe_de_evento(evento_id) AND centro_de_evento(evento_id)=centro_id` | **tutor B2**: `es_plantilla=false AND tipo ∈ {recogida,medicacion} AND ambito='nino' AND nino_id NOT NULL AND plantilla_id NOT NULL AND es_tutor_de(nino_id) AND autorizacion_plantilla_valida(plantilla_id, centro_id, tipo)` ).
- **UPDATE** `autorizaciones_update`: `USING + WITH CHECK` simétricos `creado_por = auth.uid() OR es_admin(centro_id)`; la plantilla del consentimiento de imagen, solo `privado.es_responsable` (`20261030130000`; también la de las normas internas, hasta que el 4b-3 quitó el tipo, `20270110120000`). El server action acota columnas; el trigger `bloquea_texto_tras_firma` congela el alcance consentido una vez hay firmas, y desde `20261030130000` `autorizaciones_identidad_inmutable_trg` congela la identidad del documento para todos y siempre, salvo `postgres` ([su llave](#la-llave-de-postgres)): tipo, plantilla o instancia, ámbito, centro, niño, evento, aula, plantilla de la que sale y autor (23514). Archivar medicación NO pasa por aquí (RPC `SECURITY DEFINER`).
- **DELETE**: sin policy → **default DENY**. Retirar = `estado='anulada'` (conserva firmas). Archivar (`archivada_at`) ≠ anular.

### RLS `firmas_autorizacion` (append-only, inmutable)

- **SELECT** `firmas_select`: `firmante_id = auth.uid() OR es_tutor_de(nino_id) OR es_profe_de_nino(nino_id) OR es_admin(centro_de_nino(nino_id))`. Desde `20270115130000`, por columnas: el trazo, la IP, el navegador, el nombre tecleado, el comentario y `datos` salen por `contenido_firmas` (ver «El autorizado lee solo lo suyo»).
- **INSERT** `firmas_insert`: `es_tutor_de(nino_id) AND firmante_id = auth.uid() AND autorizacion_aplica_a_nino(autorizacion_id, nino_id) AND autorizacion_firmable(autorizacion_id)`. Solo el tutor del niño; un borrador/PENDIENTE no es firmable; el trazo (`firma_imagen`) es obligatorio al firmar (CHECK).
- **UPDATE / DELETE**: sin policy → **default DENY**. La firma es inmutable: **revocar o re-firmar = fila nueva** (`decision='revocado'`/`'firmado'`); el estado vigente es la última fila por (autorización, niño, firmante) ordenada por `firmado_at`. El **hash compuesto** (`texto_hash` = SHA-256 del texto exacto versionado + `datos` firmados) detecta cualquier alteración del documento.

### RLS `administraciones_medicacion` (doble confirmación)

- **SELECT** `adm_med_select`: `es_admin(centro_id) OR es_profe_de_nino(nino_id) OR tiene_permiso_sobre(nino_id, 'puede_ver_info_medica')` desde `20270115130000` (staff + la familia con el permiso de la ficha médica; hasta entonces, `es_tutor_de`: cualquier vínculo).
- **INSERT** `adm_med_insert`: `administrado_por = auth.uid() AND confirmado_por IS NULL AND (es_admin OR es_profe_de_nino) AND centro_de_nino(nino_id)=centro_id AND autorizacion_aplica_a_nino(...) AND medicacion_administrable_hoy(autorizacion_id)`. La familia NO registra; quien registra no se autoconfirma.
- **UPDATE** `adm_med_update_confirmar`: `USING (confirmado_por IS NULL AND administrado_por <> auth.uid() AND (es_admin OR es_profe_de_nino))` + `WITH CHECK (confirmado_por = auth.uid() AND administrado_por <> auth.uid() AND (es_admin OR es_profe_de_nino))`. El **segundo** staff (distinto del que administró) confirma nombrándose a sí mismo. La USING filtra solo pendientes → idempotencia por el patrón **"USING falso → 0 filas"** (`.select().maybeSingle()` en el action). El trigger `solo_confirmar` impide cualquier otra mutación y sella `confirmado_at` server-side.
- **DELETE**: sin policy → **default DENY**.

### Gotcha MVCC (Fase 8)

Todas las SELECT policies de F8 son seguras frente a `INSERT…RETURNING`: `autorizaciones_select` usa el helper **row-aware** de 7 args (no re-lee `autorizaciones`); las de `firmas_autorizacion` y `administraciones_medicacion` delegan en helpers que leen **otras** tablas (`autorizaciones`, `ninos`, `vinculos_familiares`, `eventos`) ya commiteadas. Resuelve el aviso de "Implicaciones para fases siguientes" de la sección MVCC de F5.

## Informes de evolución (Fase 9, F9-0)

2 tablas — `plantillas_informe`, `informes_evolucion` — y 4 ENUMs. Ver [ADR-0042](../decisions/ADR-0042-modelo-informes-evolucion.md) y spec `docs/specs/informes-evolucion.md`. **Ambas se auditan** (centro_id directo). Sin Realtime. Migración `20260609130000_phase9_0_informes_evolucion.sql`.

### Helpers nuevos (`STABLE SECURITY DEFINER SET search_path = public`, GRANT `authenticated`)

- `es_redactor_de_nino(p_nino_id)` → boolean. Profe del aula del niño con `tipo_personal_aula IN ('coordinadora','profesora')` (corte de autoría Q5/ADR-0032). Espejo de `es_profe_de_nino` + filtro de tipo: `tecnico`/`apoyo` **no** son redactores.
- `es_tutor_legal_de(p_nino_id)` → boolean. Vínculo `tutor_legal_principal`/`tutor_legal_secundario` (excluye `autorizado`). Para "tutor legal ve siempre" (Q7).
- **`usuario_es_audiencia_informe_row(p_centro_id, p_nino_id, p_estado)`** → boolean. **Row-aware**: recibe los campos del row por parámetro y **NO re-lee `informes_evolucion`** (evita el gotcha MVCC en `INSERT…RETURNING`, igual que F8). Sus lookups internos van a **otras** tablas (`roles_usuario`, `matriculas`, `profes_aulas`, `vinculos_familiares`). admin del centro o profe del niño (cualquier tipo) ⇒ TRUE (cualquier estado); familia ⇒ solo `publicado` y `es_tutor_legal_de OR tiene_permiso_sobre('puede_ver_datos_pedagogicos')`.
- Reutiliza: `es_admin`, `es_profe_de_nino`, `es_profe_en_centro`, `centro_de_nino`, `tiene_permiso_sobre`, `set_updated_at`.

### RLS `plantillas_informe`

- **SELECT** `plantillas_informe_select`: `es_admin(centro_id) OR es_profe_en_centro(centro_id)`. STAFF del centro (la profe necesita leer la plantilla para crear el informe). **La familia NO accede**: deliberadamente NO se usa `pertenece_a_centro`, que incluiría a los tutores (tienen fila en `roles_usuario`).
- **INSERT** `plantillas_informe_insert`: `es_admin(centro_id) AND creado_por = auth.uid()`.
- **UPDATE** `plantillas_informe_update`: `USING + WITH CHECK` `es_admin(centro_id)`. Archivar (`estado='archivada'` + `archivada_at/por`) pasa por aquí (solo admin).
- **DELETE**: sin policy → **default DENY**. Se archiva, no se borra.

### RLS `informes_evolucion`

- **SELECT** `informes_evolucion_select`: `usuario_es_audiencia_informe_row(centro_id, nino_id, estado)` (row-aware). Staff del aula (admin/profe del niño, incluido `tecnico`/`apoyo`) ve cualquier estado; familia ve **solo publicados** (tutor legal siempre; autorizado con `puede_ver_datos_pedagogicos` — Q7). Nunca borradores para la familia.
- **INSERT** `informes_evolucion_insert`: `creado_por = auth.uid() AND (es_admin(centro_id) OR (es_redactor_de_nino(nino_id) AND centro_de_nino(nino_id)=centro_id))`. `tecnico`/`apoyo` **no** crean (el helper los excluye).
- **UPDATE** `informes_evolucion_update`: `USING + WITH CHECK` `es_admin(centro_id) OR es_redactor_de_nino(nino_id)`. Cubre editar/publicar/despublicar. La regla de publicación (todos los ítems valorados, Q9) y el sellado de `notificado_at` (Q8, no re-aviso) los enforza el **server action** en F9-2, no la BD. **Sin ventana temporal** (Q6): se corrigen informes de períodos/cursos pasados (NO sigue ADR-0016).
- **DELETE**: sin policy → **default DENY**. Corrección = despublicar/editar.

### Gotcha MVCC (Fase 9)

`informes_evolucion_select` invoca `usuario_es_audiencia_informe_row`, que es **row-aware** y nunca re-lee `informes_evolucion` (sus lookups van a otras tablas ya commiteadas) → `.insert().select()` por la coordinadora funciona. Test explícito como bloqueo de regresión. `plantillas_informe_select` no usa helper que re-lea la propia tabla.

## Campaña de informes (Fase 9-5)

1 tabla — `campanas_informe` — y 1 ENUM (`estado_campana_informe`). Ver [ADR-0044](../decisions/ADR-0044-modelo-campana-informes.md) y spec `docs/specs/campana-informes.md`. **Capa de coordinación, NO una puerta**: no toca ni bloquea `informes_evolucion` (vínculo lógico por (centro, curso, período), sin FK — Q6). Se audita (`centro_id` directo). Sin Realtime.

- **`campanas_informe`** — plazo de entrega de informes por (centro, curso activo, período). Reusa los helpers existentes; **no crea helpers nuevos**.
  - **SELECT** `campanas_informe_select`: `es_admin(centro_id) OR es_profe_en_centro(centro_id)`. STAFF del centro (las profes necesitan leer la campaña y su fecha para el aviso de pendientes y el botón de publicar en lote). **La familia NO accede** (deliberadamente NO se usa `pertenece_a_centro`, que incluiría a los tutores — mismo criterio que `plantillas_informe` en F9).
  - **INSERT** `campanas_informe_insert`: `es_admin(centro_id) AND created_by = auth.uid()`. Solo la dirección abre campañas.
  - **UPDATE** `campanas_informe_update`: `USING + WITH CHECK` `es_admin(centro_id)`. Cubre cerrar, **reabrir** y **editar `fecha_limite`** (Q4). Solo admin.
  - **DELETE**: sin policy → **default DENY**. Cerrar (`estado='cerrada'`, reversible) sustituye al borrado; sin `deleted_at`.

- **Gotcha MVCC (Fase 9-5): no aplica.** `campanas_informe_select` usa `es_admin`/`es_profe_en_centro`, que leen `roles_usuario`/`profes_aulas` (otras tablas), **nunca** `campanas_informe`. Por eso **no** hace falta un helper row-aware nuevo (a diferencia de `informes_evolucion`, cuya audiencia depende de columnas del propio row). Test `.insert().select()` por el admin como bloqueo de regresión.

- **Pendientes derivados (sin RLS propia):** "informes pendientes de la campaña" no es una tabla; se computa en la app (niños con matrícula activa sin informe publicado de la terna) reusando la RLS de `informes_evolucion` y el patrón de avisos de INICIO de #64. La publicación en lote reusa `informes_evolucion_update` (Fase 9) — no añade policy nueva.

## Fotos y publicaciones — blog del aula + Storage (Fase 10)

3 tablas — `publicaciones`, `media`, `media_etiquetas` — + la columna `ninos.puede_aparecer_en_fotos` + **4 buckets de Storage**. Ver [ADR-0045](../decisions/ADR-0045-storage-buckets-y-blog-aula.md) y spec `docs/specs/fotos-publicaciones.md`. **Las 3 tablas se auditan** (`centro_id` directo). **Primer uso de Supabase Storage**: el acceso a los **objetos** se gobierna con políticas sobre `storage.objects`, no solo con la RLS de las tablas.

### Helpers nuevos (`STABLE SECURITY DEFINER SET search_path = public`, GRANT `authenticated`)

- `es_redactor_de_aula(p_aula_id)` → boolean. Profe del aula con `tipo_personal_aula IN ('coordinadora','profesora')` activa (corte de autoría P5/ADR-0032; espejo de `es_redactor_de_nino` por aula). tecnico/apoyo → false.
- `familia_ve_aula(p_aula_id)` → boolean. ¿Soy familia con `puede_ver_fotos` de algún niño matriculado activo en el aula? Aquí se **conecta a RLS real** el permiso `puede_ver_fotos` (inerte hasta F10) vía `tiene_permiso_sobre(nino, 'puede_ver_fotos')`.
- `nino_puede_aparecer(p_nino_id)` → boolean. Lee `ninos.puede_aparecer_en_fotos` (gate de etiquetado, P2).
- `publicacion_tiene_nino_sin_permiso(p_publicacion_id)` → boolean. ¿La publicación etiqueta a algún niño sin permiso? (para ocultarla a la familia al **revocar** — P2). Lee `media`/`media_etiquetas`/`ninos` (NO `publicaciones`).
- **`publicacion_etiqueta_hijo_de(p_publicacion_id)` → boolean (F10-2, histórico).** ¿La publicación etiqueta a un hijo del tutor actual **con** `puede_ver_fotos`? `EXISTS` sobre `media`/`media_etiquetas` con `es_tutor_de(nino) AND tiene_permiso_sobre(nino, 'puede_ver_fotos')`. **Row-aware**: lee `media`/`media_etiquetas`/`vinculos`/`ninos` (NO `publicaciones`). Migración `20260612120000_phase10_2_fotos_familia_historico`.
- Lookups: `aula_de_publicacion`, `centro_de_publicacion`, `autor_de_publicacion` (leen `publicaciones`), `publicacion_de_media` (lee `media`).
- **`usuario_ve_publicacion_row(p_centro_id, p_aula_id, p_publicacion_id)`** → boolean. **Row-aware** (recibe los campos por parámetro, **NO re-lee `publicaciones`** → evita el gotcha MVCC en `INSERT…RETURNING`). **`CREATE OR REPLACE` en F10-2** para añadir la vía histórica: `es_admin(centro) OR es_profe_de_aula(aula) OR (familia_ve_aula(aula) AND NOT publicacion_tiene_nino_sin_permiso(pub)) OR (publicacion_etiqueta_hijo_de(pub) AND NOT publicacion_tiene_nino_sin_permiso(pub))`. La 3.ª vía = "blog del aula activo" (matrícula activa); la 4.ª = **histórico** ("mi hijo sale etiquetado" aunque ya no tenga matrícula activa en esa aula → conserva lo pasado, no ve lo nuevo del aula). P2 + P-histórico. La 4.ª vía pasa por `es_tutor_de`, así que solo vale con el **vínculo vivo**: cubre el cambio de aula, **no la baja** (ver «Qué conserva la familia de cursos pasados»).
- Reutiliza: `es_admin`, `es_profe_de_aula`, `es_profe_de_nino`, `es_profe_en_centro`, `es_tutor_de`, `tiene_permiso_sobre`, `centro_de_aula`.

### RLS de las tablas

- **`publicaciones`**:
  - SELECT `publicaciones_select`: `usuario_ve_publicacion_row(centro_id, aula_id, id)` (row-aware). Staff del aula ve todo; familia con `puede_ver_fotos` ve **todo el blog del aula** (P2) salvo publicaciones que etiqueten a un niño sin permiso (ocultas).
  - INSERT `publicaciones_insert`: `autor_id = auth.uid() AND (es_admin(centro_id) OR es_redactor_de_aula(aula_id))` (P5). `centro_id` lo deriva el trigger del aula.
  - UPDATE `publicaciones_update`: `USING + WITH CHECK` `es_admin(centro_id) OR autor_id = auth.uid()` (editar; P-edición).
  - DELETE `publicaciones_delete`: `es_admin(centro_id) OR autor_id = auth.uid()` (**borrado real**, el objeto en Storage lo borra el server; P-borrado).
- **`media`** (SELECT hereda la visibilidad de su publicación vía lookups): INSERT/DELETE = autor de la publicación o admin. Sin UPDATE (default DENY; el procesado del pipeline F10-1 va por service role).
- **`media_etiquetas`**: SELECT vía la publicación de la media; INSERT = (autor o admin) **AND** `nino_puede_aparecer(nino_id)` (gate P2 — el aviso a la profe es UI F10-2); DELETE = autor o admin.
- **`publicaciones_de_la_familia(p_centro_id, p_limite)`** (`20270307120000`, 2026-12-28) → `SETOF uuid`. `SECURITY DEFINER`, `EXECUTE` solo para `authenticated`. Los ids de las publicaciones del centro que pasan **solo la rama de familia** de `usuario_ve_publicacion_row` (`familia_ve_aula` o `publicacion_etiqueta_hijo_de`, y en las dos `NOT publicacion_tiene_nino_sin_permiso`), de la más nueva a la más vieja, con el límite entre 1 y 200. Es para la profesora que es madre en su mismo centro: la RLS le da la unión de sus ramas, y la de la profe del aula no mira el consentimiento de imagen, así que en su blog de familia le llegarían las de su aula con un niño sin permiso; la app no puede quitarlas, porque `publicacion_tiene_nino_sin_permiso` está cerrada a las sesiones. No abre nada: es un subconjunto de lo que la política ya le deja leer, y solo ids. La app la llama solo con el alcance de familia (`alcanceComoFamilia`); para una familia sin otro rol, la consulta sigue siendo la de la RLS, y el test `profe-madre.rls.test.ts` compara las dos. Su guarda previa exige el md5 normalizado de `usuario_ve_publicacion_row`: si la política cambia, esta se revisa.
- **Gotcha MVCC (Fase 10):** `usuario_ve_publicacion_row` es row-aware y nunca re-lee `publicaciones`; sus lookups van a otras tablas. `media`/`media_etiquetas` resuelven la publicación con helpers que leen `publicaciones`/`media` (tablas distintas de la que se inserta) → `.insert().select()` seguro. Test explícito como bloqueo de regresión.

### Políticas de Storage (`storage.objects`)

Las rutas codifican el ámbito (`(storage.foldername(name))[n]`): `[1]=centroId` siempre; en `aula-fotos`, `[2]=aulaId`, `[3]=publicacionId`. Buckets **privados** (acceso solo por URL firmada ~1 h que genera el server tras autorizar) salvo el logo, **público**.

- **`aula-fotos`** (blog): SELECT = `usuario_ve_publicacion_row(centroId, aulaId, publicacionId)`; INSERT = `es_admin(centroId) OR es_redactor_de_aula(aulaId)` (P5); DELETE = `es_admin(centroId) OR autor_de_publicacion(publicacionId)=auth.uid()`.
- **`ninos-fotos`** (foto de la ficha, `ninos.foto_url`). Ruta `{centroId}/{ninoId}/…`. SELECT = `es_admin(centroId) OR es_profe_de_nino(ninoId) OR es_tutor_de(ninoId)`. Escribir/borrar = `es_admin(centroId)` (F10-0) **OR `es_tutor_de(ninoId)`** (F10-3, `[2]=ninoId`): el tutor sube/sustituye la foto de **su** hijo, dirección la de cualquiera. El `UPDATE` de `ninos.foto_url` (que el tutor no puede por la RLS de `ninos`) lo hace el server con **service role tras autorizar**.
- **`recogida-adjuntos`** (foto DNI de F8, `firmas.datos.adjuntos`). Ruta `{centroId}/{ninoId}/…` (el `{firmaId}` no existe al subir-antes-de-firmar). SELECT/INSERT **baseline** staff del centro (`es_admin OR es_profe_en_centro`, `[1]=centroId`) **+ F10-3** `es_tutor_de(ninoId)` (`[2]=ninoId`): el tutor sube/relee el DNI de **su** recogida (la lectura, desde `20270115130000`, el tutor legal o quien subió el fichero); DELETE = `es_admin`. _(Sustituido el 2026-11-20, `20270202120000`: el INSERT del personal ya no existe y el del tutor exige `puede_firmar_autorizaciones`; la lectura del personal sigue igual, a propósito. Ver «La recogida firmada: la subida, la lectura y el aviso».)_ La referencia se ata a la firma por el hash (`datos.adjuntos`). Sensible (DNIs de terceros) → RAT/retención en F11.
- **`centro-assets`** (logo, **público** — ADR-0010): SELECT público; escribir/actualizar/borrar = `es_admin(centroId)` (F10-0; el tutor NO escribe — verificado por test). En F10-3 dirección sube el logo aquí y repunta `centros.logo_url`.
- **Desde `20261027120000`** (PR 3 de la Fase 4), las policies de los buckets con niño, familia o aula en la ruta exigen además `ruta_coherente(bucket_id, name)`, y las de escritura de `centro-assets`, que la ruta tenga carpeta. Ver «Storage: las rutas no cruzan de centro».

### Políticas de Storage del tutor (F10-3)

Migración `20260613100000_phase10_3_adjuntos_storage_policies` (aditiva, solo `CREATE POLICY`; **no** toca las de F10-0). Suma al **tutor** (RLS de `storage.objects` es permisiva → OR entre políticas): `ninos_fotos_insert_tutor`/`ninos_fotos_delete_tutor` y `recogida_adjuntos_insert_tutor`/`recogida_adjuntos_select_tutor`, todas con `es_tutor_de(((storage.foldername(name))[2])::uuid)` (la de lectura, desde `20270115130000`, `es_tutor_legal_de` o el dueño del fichero: ver «El autorizado lee solo lo suyo»; la de subida de recogida, desde `20270202120000`, `tiene_permiso_sobre(…, 'puede_firmar_autorizaciones')`). **Aislamiento entre familias** verificado por `adjuntos-storage.rls.test.ts`: un tutor no escribe bajo el `{ninoId}` de otra familia; el logo solo lo escribe dirección.

## Postura de seguridad (octubre de 2026)

Viene de la auditoría F11-D de octubre y de la limpieza de RPCs para anon. La decisión y sus
alternativas están en [ADR-0053](../decisions/ADR-0053-postura-seguridad-bd.md). Aquí va lo que
hay que saber al escribir una policy, una función o una migración.

### Privilegios por defecto de Supabase y `anon`

Supabase concede por defecto `EXECUTE` a `PUBLIC` y a `anon` en cada función nueva, y todos los
privilegios en cada tabla. La anon key es pública porque va en el bundle, así que eso equivale a
abrir la función o la tabla a cualquiera por PostgREST.

- **Funciones:** toda función nueva lleva `REVOKE ALL ON FUNCTION … FROM PUBLIC, anon`. A quién se
  concede:
  - `authenticated`, solo si la app la llama con sesión;
  - ni siquiera a `authenticated` si solo la usan el servidor o el cron (`service_role`). Ejemplos:
    `purgar_sujeto_db`, `olvido_pendientes` y las de esqueletos.
  - las claves de Vault (`_get_medical_key`, `_get_sepa_key`) solo las ejecuta su dueño.

  Migraciones: `20261002140000` (10 RPCs críticas, #293), `20261002150000` (35 del grupo B, #295),
  `20261002160000` (20 helpers de RLS, #297) y `20261010130000` (las 46 funciones auxiliares que
  quedaban: `centro_de_*`, `hoy_madrid`, `menu_del_dia`…). Desde esta última, anon no puede
  ejecutar ninguna función de `public` salvo las de trigger, que no se pueden llamar por RPC.
  Desde `20261026120000`, 11 de esas 46 solo las ejecuta `service_role` y otras 7 comprueban el
  centro de quien llama (ver «Funciones auxiliares: solo contestan a su centro»). Y desde
  `20261028120000`, 24 viven en el esquema `privado`, fuera de la API (ver «Funciones auxiliares
  fuera de la API»).

- **Tablas:** anon no tiene ningún privilegio de tabla en `public` (ni `SELECT`), y
  `authenticated` no tiene `TRUNCATE` ni `MAINTAIN`, que no pasan por RLS
  (`20261010140000_fix_privilegios_tabla_anon`; antes solo `audit_log`, #283). Con la anon key,
  cualquier tabla da 42501 «permission denied for table». `authenticated` conserva `SELECT`,
  `INSERT`, `UPDATE` y `DELETE`, que acota la RLS.
- **Default privileges (la causa raíz):** desde `20261010140000`, lo que crea `postgres` en
  `public` ya no nace abierto a anon: ni tablas, ni funciones, ni secuencias. Las tablas nuevas no
  dan `TRUNCATE`/`MAINTAIN` a `authenticated`, y las funciones nuevas de `postgres` no dan
  `EXECUTE` a `PUBLIC` (default global de Postgres, quitado sin `IN SCHEMA`). Las funciones nuevas
  siguen recibiendo `EXECUTE` para `authenticated` y `service_role`: si solo las usa el servidor,
  hay que quitárselo a `authenticated` a mano.
- **Policies:** todas las del esquema `public` son `TO authenticated`. Eran 156 `TO public` y se
  pasaron con `20261002160000`, sin cambiar `USING` ni `WITH CHECK`; una guarda en la migración
  impide que quede ninguna.
  - anon ya no las evalúa: sin llamar a ningún helper. Desde `20261010140000` ni siquiera llega a
    ellas: no tiene privilegio de tabla y recibe 42501 antes de la RLS.
  - La única excepción deliberada es `storage.objects · centro_assets_select`, el logo del bucket
    público (ADR-0010).
- **El orden importa.** Primero las policies a `TO authenticated` y después el REVOKE de los
  helpers. Al revés, las lecturas de anon pasarían de «0 filas» a «permission denied for function»,
  que además revela que la tabla existe y está protegida.

### «Sin uid» en funciones `SECURITY DEFINER`

Una función que acepte `auth.uid()` NULL solo deja pasar a:

- `auth.role() = 'service_role'`;
- una sesión directa sin JWT: `session_user <> 'authenticator'` y sin `request.jwt.claims`.

PostgREST entra siempre como `authenticator`, así que una petición anónima nunca cuenta como sesión
directa. El resto recibe 42501. Aplicado en las RPCs de olvido, consentimientos e imagen
(`20261001130000`, #284; `20261002140000`, #293). En `otorgar_consentimiento_imagen`, quien no es
admin ya no puede atribuir el consentimiento a otro tutor: `p_tutor := auth.uid()`.

### Actor humano en `audit_log`

`audit_trigger_function` graba `usuario_id = auth.uid()`. **Una escritura con service role graba
NULL** en `usuario_id`; desde `20261011130000` deja en `actor_sistema` qué operación fue (`system:purgar_sujeto_db`, `system:purgar_expediente_vencido` o `system:service_role`; `system:purgar_esqueleto_huerfano_nino` puede quedar en filas de antes de `20261210120000`, que la retira). La etiqueta solo se lee sin humano: nunca tapa a una sesión. Por eso las escrituras en tablas auditadas van con la sesión del usuario:

- **Si la RLS de filas basta,** con el cliente de sesión. Ejemplos: `ninos_admin_all` y
  `familia_tutores_*` al aprobar cambios pendientes, o `media_delete`.
- **Si hace falta escribir columnas concretas** que una policy no puede acotar, con una RPC
  `SECURITY DEFINER` que la app llama con sesión. Dentro, `auth.uid()` sigue siendo el `sub` del
  JWT. Son `actualizar_familia_nino`, `fijar_libro_familia_nino` y `quitar_foto_perfil_nino`
  (`20261005120000`, #307; reparada en producción con `20261005140000`, #308).
  - Autorización: `es_admin(centro del niño)` o `es_tutor_legal_de`.
  - Con el alta ya validada, el tutor recibe 42501 y su cambio va a `cambios_pendientes`; lo
    comprueba el helper interno `alta_validada_de_nino`.
- **El service role** queda para Storage y para el censo de escrituras justificadas que recoge #307.

### Rutas e identificadores del cliente: se validan en la BD contra la fila

**El principio (2026-11-06): si la base puede derivar un valor, no lo acepta del cliente.** Lo
compara con el que deriva, o lo pone ella. Comprobar la **forma** (un prefijo, una longitud, una
regex) no basta: deja pasar un valor bien formado que no es el de esa fila. Los tres casos en que la
base miraba la forma y no lo que ya sabía:

- **El MsgId de un fichero de remesa contra su propia marca.** Sale de la marca de la versión (#462);
  la base solo miraba el prefijo y la longitud, y con la marca de hoy aceptaba la fecha de otro día.
  Ahora lo compara con el que deriva de la marca (`20270107120000`).
- **La ruta guardada contra el dueño de la fila.** El export firma las rutas que hay guardadas; la
  base validaba su forma y no de quién era la carpeta. Ahora, triggers contra el dueño
  (`20261024130000`, `20270105120000`, abajo).
- **El bucket de una foto del blog contra el único que usa el blog.** `media` es solo del blog y su
  bucket es `aula-fotos`, pero la columna no tenía CHECK y el export firma el bucket de la fila. Que
  una fila con otro bucket no llevara a ningún fichero **era una casualidad de la forma de las rutas**
  (ningún otro bucket tiene ficheros de cuatro niveles), **no una defensa**. Ahora, CHECK
  `media_bucket_blog` (`20270107120000`).

Si la app va a usar después una ruta o un identificador con service role (borrar en Storage,
escribirla en otra tabla), la BD la valida contra la fila, no contra el valor de entrada:

- **`cambios_pendientes`:** CHECK `cambios_pendientes_ruta_documento_del_nino` (`20261003120000`,
  #300). En `ninos_libro_familia` y `datos_tutor_dni`, `payload->>'path'` tiene que ser
  `{centro_id}/{nino_id}/<nombre>.pdf`, con un solo segmento final `[A-Za-z0-9_-]`. `centro_id` lo
  fija el trigger BEFORE.
- **`media`:** trigger `media_validar_ruta_trg`, que llama a `media_validar_ruta` (`20261003140000`,
  #302).
  - `path` y `path_miniatura` tienen que ser `{centro}/{aula}/{publicacion}/<nombre>.jpg`, con el
    prefijo sacado de la publicación de la fila. Si no, da 23514.
  - Es un trigger porque `media` no tiene `aula_id` y un CHECK no puede consultar `publicaciones`.
- **`familia_tutores.dni_documento_path` y `mandatos_sepa.documento_path`** (`20261024130000`,
  PR 0b de la Fase 4): triggers `familia_tutores_validar_ruta_dni_trg` y
  `mandatos_sepa_validar_ruta_trg`. El export las firma con service role, y un tutor podía
  apuntar la suya al DNI o al mandato de otra familia, también del mismo centro.
  - DNI: `{centro}/{niño de esa familia}/<nombre>.pdf`. Mandato: lo mismo, o
    `{centro}/familia/{esa familia}/<nombre>.pdf`. `{centro}` es el de la familia. Si no, 23514.
  - NULL (y `''` en el mandato presencial) siguen valiendo, y solo se mira la ruta cuando cambia.
  - Test: `rutas-guardadas-export.rls.test.ts`.
- **Las otras tres que firma el export** (`20270105120000`, 2026-11-06), con el mismo mecanismo:
  `usuarios_validar_ruta_foto_trg`, `ninos_validar_rutas_trg` y `firmas_validar_adjuntos_trg`
  (funciones en `privado`). Medidas abiertas en producción en un ensayo terminado en RAISE: cada
  usuario apuntaba su foto a la carpeta de otro; la Dirección, que escribe la ficha del niño
  directamente (`ninos_admin_all`), la foto y el libro de familia a los de otro niño o a un objeto
  fuera de todo centro; y el tutor, con una plantilla de recogida publicada, firmaba con el DNI de
  la recogida de otro niño (`firmas_insert` no mira `datos`; hoy en producción no hay plantillas).
  - Foto del usuario: `{ese usuario}/<nombre>.jpg`. Foto del niño: `{su centro}/{ese niño}/<nombre>.jpg`.
    Libro de familia: `{su centro}/{ese niño}/<nombre>.pdf`. Adjuntos de la firma: bucket
    `recogida-adjuntos` y `{centro del niño}/{el niño de la firma}/<nombre>.jpg`. Si no, 23514.
  - Para todos (sesión, `service_role` y las funciones; no `postgres`, [su llave](#la-llave-de-postgres)).
    NULL pasa (las purgas la anulan) y solo se mira la ruta cuando cambia, o el centro del niño.
  - Test: `rutas-firmadas-dueno.rls.test.ts` (cada «no» con el fichero ajeno existente delante, y el
    control: la ruta propia entra y el export la firma).
- **`remesa_ficheros.msg_id`** (`20270107120000`): `registrar_fichero_remesa` exige
  `NIDO-{8 del id}-{AAAAMMDDhhmmss UTC de la marca}`, el mismo que `messageIdRemesa`; otro, P0001 con
  HINT `msg_id_no_es_de_la_marca`. Test: `remesa-ficheros.rls.test.ts`.
- **`media.bucket`** (`20270107120000`): CHECK `media_bucket_blog` (`bucket = 'aula-fotos'`), para
  todos. Test: `media-bucket-blog.rls.test.ts`.
- **La app comprueba lo mismo antes de borrar**, como segunda capa: `rutaDocumentoDelNino` y
  `rutaDeLaPublicacion`.

### Multicentro: coherencia de centro en la BD

Un trigger BEFORE INSERT OR UPDATE se aplica a todos, también a service role y a la RLS que se
salta con BYPASSRLS, salvo `postgres` ([su llave](#la-llave-de-postgres)). Así no pueden existir filas que crucen de centro y las lecturas nunca filtran
(`20261004120000`, #304):

- **`invitaciones_validar_centro_trg`:** el niño y el aula de la invitación son de su centro.
- **`anuncios_validar_aula_centro_trg`:** el aula del anuncio es de su centro.
- **Además:**
  - la rama admin de `anuncios_insert` exige `aula_id IS NULL OR centro_de_aula(aula_id) = centro_id`;
  - la rama `aula` de `usuario_es_audiencia_anuncio(_row)` comprueba el centro;
  - en la app, `destinatariosPushDeAnuncio` filtra por centro.

Las guardas de equivalencia de esa migración comparan la lógica normalizada (#305; regla en
`CLAUDE.md`).

#### Una fila y lo que nombra, del mismo centro, en todas las tablas (`20270108120000`)

Los dos triggers de arriba eran de dos tablas, y las policies miraban el centro a trozos: en
informes, citas y eventos, la rama de la profe comparaba el centro del niño o del aula y la de
Dirección (`es_admin(centro_id)`) no. Medido en producción el 2026-11-06, en un ensayo terminado
en RAISE con un segundo centro creado dentro: la admin de A creaba en A un informe, una cita, un
evento y unas normas del niño o del aula de B; matriculaba a un niño suyo en el aula-curso de B, y
la profe de B, que no es nada en A, lo veía; y la tutora de B, que tampoco es nada en A, leía el
informe publicado de su hijo escrito en A.

- **La defensa, en la base y para todos** (sesión, `service_role`, funciones; no `postgres`, [su
  llave](#la-llave-de-postgres)): un trigger `zz_centro_coherente` por tabla, BEFORE INSERT OR
  UPDATE de `centro_id` o de sus columnas. Si no, **23514 con HINT `centro_ajeno`** y el mensaje
  `<tabla>.<columna> no es del centro de la fila`. `zz_` para correr después de los
  `*_set_centro_id`, que ponen el centro solo si llega NULL (los BEFORE van por orden de nombre).
- **Dos clases**, las dos del catálogo, no de una lista a mano:
  - **tablas con `centro_id`** que apuntan (FK) a otra con `centro_id`
    (`privado.centro_coherente_pares()`): lo nombrado es del centro de la fila;
  - **tablas sin `centro_id`** con dos o más FK a tablas con centro
    (`privado.centro_coherente_cruces()`: `confirmaciones_evento`, `firmas_autorizacion`,
    `profes_aulas`, `remesa_fichero_adeudos`): todo lo nombrado, del mismo centro;
  - y **`matriculas`, a mano**: el niño y el aula-curso, que se nombra por una FK compuesta. Las
    dos funciones solo leen FK de una columna.
- **La comprobación de cada tabla se genera en la migración**, con sus columnas escritas. Leer el
  catálogo en cada escritura costaba ×20 a ×26; la generada, +17 % a +21 % (de 10 a 13 µs por fila).
  Medido en la CI con 20 000 filas en `recordatorios`, con el trigger afirmado antes de medir. No se
  regenera sola: una FK nueva entre tablas con centro necesita su comprobación, y
  `centro-coherente.rls.test.ts` (que lee el catálogo) se pone rojo hasta que la tenga.
- **«Esta no, y por esto»**: una columna que no deba mirarse va en
  `privado.centro_coherente_excepciones` con su motivo (CHECK de al menos 30 caracteres). Hoy está
  vacía. Nunca un olvido.
- **Los números son un suelo, no la cuenta cerrada.** En el ensayo: 75 pares en 38 tablas (32 de
  ellas, con 63 pares, escribibles por una sesión), 4 tablas de cruce y `matriculas`, 43 triggers.
  El método no ve las FK compuestas (hoy solo la de `matriculas`; otra rompe la guarda y el test),
  las columnas que nombran algo sin FK (hoy 8 uuid en tablas con centro, todas polimórficas:
  `registro_id`, `sujeto_id`, `ref_id`, `token`), los ids dentro de json o arrays, lo que llega a un
  centro a más de un salto ni otros esquemas. La primera versión del censo se saltó `matriculas`
  por mirar solo FK de una columna: por eso.
- **Dos capas en los tests que ya afirmaban el rechazo.** Cinco tests esperaban el código de la
  defensa de antes (42501 de la RLS, 23503 de la FK) y ahora llega primero el del trigger. Afirman
  los dos: el del trigger si está, y la defensa de antes medida sola, con el trigger deshabilitado
  en una transacción que se deshace (`src/test/rls/defensa-sin-centro-coherente.ts`). Quitar el
  trigger los deja en verde por la defensa vieja; lo que se pone rojo es la cobertura.
- Tests: `centro-coherente.rls.test.ts`, y los cinco: `b1-tarifa-concepto-anio`,
  `b2-beca-comedor-v2` (dos), `pase-servicios-unico` y `messaging` (t25).

### Invitaciones: la sesión no ve ni escribe el token (PR 0a, Fase 4)

Migración `20261024120000_fix_invitaciones_token_y_cuenta_operativa`. El enlace de una
invitación completa el alta a medias de su email y le fija la contraseña, y el token es lo único
que lo protege. La directora podía conseguirlo por tres vías: leerlo con su sesión, crear una
invitación con el token que ella eligiera, o cambiar el email de una invitación cuyo token ya
conocía. Y «sin roles vivos» incluía al superusuario (ADR-0061) y a quien perdió su rol.

- `authenticated` no tiene INSERT ni UPDATE en `invitaciones`, ni SELECT de `token`. Lee las
  otras 14 columnas y conserva el DELETE. La app escribe las invitaciones con service role.
  **Cada columna nueva de `invitaciones` necesita su `GRANT SELECT (columna)` explícito.**
- `cuenta_ha_operado(usuario)` (solo `service_role`): TRUE si tuvo alguna vez un rol, vivo o
  retirado, o es superusuario. La aceptación (`acceptInvitationCore`) y la página de la
  invitación no completan como alta nueva una cuenta así: va por B8 y entra con su contraseña.
- Test: `invitacion-toma-de-cuenta.rls.test.ts`, contra el GoTrue real.

### Entre centros no se vincula a nadie sin que acepte (PR 1, Fase 4)

Migración `20261025120000_fix_vinculacion_entre_centros` y el código del alta. Cierra D4 (el
oráculo del email, ADR-0053 apartado 9) y los cuatro huecos de vinculación. **La regla:** una
cuenta solo entra en un centro cuando ella misma acepta la invitación. El 2.º hijo de una familia
que ya es de ese centro sigue entrando directamente.

- **`crear_o_anadir_a_familia`** solo acepta un `p_usuario_id` que ya tenga perfil en
  `familia_tutores`, en una familia de `p_centro_id`, o una cuenta que no ha operado nunca (sin
  roles, ni superusuario, ni perfil): la recién creada de «Completar en Dirección». Lo demás da
  **42501**. La guarda previa exige el cuerpo de `20261002130000` (md5 normalizado).
- **`lista_espera.tutor_usuario_id`**: trigger `lista_espera_validar_tutor_trg` (BEFORE INSERT o
  UPDATE de la columna o del centro), con la misma exigencia, para cualquiera, también service
  role, salvo `postgres` ([su llave](#la-llave-de-postgres)): **23514**. Solo mira la columna cuando cambia.
- **La app:** la detección por email (`resolverTutorPorEmail`) solo mira este centro. Una cuenta
  de otro centro se ve como «familia nueva» y, al promover (`tutorDeEsteCentro`), se invita: la
  RPC crea su perfil sin cuenta. A una cuenta que ya existe no le llega el correo de GoTrue
  (`email_exists`): le llega un aviso por Resend (`enviarAvisoInvitacion`) que la lleva a
  `/profile/invitations`, y quien invita ve lo mismo que con un email sin cuenta.
- **Aceptar desde el perfil** (`acceptPendingInvitationCore`) enlaza `familia_tutores.usuario_id`
  y el nombre de la cuenta antes de crear el rol y el vínculo. Sin perfil pendiente, no sigue.
- «Completar en Dirección» con una cuenta que ya operó (de otro centro, el superusuario) no le
  crea cuenta ni le toca la contraseña: crea el alta y la invita. `crearTutorDirecto` tampoco
  reutiliza como «alta a medias» una cuenta que ya operó (`cuenta_ha_operado`).
- El parentesco del 2.º hijo solo se hereda de vínculos con niños de este centro.
- Si el correo de la invitación no sale, el alta queda creada, el prospecto sale de la cola y la
  directora lo lee (`alta_creada_sin_correo`). Nunca sigue en silencio.
- Test: `vinculacion-entre-centros.rls.test.ts`, contra el GoTrue real.

### Funciones auxiliares: solo contestan a su centro (PR 2a, Fase 4)

Migración `20261026120000_fix_funciones_auxiliares_centro`. `20261010130000` cerró a anon las 46
funciones auxiliares, pero con sesión seguían contestando a cualquiera, fuera cual fuera su centro:
son consultas por el id recibido. Censo en producción del 2026-10-20, por quién las usa:

- **11 sin ningún uso con sesión** (ni policies, ni CHECK, ni la app, ni funciones de invocador;
  solo las llaman funciones `SECURITY DEFINER`): sin `EXECUTE` para `authenticated`. Son
  `centro_abierto`, `centro_de_conversacion`, `centro_de_curso`, `centro_de_remesa`,
  `familia_de_nino`, `nino_de_conversacion`, `nino_de_recibo`,
  `publicacion_tiene_nino_sin_permiso`, `recibo_en_remesa`, `tiene_consentimiento_imagen` y
  `tiene_consentimiento`. Esta última, el consentimiento de cualquier usuario, la usa solo
  `marcar_matricula_lista`; cerrada del todo no se puede sondear. Si algún día la app la
  necesita, se abre con la comprobación de «solo el propio».
- **5 que la app llama y ninguna policy usa:** `menu_del_dia`, `tipo_de_dia`, `mes_cerrado`,
  `existe_consentimiento_imagen` y `nino_toma_comida_solida`. Si quien llama no es del centro
  (del niño, en las dos últimas), **42501**. Pasan de `sql` a `plpgsql` para poder abortar.
  Sin menú, `menu_del_dia` contesta lo mismo que antes: por PostgREST, una fila con todo a NULL
  (`getMenuDelDia` mira `row.id`).
- **`curso_activo_de_centro` y `es_tutor_en_centro`** también los llama la app, pero además los
  usan policies (`matriculas_profe_select`, `conversaciones_insert`, `recordatorios_*`) y, por
  dentro, `es_profe_de_aula` y `es_redactor_de_aula`. Esas se evalúan fila a fila, también sobre
  filas de otros centros: un RAISE rompería la consulta entera. Por eso a quien no es del centro
  no le contestan nada (NULL y FALSE), igual que si no hubiera curso o vínculo.
  `es_tutor_en_centro` solo contesta de uno mismo o a la directora de ese centro.
- «Del centro» es `pertenece_a_centro` (un rol vivo en él) o `es_admin`, que incluye al
  superusuario. A `es_admin` nunca se le pasa NULL: daría TRUE a cualquier admin. Sin sesión, solo
  el servicio («Sin uid» nunca es el servicio).
- Quedan 24 que usan policies o triggers de invocador, más 4 de reloj y puras. A esas **no** se
  les puede añadir la comprobación dentro: un `centro_de_*` que devolviera NULL a quien es de fuera
  dejaría pasar a todas las admins en las policies `es_admin(centro_de_X(...))`. Desde el PR 2b
  viven en un esquema que la API no expone (ver «Funciones auxiliares fuera de la API»).
- Test: `funciones-auxiliares-centro.rls.test.ts`.

### Storage: las rutas no cruzan de centro (PR 3, Fase 4)

Migración `20261027120000_fix_storage_ruta_coherente`. Las policies de `storage.objects` leían el
centro de la ruta (`[1]`) y, aparte, el niño, la familia o el aula (`[2]`, `[3]`), sin comprobar
que lo segundo fuera del primero. Cada rama miraba solo uno de los dos: el tutor de un niño de B
subía un PDF a `A/niñoB/` y la directora de A lo veía. Y en la raíz del bucket, sin carpeta, `[1]`
es NULL y `es_admin(NULL)` es TRUE para cualquier admin.

- **`ruta_coherente(bucket, name)`** (`SECURITY DEFINER`, `EXECUTE` para `authenticated` y
  `service_role`): TRUE solo si la ruta tiene centro y su `[2]` es un niño de ese centro; en el
  mandato por familia, `{centro}/familia/{familia}/` con la familia de ese centro; en
  `aula-fotos`, el aula del centro y la publicación de esa aula. Compara como texto y valida cada
  segmento antes de convertirlo a uuid (`'familia'::uuid` rompería el mandato por familia). Sin
  carpeta, FALSE.
- **28 policies** de `aula-fotos`, `dni-tutores`, `libro-familia`, `mandato-sepa`, `ninos-fotos`
  y `recogida-adjuntos` la añaden con AND, sin tocar el resto de su condición.
- **3 de escritura de `centro-assets`** (el logo, `{centro}/logo.png`) exigen carpeta. Su lectura
  sigue pública (ADR-0010).
- `usuarios-fotos` no entra: su `[1]` es el usuario, y sin carpeta sus helpers dan FALSE.
- `ruta_coherente` solo combina `centro_de_*`. Desde el PR 2b vive con ellos en `privado`.
- Test: `storage-ruta-coherente.rls.test.ts`.

### Funciones auxiliares fuera de la API (PR 2b, Fase 4)

Migración `20261028120000_fix_funciones_esquema_privado`. 25 funciones de `public` traducían un id
en otro sin mirar quién preguntaba (`centro_de_nino`, `centro_de_familia`, `autor_de_publicacion`,
`organizador_de_cita`, `ruta_coherente`…), y PostgREST las publicaba: con sesión, cualquiera sabía a
qué centro pertenecía un niño, una familia o un aula de otro centro. No se les puede poner la
comprobación dentro: un `centro_de_*` que devolviera NULL a quien es de fuera abriría las policies
`es_admin(centro_de_X(...))`, porque `es_admin(NULL)` es TRUE para cualquier admin.

- **Viven en el esquema `privado`**, que PostgREST no expone (solo `public` y `graphql_public`, en
  `config.toml` y en producción; en producción no hay pg_graphql). Por RPC no las encuentra nadie
  (PGRST202), y pedir el esquema da PGRST106. Precedente: `vigia`.
- **La nocturna lo vigila:** la huella del job vigía compara también `privado` entre producción y
  la efímera, y su paso d pide el esquema a la API con la anon key: si no contesta PGRST106, la
  nocturna da rojo y abre el issue.
- **`privado` no se añade nunca a los esquemas expuestos de la API.** Esa es la protección:
  `authenticated` conserva USAGE en el esquema y EXECUTE en las funciones, porque las policies se
  evalúan con su rol y tres triggers son de invocador (`anuncios_validar_aula_centro`,
  `invitaciones_validar_centro`, `media_validar_ruta`). `anon` no tiene USAGE.
- **Las 97 policies que las usan no se tocan:** siguen a la función por su oid. En `pg_policies`
  aparecen ahora como `privado.centro_de_nino(...)`.
- **Los 42 cuerpos que las llaman por su nombre se recrearon** con `privado.`: triggers que derivan
  el `centro_id`, la auditoría y RPCs `SECURITY DEFINER`. Una función nueva que use una de las 25
  la llama como `privado.X(...)`.
- Se quedan en `public` las 4 de reloj y puras: `hoy_madrid`, `dentro_de_ventana_edicion`,
  `_redactar_jsonb` e `idiomas_iso_2letras`. No leen ninguna tabla.
- Test: `funciones-esquema-privado.rls.test.ts`.

### Lo exclusivo de la admin — `es_responsable` (PR 1 del modelo de roles)

Migración `20261029120000_fix_roles_es_responsable`. El modelo de roles tiene tres niveles:
superusuario, admin (una por centro) y directora (una o varias). `es_admin` pasará a significar
«Dirección» (admin o directora) cuando exista el rol (PR 2). Antes, este PR separa lo que es solo de
la admin.

- **`privado.es_responsable(p_centro_id)`**: la admin viva del centro, o el superusuario si el
  centro existe. El cuerpo de `es_admin` sin DEFAULT y con una diferencia: **con NULL da FALSE**.
  Vive en `privado`: la usan policies y funciones del servidor, y la API no la publica.
- **Usan `es_responsable` (28 policies y 7 funciones; 26 policies desde el PR-9, que elimina `tipos_beca`):**
  - el centro: escribir `centros` (datos, logo y datos de acreedor SEPA), las 3 de escritura de
    `centro-assets` y `set_datos_acreedor`;
  - las cuotas: escribir `conceptos_cobro` y `tarifa_concepto_anio` (y `tipos_beca`, eliminada en el PR-9);
  - el curso: ponerlo en `cerrado`, o tocar uno cerrado, en `cursos_academicos`, y `cerrar_curso`. Desde
    `20270228120000`, sacar un curso de `activo` solo lo hace `cerrar_curso`, para todos (la puerta del curso activo);
  - la plantilla del consentimiento de imagen (`autorizaciones` con `es_plantilla`; y la de las
    normas internas hasta el 4b-3, `20270110120000`). Enviarla a un aula o al centro sigue siendo de
    Dirección;
  - los derechos RGPD: la rama de Dirección de `export_datos_sujeto`, `solicitar_olvido_nino`,
    `solicitar_olvido_usuario`, `olvido_pendientes` y `purgar_sujeto_db`, y leer `export_log`,
    `olvido_solicitudes` y `retencion_ejecuciones`;
  - el registro de auditoría (`audit_admin_select`);
  - los roles: escribir filas de `roles_usuario` e `invitaciones` con rol `admin`. Las de los
    demás roles siguen en `es_admin`.
- **Se quedan en `es_admin`**, porque Dirección los necesita: leer el centro, las cuotas y los cursos
  (la facturación), `get_datos_acreedor` (el XML de la remesa) y crear o activar un curso. Con el
  índice «un curso activo por centro», quien no es la admin solo activa si no hay ninguno activo: el
  paso de curso va por `cerrar_curso`.
- Las 4 policies `ALL` de `centros`, `cursos_academicos`, `roles_usuario` e `invitaciones` se
  partieron por orden (`*_admin_select`, `*_insert`, `*_update`, `*_delete`).
- **Sin cambio de comportamiento, salvo uno.** Todos los `centro_id` que se le pasan son NOT NULL,
  y con un centro no NULL las dos funciones dan lo mismo. La excepción es `audit_log`, cuyas filas
  de `usuarios` no tienen centro: antes las leía cualquier admin, ahora solo `service_role`.
  Además, `set_datos_acreedor(NULL, …)` da «No autorizado» en vez de no hacer nada.
- Test: `roles-es-responsable.rls.test.ts`. Lo que la directora no puede hacer se prueba cuando
  exista el rol.

### La directora — `es_admin` es Dirección (PR 2 del modelo de roles)

Migraciones `20261030120000_feat_rol_directora_enum` (el valor `directora` en `user_role`, sola
porque un valor nuevo de un enum no se puede usar en la transacción que lo añade) y
`20261030130000_fix_roles_directora`, que se aplica después.

- **`es_admin(centro)` es Dirección:** la admin o una directora del centro, o el superusuario. Todo
  el día a día que pasaba por `es_admin` le llega a la directora; lo exclusivo de la admin va por
  `privado.es_responsable` (ver arriba). `es_admin(NULL)` sigue dando TRUE para cualquier persona
  de Dirección de cualquier centro: nunca se le pasa NULL.
- **Anti-escalada:** en `roles_usuario` e `invitaciones`, crear, cambiar o quitar una fila de rol
  `admin` o `directora` exige `es_responsable`. Una directora no nombra a otra, no toca a la admin
  ni a otra directora, y no se toca a sí misma. Los demás roles siguen siendo de Dirección.
  Las únicas funciones que escriben roles de Dirección son `traspasar_admin` y
  `baja_de_direccion` (PR 4); el resto solo escribe `tutor_legal`, o los retira.
- **Una admin viva por centro:** índice único parcial `idx_roles_usuario_una_admin_viva`. El
  relevo de la admin es `traspasar_admin` (PR 4), que retira a la saliente antes de dar de alta a
  la entrante, en la misma transacción.
- **`firma_imagen_sync`** cuenta la firma presencial de la admin o de una directora del centro del
  niño. Antes miraba `rol = 'admin'`: la de una directora entraba por la policy y el
  consentimiento no se registraba.
- **Los roles se comparan como texto** (`rol::text IN ('admin', 'directora')`), para no usar el
  valor nuevo como literal en la migración que lo necesita.
- **Autorizaciones:** la identidad del documento no cambia (trigger
  `autorizaciones_identidad_inmutable_trg`, 23514), y la plantilla del consentimiento de imagen la
  edita solo la admin (y la de las normas internas, hasta que el 4b-3 quitó el tipo). Quien creaba una autorización (la directora, la
  profe de su salida o la familia de su recogida) podía cambiarle el tipo, el alcance o el centro
  mientras nadie la firmara: una familia convertía su recogida en las normas del centro para todo
  el centro o se la llevaba a otro centro, y una profe convertía su salida en la plantilla de las
  normas.
- **La app** reconoce el rol desde el PR 3 (ver la sección siguiente).
- Tests: `roles-directora.rls.test.ts` (hace el día a día, no hace lo exclusivo, no puede escalar,
  una admin viva por centro) y `autorizaciones-identidad.rls.test.ts`.

### La directora en la app (PR 3 del modelo de roles)

Sin migración. La BD ya autoriza (PR 1 y PR 2); la app deja entrar a la directora, no le enseña lo
que no es suyo y no escribe en su nombre lo que la BD no le dejaría escribir a ella.

- **En la app, `admin` es Dirección.** `resolver.ts` lee la fila `directora` de `roles_usuario`
  como rol `admin` (`rolDeLaApp`), y es el único sitio que la traduce: cada `rol === 'admin'` de la
  app es Dirección, como `es_admin` en la BD. `rolesDeAutores` también la devuelve como `admin`
  (la etiqueta «Dirección» del mensaje).
- **Lo exclusivo de la admin va por `esResponsable`:** la admin viva del centro o el superusuario,
  como `privado.es_responsable`. Está en `CentroDelUsuario` y en `ContextoCentro`, y en los helpers
  `esResponsableEn(supabase, usuario, centro)` y `usuarioResponsableEn(supabase, centro)`.
- **El proxy** deja pasar `admin` y `directora` en `/admin` y en `/teacher` (`proxy-roles.ts`):
  ve la fila tal cual, antes de que haya contexto de centro.
- **Guardas de las acciones exclusivas** (`usuarioResponsableEn`, antes de escribir): los datos y
  el logo del centro, los datos de acreedor, los conceptos de cobro y sus tarifas por año, los
  tipos de beca, confirmar el paso de curso (`cerrar_curso`), crear las plantillas legales y
  activar un curso cuando ya hay otro activo (lo cerraría). Una directora recibe «no autorizado»
  sin que la app escriba ni llame a la RPC. Sin la guarda, varias daban «guardado» sin guardar: un
  UPDATE sin RETURNING que la RLS deja en 0 filas no da error.
- **`sendInvitation`** escribe la invitación con service role, que se salta la anti-escalada de la
  RLS. Invitar a una directora exige `esResponsableEn` (desde el PR 4, `sendInvitation` no invita a
  una admin; solo la plataforma, con `platform_invitar_admin`, PR 2 de la Fase 5).
  Sin esa guarda, reconocer a la directora como Dirección le habría dejado nombrar a otra.
- **Menús y pantallas:** Centro y Auditoría no salen en el menú de una directora, y sus páginas la
  mandan a `/forbidden` (`buildSidebarItems` exige `esResponsable`, para que ningún layout se lo
  deje). En las páginas mixtas ve la página sin el botón exclusivo: el catálogo de conceptos, los
  tipos de beca y los datos de acreedor en Cuotas; la confirmación en Pasar de curso; crear,
  editar, publicar y anular las plantillas legales en Autorizaciones; los exports RGPD en la ficha
  del niño. En Cursos, con un curso activo, nadie ve «Marcar como activo», tampoco la admin: se le dice
  que cambiar de curso es pasar de curso, con el enlace (2026-12-16).
- **Invitación aceptada:** quien acepta una invitación de `directora` llega a `/admin`.
- Tests: `src/test/roles/directora-acciones.test.ts` (las guardas: hace el día a día, no hace lo
  exclusivo, no puede escalar; cada «no» con su ancla y la premisa de que la app la reconoce como
  Dirección), `roles-directora-app.rls.test.ts` (la lectura con su sesión contra la BD) y
  `sidebar-items.test.tsx` (el menú).

### Quién dirige el centro: directoras y traspaso (PR 4 del modelo de roles)

Migraciones `20261031120000_feat_motivos_baja_direccion` (dos valores de `motivo_borrado`, sola por
la misma razón que la del enum del PR 2) y `20261031130000_feat_traspaso_y_baja_direccion`.

- **`traspasar_admin(centro, nueva_admin)`** (`SECURITY DEFINER`, solo `authenticated`): la admin
  del centro traspasa la administración a una **directora viva del centro**, en una transacción.
  Retira la fila `admin` de la saliente y la `directora` de la entrante (`traspaso_admin`), da
  `admin` a la entrante y `directora` a la saliente: **la saliente queda como directora**. Solo
  quien tiene la fila `admin` viva (el superusuario no traspasa); a una profe, a alguien de otro
  centro o a sí misma, no (23514, 22023). Quien es de fuera se invita antes como directora.
- **`baja_de_direccion(centro, usuario)`**: una directora deja la dirección (`baja_direccion`). La
  da de baja la admin (o el superusuario), o se da de baja ella: la RLS no le deja tocar su propia
  fila. **La admin no se da de baja** (55000): primero traspasa, y la app le explica por qué.
- Dar otra vez un rol que la persona tuvo reactiva su fila retirada por `baja_direccion` o
  `traspaso_admin`. Desde `20261102120000` lo decide la tabla de motivos (ver «Lo que hace una
  invitación con una fila retirada»), también en las dos RPC.
- **Desde un centro no se invita a una admin** (`userRoleSchema` sin `admin`): aceptarla chocaba
  con el índice y la persona entraba sin rol. Se invita como directora y se le traspasa. La
  plataforma sí invita a la admin de un centro sin admin viva (`platform_invitar_admin`, PR 2 de la
  Fase 5), y si el centro consigue una entre medias, la aceptación da su mensaje propio.
- **En la app:** «Dirección del centro» (`/admin/direccion`), solo para la admin (menú y página):
  quién dirige el centro, invitar, dar de baja, traspasar y las invitaciones pendientes. «Dejar la
  dirección» también en el perfil, por centro. En el resto de la app, admin y directora son
  «Dirección» (`auth.select_role.roles`); en esta pantalla se dice quién administra.
- Tests: `direccion-traspaso.rls.test.ts` (las dos RPC contra la BD, cada «no» con el estado
  intacto, la vuelta del traspaso y la invitación de quien dejó la dirección) y
  `gestionar-direccion.test.ts` (las acciones de la pantalla).

### El personal que se va no entra: baja temporal y salida del centro

Migraciones `20261101120000_feat_motivos_baja_personal` (dos valores de `motivo_borrado`, sola por
la misma razón que la del enum del PR 2) y `20261101130000_feat_baja_temporal_y_salida_profe`.
Hasta ahora, sacar a una profe del centro era cerrar su aula (`terminar-asignacion`): su fila
`profe` seguía viva, seguía entrando y leía lo del centro (calendario, menús, eventos, los DNI de
las recogidas). **Decisión del responsable: quien no trabaja en el centro no entra y no ve nada.**
Son dos estados:

- **`baja_temporal`** (enfermedad, maternidad, excedencia): no entra y no ve nada. Al volver,
  Dirección la reactiva desde Personal, **sin invitación** (`reactivar_profe`).
- **`salida_centro`** (despido o se va): definitivo. Si vuelve, es un alta nueva con invitación;
  `reactivar_profe` contesta 55000.
- **`dar_de_baja_profe(centro, usuario, motivo)`** (`SECURITY DEFINER`, solo `authenticated`):
  Dirección (`es_admin`), en una transacción, retira la fila `profe` con el motivo y cierra todas
  sus asignaciones abiertas en el centro (`fecha_fin` = hoy, o su `fecha_inicio` si empieza en el
  futuro). Cerrar el aula libera el puesto de coordinadora para la sustituta. Otro motivo, 22023;
  quien no es personal activo del centro, P0002. Devuelve las asignaciones cerradas.
- **La garantía, en un solo sitio:** `es_profe_de_aula`, `es_profe_de_nino`,
  `es_redactor_de_aula`, `es_redactor_de_nino` y la rama de centro de
  `usuario_es_audiencia_anuncio(_row)` exigen, además de la asignación, un rol `profe` vivo en el
  centro (`es_profe_en_centro`). Sin rol, nada, aunque un camino deje una asignación abierta. **Un
  helper nuevo que dé acceso por `profes_aulas` lleva la misma condición.**
- `recogida-adjuntos` se queda como está (cualquier profe del centro lee los DNI: puede estar
  cubriendo la recogida de otra aula). La puerta se cierra por el otro lado: quien se va pierde el
  rol.
- **La aceptación de una invitación ya no entra en silencio sin rol.** Antes de tocar nada mira si
  la fila retirada de ese rol vuelve (`motivoQueImpideElRol`): la baja temporal da «tu acceso está
  en pausa», sin marcar la invitación. Qué hace con cada motivo lo decide desde `20261102120000`
  la tabla de motivos (ver la sección siguiente).
- **En la app:** `/admin/personal` lista al personal por su rol, no por sus aulas (antes, quien
  tenía el rol y ningún aula no salía), con «Baja temporal» y «Salida del centro», y aparte quien
  está de baja temporal, con «Reactivar».
- Tests: `baja-personal.rls.test.ts` (cada «no ve nada» con su control positivo delante, la
  garantía con el aula reabierta, reactivar, la salida y la aceptación) y
  `baja-personal.test.ts` (las acciones).

### Lo que hace una invitación con una fila retirada

Migración `20261102120000_feat_invitaciones_reactivan_o_crean`. `UNIQUE (usuario_id, centro_id,
rol)` de `roles_usuario` y `UNIQUE (nino_id, usuario_id)` de `vinculos_familiares` contaban
también las filas retiradas: con una, el INSERT daba 23505 y, según el sitio, la persona entraba
sin rol, **sin vínculo y sin aviso** (el upsert con `ignoreDuplicates` de `crearVinculoAutomatico`),
o el alta reventaba. Decisión del responsable:

- **La unicidad cuenta solo las filas vivas** (`roles_usuario_viva_key`,
  `vinculos_familiares_vivo_key`, índices únicos `WHERE deleted_at IS NULL`). Un `ON CONFLICT` o un
  `upsert` de supabase-js sobre esas claves no casa con un índice parcial: no se usan.
- **Qué se hace con la última fila retirada lo decide su motivo, en un solo sitio**
  (`privado.decision_ante_retirada`), para roles y vínculos:

  | Motivo                                                                                       | Qué pasa                               |
  | -------------------------------------------------------------------------------------------- | -------------------------------------- |
  | `revocacion_familia`, `baja_direccion`, `traspaso_admin`, `paso_a_superusuario`, `baja_nino` | Se reactiva la fila, tal cual          |
  | `purga_rgpd`, `salida_centro`                                                                | Fila nueva; la vieja queda intacta     |
  | `solicitud_olvido`, `baja_temporal`                                                          | Falla con 55000 y el motivo en el HINT |

  Sin `ELSE`: un motivo nuevo sin clasificar falla, la guarda posterior de la migración lo caza
  contra el catálogo y el mapa del test es un `Record` sobre el enum (no compila sin decidirlo).

- **`privado.dar_rol` y `privado.dar_vinculo`** aplican la tabla y son las únicas funciones que
  insertan en esas dos tablas (guarda posterior). Con una fila viva no hacen nada; con
  `p_solo_comprobar` no escriben y dicen lo que harían, o fallan igual. Sin `EXECUTE` para nadie:
  las llaman funciones `SECURITY DEFINER`.
- **Quién pasa por ella:** `traspasar_admin`, `crear_o_anadir_a_familia` (también el alta de un
  hermano: una cuenta con el olvido en curso no vuelve por ahí), la aceptación de una invitación
  (`dar_rol_de_invitacion` y `dar_vinculos_de_invitacion`, solo `service_role`) y el vínculo que
  crea Dirección (`crear_vinculo`, `es_admin` del centro del niño; un vínculo vivo sigue siendo
  23505).
- **Las reactivaciones propias** (`desarchivar_nino`, la familia revocada de
  `crear_o_anadir_a_familia`, `reactivar_profe`) miran solo la última fila retirada y se la saltan
  si ya hay una viva.
- **En la app:** la aceptación lo comprueba todo antes de tocar nada (rol y vínculos, sin
  escribir): la baja temporal da «tu acceso está en pausa» y el olvido «hay en curso una petición
  de borrado de tus datos», sin marcar la invitación. Al invitar a una profe de baja temporal,
  Dirección lee «reactívala desde Personal». El alta en Dirección con una cuenta con el olvido en
  curso da `tutor_olvido`.
- Tests: `invitaciones-motivos.rls.test.ts` (cada motivo del catálogo, en roles y vínculos; manda
  la última retirada; la unicidad de las vivas; las puertas; el alta de hermano, la familia
  revocada y desarchivar con una fila viva al lado).

### Las lecturas filtran por su centro (PR 0 de la Fase 5)

Sin migración. La RLS de una tabla de centro dice **quién** ve una fila, no **de qué centro es la
página**: al superusuario (admin de todos los centros) y a quien tiene rol en dos centros les
devuelve las filas de todos. Una consulta que confiaba en que «la RLS acota al centro» mezclaba
centros en cuanto existiera el segundo, y es el panel de plataforma de la Fase 5 el que lo crea.
`check-centro-activo` no lo veía: vigila `roles_usuario` y la cookie.

- **Censo** (AST de TypeScript, todas las cadenas `.from()`): 19 consultas en 14 sitios se
  acotan ahora al centro de la página o del registro. Entre ellas, el recuento de altas por validar
  y el resumen de asistencia del inicio de Dirección, los cinco avisos del personal en
  `getAvisosInicio`, el catálogo, las instancias y las plantillas enviables de autorizaciones, la
  cola de cambios pendientes y su contador, las plantillas de informe, las aulas de la profe (su
  inicio, informes, pendientes de campaña y recordatorios) y las normas internas del alta, que
  podían salir las de otro centro de la familia. `rolesDeAutores` (la etiqueta de cada mensaje)
  usa los roles del autor en el centro de la conversación.
- **9 consultas que acotaban en JS** o con un filtro añadido después a una variable llevan ahora
  el filtro en la consulta (mensajería, audiencias de anuncios y push, tutores de Dirección).
- **La guarda** `scripts/check-lecturas-por-centro.mjs` (CI y unit): toda cadena
  `.from('<tabla de centro>')` que lee, actualiza o borra filtra (`eq`, `in`, `match`) por
  `centro_id` (también de un embebido, `nino.centro_id`), por `id` o por una FK que no apunte a
  `usuarios`, leídas del catálogo de `src/types/database.ts`. Si cruza centros a propósito, lleva
  encima `// entre-centros: <motivo>`; una marca sobre una consulta que ya filtra es un error. Un
  filtro hecho en JS o añadido después a una variable no cuenta. Las tablas que no son de un centro
  están en `SIN_CENTRO`, cada una con su motivo, y una tabla nueva entra vigilada.
- **Entre centros, a propósito (23; 24 hasta `20261209120000`, que quita el listado del alta abandonada):** el módulo de contexto (los centros del usuario, el proxy,
  ¿opera en algún centro?), las invitaciones por token o por email, el export art. 15 del sujeto,
  y el olvido y la retención (trabajos del servidor; el olvido acota al centro de la solicitud si
  no es el último, ADR-0059).
- **Cómo acotar:** `.eq('centro_id', centroId)`; en una tabla sin `centro_id`, por el niño o el
  aula con un embebido `!inner` (`.select('…, nino:ninos!inner(centro_id)').eq('nino.centro_id',
centroId)`). La función que lista recibe el centro de quien la llama (`requireContextoCentro` en
  la página), no lo deduce.
- Tests: `src/test/guards/check-lecturas-por-centro.test.ts` (el árbol real y un árbol de mentira
  donde cada caso se pone rojo), `roles-de-otros.rls.test.ts` y `roles-directora-app.rls.test.ts`
  (la etiqueta del autor en cada centro).

### El panel de plataforma — `platform_metricas` (PR 1 de la Fase 5)

Migración `20261103120000_feat_platform_metricas`. El panel del superusuario (`/plataforma`)
enseña, por cada centro vivo, recuentos y alertas. Solo cifras, ningún nombre: mirar el panel no se
audita (decisión del responsable); entrar en un centro sí (`elegirCentro` →
`registrar_entrada_superusuario`).

- **`platform_metricas()`** (`SECURITY DEFINER`, `STABLE`, `search_path = public`; `EXECUTE` solo
  para `authenticated`). Su **primera sentencia es `is_superadmin()`**: si no, 42501. Nunca
  `es_admin(NULL)`, que da TRUE a cualquier persona de Dirección de cualquier centro. La guarda
  posterior lo comprueba en el cuerpo y que no nombre `es_admin`.
- **Cada recuento con su predicado de «activo», contando personas (o niños, familias, aulas)
  distintas con fila viva, nunca filas** (lección BC-8 de MisterFC: hay filas retiradas por media
  base de datos):
  - niños matriculados: matrícula `activa` sin baja ni borrado, en el curso activo, de un niño vivo;
  - en alta, aparte: matrícula `pendiente` o `lista` en el curso activo, sin matrícula activa;
  - familias vivas con al menos un niño matriculado;
  - personal: rol `profe` vivo; de baja temporal, aparte: sin rol vivo y con la última fila retirada
    en `baja_temporal` (las que `reactivar_profe` devolvería);
  - Dirección: rol `admin` o `directora` vivo;
  - aulas vivas configuradas en el curso activo;
  - invitaciones sin aceptar, sin rechazar y sin caducar.
- **Alertas:** sin admin viva; sin curso activo; y, solo sin admin, la última invitación de admin
  sin aceptar ni rechazar (`pendiente` o `caducada`). Los centros borrados no salen.
- **En la app:** `/plataforma`, gateado en el proxy (`esRutaDePlataforma` → `is_superadmin`; un
  fallo cuenta como «no») y otra vez en su layout. «Entrar» es `elegirCentro`, y «Salir del
  centro» lleva al panel.
- Tests: `platform-metricas.rls.test.ts` (una fila en cada estado no activo, recorriendo el
  catálogo de `motivo_borrado` y de `matricula_estado`, con la premisa delante; las alertas; un
  centro borrado; la admin, una directora, una profe y anon reciben 42501),
  `proxy-plataforma.test.ts` y el test del layout.

### Crear un centro e invitar a su admin (PR 2 de la Fase 5)

Migración `20261104120000_feat_platform_crear_centro`. El superusuario crea un centro desde el panel
(`/plataforma/nuevo-centro`) y le invita la admin. Decisiones del responsable: formulario con
nombre, dirección, teléfono, email de contacto e idioma (sin SEPA ni logo); el curso calculado por
la fecha y modificable; el email de la admin obligatorio; las aulas las pone la directora; sin
reglas de arranque; y nombres de centro únicos, bloqueado.

- **`platform_crear_centro(...)`** (`SECURITY DEFINER`; `EXECUTE` solo para `authenticated`): el
  centro, su curso (nace `activo`) y la invitación de su admin, en una transacción. Si algo falla,
  no queda nada. No siembra nada más.
- **`platform_invitar_admin(centro, email)`**: la invitación de admin es solo de la plataforma, al
  crear y siempre que el centro se quede sin admin viva. Con admin viva, 55000 (aceptarla chocaría
  con `idx_roles_usuario_una_admin_viva`). Sin email reenvía la última, con otros 7 días; con email
  crea una nueva y caduca las pendientes, así la última por `created_at` (la que lee
  `platform_metricas`) es siempre la vigente.
- **Las dos empiezan por `is_superadmin()`** (42501 si no) y escriben con la sesión del
  superusuario, que queda como actor en `audit_log`. La guarda posterior comprueba la primera
  sentencia, que no nombran `es_admin` y su md5 normalizado.
- **`idx_centros_nombre_vivo_unico`**: dos centros vivos no se llaman igual, sin distinguir
  mayúsculas ni espacios. Cubre también renombrar (`updateCentro` da `nombre_duplicado`). En los
  tests, `createTestCentro` añade al nombre el principio del id, así que no chocan aunque un fichero
  repita un nombre fijo.
- **Aceptar** una invitación de admin da el rol por `dar_rol_de_invitacion`. Si el centro consiguió
  admin entre la invitación y la aceptación, el 23505 del índice llega con su mensaje propio
  (`chocaConLaAdminViva` → `centro_ya_tiene_admin`) y la persona no entra como admin.
- **En la app:** «Nuevo centro» en el panel y, en cada centro sin admin, reenviar la invitación
  (pendiente o caducada) o invitar a otra persona. El correo sale con `enviarCorreoInvitacion`, el
  mismo que usa `sendInvitation`. Si no sale, el centro ya está creado y se dice.
- Tests: `platform-crear-centro.rls.test.ts` (crear sin nada más, nombres repetidos, renombrar,
  atomicidad, reenviar y otro email, 42501 a admin, directora, profe y anon, y la aceptación con y
  sin admin entre medias), y los unit de las acciones, del curso por fecha y de los errores.

### El parte de servicios, un listado único (PR-12 de recibos)

Migración `20261115120000_feat_pase_servicios_listado_unico`. El parte de servicios (mañana,
comedor y tarde) lo rellena quien esté en el comedor, y marca a todos los niños del centro, no solo
a los de su aula. Decisión del responsable.

- **`parte_servicio_diario`:** sus tres policies pasan de `es_profe_de_nino(nino_id)` a
  `es_profe_en_centro(centro_id)`, el rol `profe` vivo en el centro de la fila. Lo tienen la
  profesora, la tutora y la ayudante; su tipo en el aula no cuenta. `es_admin` sigue. La
  escritura exige además `centro_id = privado.centro_de_nino(nino_id)`: al insertar ya lo fuerza
  el trigger, pero un UPDATE podía cambiar el niño por uno de otro centro. Sigue sin DELETE.
- **`listado_pase_servicios(centro)`** (`SECURITY DEFINER`, `EXECUTE` solo para
  `authenticated`): los niños con matrícula activa en el curso activo, con **solo** nombre,
  apellidos y clase. La RLS de `ninos` y `matriculas` no deja a la profe ver a los niños de otras
  aulas, y abrirle esas tablas le daría la ficha completa de todos. Puerta: `es_admin` o
  `es_profe_en_centro` del centro pedido, si no 42501; con centro NULL también, porque
  `es_admin(NULL)` da TRUE a cualquier persona de Dirección.
- **En la app:** `/teacher/servicios`, en el menú de la profe y en el de Dirección, para el centro
  activo. El enlace del aula lleva ahí con su clase preseleccionada; la página por aula se retira.
- **`presente` sin DEFAULT** (`20261226120000`, ADR-0066): hasta entonces era `true`, y un parte
  creado sin decirlo (una profe por la API o `service_role`, medido en producción) afirmaba que el
  niño usó el servicio, que se cobra. Ahora quien lo apunta lo dice, o el INSERT falla (23502).
- Test: `pase-servicios-unico.rls.test.ts`.

### Cargo puntual a varios niños (PR-13 de recibos)

Migración `20261116120000_feat_cargo_puntual_varios_ninos`. Las excursiones y similares son cargos
puntuales que Dirección añade a todos o a algunos niños. No son los «proyectos y materiales», que
son conceptos mensuales fijos y los pone el motor.

- **`anadir_cargo_puntual(centro, año, mes, niños, descripción, importe, concepto)`**
  (`SECURITY INVOKER`, `EXECUTE` solo para `authenticated`): por cada niño, una línea manual en el
  recibo regular del mes de su familia, en una transacción. Es de invocador a propósito: la RLS de
  `recibos` y `lineas_recibo` (solo Dirección) y el congelado por estado siguen actuando.
  - Familia con el recibo en borrador: la línea entra en él. Sin recibo ese mes: se crea la carcasa
    en borrador, con el método congelado como el motor (la excepción del mes o el de la ficha).
  - Familia con el recibo ya validado: no se toca y sale «no incluida», con su estado.
  - El niño que ya tiene esa misma línea manual (misma descripción e importe) sale «ya incluido»:
    repetir el envío no cobra dos veces.
  - Puerta propia: `es_admin` del centro pedido, si no 42501; con centro NULL también, porque
    `es_admin(NULL)` da TRUE a cualquier persona de Dirección. Un niño de otro centro tumba el
    cargo entero (42501). Mes cerrado: P0001 «mes cerrado». El concepto, si viene, es un
    esporádico del centro; el importe, de 1 céntimo a 100 000 € (22023).
- **En la app:** «Cargo a varios niños» en el panel del mes de Cuotas, con los niños agrupados por
  clase.
- Test: `cargo-puntual.rls.test.ts`.

### La devolución llevada al siguiente recibo (PR-14 de recibos)

Migración `20261117120000_feat_devolucion_al_siguiente_recibo`. La cuarta salida de una devolución,
después de banco, efectivo y transferencia (PR-2). Decisión del responsable.

- **`resolver_devolucion(recibo, 'siguiente_recibo', …)`** (de invocador, como en el PR-2): una línea
  en el recibo regular de la familia del **mes siguiente** al del devuelto (diciembre → enero), por
  total + gastos, familiar (`nino_id` NULL) y manual (el motor la respeta al regenerar), con su origen
  en `lineas_recibo.arrastre_de_recibo_id`. Recalcula el total de ese recibo, y el original se queda
  `devuelto` con su salida. Todo en la misma transacción.
- **Al mes siguiente, sin saltos** (`20261118120000`, corrige la de `20261117120000`, que saltaba al
  primer borrador posterior). Si la familia se da de baja, la deuda sigue y necesita un recibo:
  - con el recibo de ese mes en borrador, la línea entra en él;
  - sin recibo ese mes, se crea en borrador con la línea, con el método como lo congela el motor (la
    excepción del mes o el de la ficha; con el mandato revocado, igual). El motor lo reutiliza al
    generar el mes y, sin niños activos, el barrido final lo conserva por su línea manual;
  - con el recibo de ese mes ya validado o en remesa: P0001 `recibo_siguiente_cerrado`, sin crear un
    segundo recibo del mismo mes;
  - sin recibo y con el mes cerrado (`mes_cerrado`): P0001 `mes_siguiente_cerrado`.

  En los dos últimos casos la app no ofrece la salida y dice por qué.

- **La línea solo la crea la función:** trigger `lineas_recibo_validar_arrastre` (BEFORE INSERT OR
  UPDATE, también para service_role, con el marcador local `app.resolver_devolucion` del PR-2). No se
  edita ni se mueve (`linea_arrastre`): su importe es la deuda. Una línea por devolución (índice
  único) y CHECK de su forma (`lineas_recibo_arrastre_forma`).
- **Borrarla deja la devolución sin resolver:** trigger AFTER DELETE `lineas_recibo_reabrir_devolucion`
  (`SECURITY DEFINER`, para no depender de la RLS de quien borra), que vale también cuando la línea
  cae en cascada con su recibo. `recibos_validar_devolucion` admite esa única vuelta atrás
  (`siguiente_recibo` → NULL, sin tocar el estado, los gastos ni la fecha) con el marcador
  `reabrir:<recibo>`. Si el recibo de origen existe y no se pudo reabrir, el borrado falla. Con el
  recibo de destino validado, el congelado por estado no deja quitar la línea.
- **El recibo de destino que también se devuelve** se trata igual, con las cuatro salidas: su total ya
  incluye la línea.
- **En la app:** «Al siguiente recibo» en «Resolver devolución», con el mes de destino y si el recibo
  se crea; en el panel del mes, la línea sale marcada «devolución», sin «Editar», y quitarla pide
  confirmación.
- Test: `devolucion-siguiente-recibo.rls.test.ts`.

### El sobrante cuando el cheque supera el recibo (PR-1c de recibos)

Migración `20261119120000_feat_cheque_sobrante`. El cheque guardería / ticket restaurant mayor que el
recibo, que el PR-1b dejó fuera. Decisión del responsable: el mismo trato que el desborde de beca, a
elección de la directora.

- **`cobrar_recibo_con_cheque`** (de invocador, como antes): con un cheque mayor, el recibo queda
  cobrado (`cobro_importe_centimos` = el cheque) y el sobrante **pendiente**, una fila de
  `beca_comedor_desborde` con `origen = 'cheque'`, en la misma transacción. Un recibo sin importe no
  se cobra con cheque (P0001 `recibo_sin_importe`). El CHECK del importe ya no exige que no supere
  el recibo.
- **La tabla distingue el origen:** `beca_comedor_desborde.origen` y
  `beca_comedor_transferencia.origen` (`beca` por defecto, o `cheque`), con una fila por recibo **y**
  origen: el desborde de beca de un recibo y el sobrante de su cheque no chocan.
- **`resolver_sobrante_cheque(recibo, via)`** (de invocador, `EXECUTE` solo para `authenticated`;
  puerta `es_admin` del centro del sobrante), una vez:
  - `diferir`: una línea de saldo a favor (negativa, familiar y manual) en el recibo de la familia del
    mes siguiente, con las reglas de la devolución llevada al siguiente recibo: en su borrador; si no
    lo tiene, se crea; validado (`recibo_siguiente_cerrado`) o con el mes cerrado sin recibo
    (`mes_siguiente_cerrado`), no. Como el desborde de beca, solo con hijos activos (`sin_hijos`).
    Sin reparto entre hermanos: no hay beca que repartir. La línea lleva su sobrante
    (`lineas_recibo.sobrante_de_desborde_id`).
  - `transferencia`: una fila pendiente de `beca_comedor_transferencia` con su origen, en la misma
    lista de Remesas, que se marca realizada como las de beca.
- **Solo lo escriben sus funciones** (marcador local `app.sobrante_cheque`, también para
  service_role): el sobrante (`beca_comedor_desborde_validar_cheque`), su transferencia
  (`beca_comedor_transferencia_validar_cheque`, que solo se deja marcar realizada) y su línea
  (`lineas_recibo_validar_sobrante`, que no se edita: `linea_sobrante`). El sobrante y su
  transferencia no se borran salvo con service_role (`sobrante_no_se_borra`): es dinero de la
  familia.
- **Borrar la línea deja el sobrante pendiente:** trigger AFTER DELETE
  `lineas_recibo_reabrir_sobrante` (`SECURITY DEFINER`, para no depender de la RLS de quien borra),
  también cuando cae en cascada con su recibo. Si el sobrante existe y no se pudo reabrir, el
  borrado falla (`sobrante_sin_reabrir`).
- **El motor no cambia:** solo mira desbordes de recibos en borrador, y el sobrante de un cheque
  cuelga de un recibo cobrado. Si el saldo a favor deja negativo el recibo del mes siguiente, lo
  arrastra su PASE 4 («Saldo mes anterior»).
- **El export del art. 15** dice el origen de cada exceso y transferencia.
- **En la app:** el diálogo de cobro avisa del sobrante; la gestión de cobros dice el sobrante y cómo
  se resolvió, y «Resolver sobrante» abre el diálogo del desborde con sus palabras; la lista de
  transferencias marca las del cheque; en el panel del mes, la línea sale marcada «saldo a favor»,
  sin «Editar», y quitarla pide confirmación. El panel del mes y el de becas solo leen los desbordes
  de beca.
- Test: `cheque-sobrante.rls.test.ts`.

### Un recibo, una remesa; y añadir recibos a una remesa en borrador

Migración `20261120120000_fix_remesa_recibo_unico`. Un mismo recibo podía entrar en dos remesas
vivas: la única unicidad era (remesa, recibo) y `crearRemesa` no volvía a comprobar en el servidor
que los recibos siguieran libres. Una pestaña abierta desde antes de crear la primera remesa, o dos
personas de Dirección a la vez, y el banco cobraba dos veces a la familia (el mismo fallo que la
devolución resuelta dos veces del PR-2). Y lo que faltaba, decisión del responsable: a una remesa en
borrador, con el fichero sin generar, se le **añaden** recibos. Generado el fichero o enviada, no se
toca.

- **`remesas.fichero_generado_at`:** la primera vez que sale el fichero pain.008 de una remesa en
  borrador. La pone la descarga del XML **antes** de leer los recibos que van en él (antes comprueba
  que el fichero sale, para no cerrar una remesa con un 422), y no se quita. Desde `20261220120000`
  la pone `registrar_fichero_remesa`, con el registro del fichero, y desde `20261221120000` nadie
  más: ni la sesión ni service_role (ver «Marcar enviada exige el fichero (R-4)»). También la pone en una
  remesa enviada que no la tenía. El `MsgId` (y el `PmtInfId`) del fichero sale de ella, no de la
  hora de la descarga, y desde la F2 de la fecha de cobro también `CreDtTm` y la fecha de los
  recibos sin la suya: dos descargas de la misma versión son el mismo fichero para el banco, que
  rechaza el segundo (`message-id.ts`). Tras ponerla se vuelve a leer, por si otra descarga la puso
  a la vez.
- **`recibos_remesa_validar`** (BEFORE INSERT OR UPDATE OR DELETE, `SECURITY DEFINER`):
  - bloquea la remesa: el envío, la marca del fichero y el borrado esperan al enlace;
  - entra un recibo solo en una remesa viva, en borrador y sin fichero (`remesa_cerrada`,
    `remesa_con_fichero`);
  - bloquea el recibo: dos remesas con el mismo recibo, a la vez, esperan una a otra y la segunda ve
    el enlace de la primera. Un recibo en una remesa viva no entra en otra
    (`recibo_en_otra_remesa`), también con service_role. El de una remesa borrada, sí;
  - el recibo es del centro de la remesa; con sesión, además, por banco, confirmado y con importe
    (`recibo_no_remesable`). service_role puede enlazar uno en otro estado: la red defensiva de
    `get_mandatos_remesa` tiene su test;
  - un enlace no cambia de remesa ni de recibo (`enlace_fijo`);
  - de una remesa enviada o con fichero no sale ningún recibo, salvo con service_role.
- **`remesas_proteger`** (BEFORE UPDATE): la marca del fichero no se quita, para nadie salvo
  `postgres` ([su llave](#la-llave-de-postgres)) (`fichero_generado`). Una remesa enviada no vuelve a borrador: con sesión desde aquí y, desde
  `20261227120000`, también con service_role; las dos cosas, salvo `reabrir_remesa` (ver «Reabrir
  una remesa»). Con sesión, ni la enviada ni la que tiene fichero se borran: sus recibos quedarían
  libres para otra remesa. Desde `20261228120000`, el borrado (soft delete), para todos, también
  service_role, salvo `postgres` ([su llave](#la-llave-de-postgres)), y tampoco la reabierta (ver «Borrar una remesa»).
- **`recibos_en_remesa_no_vuelven_a_borrador`** (BEFORE UPDATE OF estado, de `pendiente_procesar` a
  `borrador`, para todos salvo `postgres`, [su llave](#la-llave-de-postgres)): `desconfirmar_recibo` ya lo miraba, pero sin bloquear el recibo, y un
  enlace que entraba a la vez dejaba un borrador dentro de la remesa (`recibo_en_remesa`).
- **En la app:**
  - `crearRemesa` traduce lo que diga la BD y no deja la remesa vacía;
  - `anadirARemesa` mete los recibos marcados en una remesa en borrador sin fichero, todos o ninguno;
    en la lista de remesas, «Añadir N a esta remesa»; con el fichero generado, la remesa lo dice;
  - `marcarRemesaEnviada` pasaba la remesa a enviada **antes** de leer sus recibos, para que no
    entrara ninguno entre medias. Desde `20261221120000` es una sola llamada a
    `marcar_remesa_enviada`, que lo hace en una transacción (ver «Marcar enviada exige el fichero
    (R-4)»).
- Test: `remesa-recibo-unico.rls.test.ts`.

### El fichero de cada versión de una remesa (R-1)

Migración `20261220120000_feat_remesa_ficheros`; spec `docs/specs/altas-serie.md`, «Reabrir una
remesa» (R-1 y P-1). Hasta aquí el XML no se guardaba (G1): no había prueba de lo que se pidió al
banco, y dos descargas de la misma remesa podían llevar IBAN distintos para la misma familia.

- **El bucket `remesas-ficheros`**, privado y sin políticas en `storage.objects`: ninguna sesión lo
  lee ni lo escribe. La descarga (`/admin/remesas/{id}/xml`) autoriza con la sesión de Dirección y
  sube y lee con el cliente de servicio. Ruta `{centro}/{remesa}/{MsgId}.xml`.
- **`remesa_ficheros` y `remesa_fichero_adeudos`**: sin políticas ni privilegios para nadie,
  tampoco `service_role`; solo sus funciones. No se auditan (lo fiscal se borra sin copia).
- **`registrar_fichero_remesa(remesa, marca, MsgId, sha256, ruta, adeudos)`** (`SECURITY DEFINER`,
  `EXECUTE` solo para `authenticated`, `es_admin` del centro de la remesa): con la remesa
  bloqueada, pone la marca si no hay (una marca de ahora, ±10 min) y escribe el registro en la
  misma transacción, así que en `audit_log` queda quien la puso. Rechaza (P0001 con HINT): otra
  marca (`marca_distinta`), la versión ya guardada (`ya_guardado`), un `MsgId` o una ruta que no son
  de la remesa (`ruta_no_valida`), **un fichero que no está en el bucket** (`sin_fichero`: allí
  solo sube el servidor, así que una sesión no registra un fichero que NIDO no generó) y unos
  adeudos que no son exactamente los recibos cobrables de la remesa, con su importe, su
  `EndToEndId` y un mandato de su familia (`recibos_cambiaron`).
- **`fichero_remesa_vigente(remesa)`** (`es_admin`): la ruta y la huella de la versión de la marca
  actual; la descarga sirve el guardado si su huella es la registrada.
- **El plazo**: `ficheros_remesa_vencidos(años)`, `destruir_fichero_remesa(fichero, años)` y
  `ficheros_remesa_huerfanos()`, solo `service_role`. Los años los pasa el cron (`ANIOS_FISCAL`).
  Un fichero espera a la retención de cualquier familia suya (`privado.fichero_remesa_retenido`), y
  `privado.familia_fiscal_vencida` espera a que no quede ningún fichero con un recibo de la
  familia. FK RESTRICT a `remesas` y `recibos`.
- Test: `remesa-ficheros.rls.test.ts`. Que lo fiscal espere a sus ficheros, de principio a fin
  (una familia vencida por sus fechas con un fichero vivo no se destruye; el fichero vencido se
  borra en el orden del cron y después la familia sale): `retencion-fiscal.test.ts` (R-4).

### Marcar enviada exige el fichero (R-4)

Migración `20261221120000_feat_remesa_marcar_enviada`; spec `docs/specs/altas-serie.md`, «Reabrir
una remesa» (R-4 y las decisiones del responsable del 2026-11-02).

- **La marca solo la pone su registro.** `authenticated` tiene UPDATE sobre
  `fichero_generado_at` y `remesas_proteger` solo impedía quitarla: Dirección podía poner la marca
  (de la que salen el `MsgId` y la ruta del fichero) con un UPDATE directo o al crear la remesa,
  sin fichero detrás. Trigger `remesas_marca_solo_registro` (BEFORE INSERT OR UPDATE OF la
  columna, de invocador): la rechaza para todos, también service_role; no a `postgres` ([su llave](#la-llave-de-postgres)) (HINT
  `marca_solo_registro`), salvo con el marcador local `app.registrar_fichero` = el id de la
  remesa, que solo pone `registrar_fichero_remesa` (el patrón de `app.resolver_devolucion`).
  Con eso, una caída entre la subida y el registro deja la remesa sin marca: la siguiente descarga
  lleva otra marca y otra ruta, y guarda.
- **La remesa solo pasa a enviada por su función.** Trigger `remesas_enviada_solo_por_marcar`
  (BEFORE INSERT OR UPDATE OF estado), igual, con `app.marcar_remesa_enviada` (HINT
  `enviada_solo_por_marcar`). Sin él, un UPDATE directo se saltaba las dos exigencias de abajo.
- **`marcar_remesa_enviada(remesa)`** (`SECURITY DEFINER`, `EXECUTE` solo para `authenticated`,
  `es_admin` del centro de la remesa; devuelve cuántos recibos pasaron). Con la remesa y sus
  recibos bloqueados, en una transacción:
  - exige la marca y el fichero de esa versión guardado (`sin_fichero`: falta descargarlo);
  - exige que los recibos cobrables de la remesa (el filtro de `registrar_fichero_remesa`) sean
    exactamente los del fichero, con el mismo importe (`fichero_no_coincide`). Lo alcanza hoy un
    recibo que Dirección borra después de descargar el fichero, y un importe que cambia
    `service_role`;
  - pasa la remesa a enviada y **solo los recibos del fichero** a `enviado_banco`, con
    `hoy_madrid()`; pone `enviada_at` en el fichero. Quien marca queda en `audit_log`.
  - una remesa que no está en borrador, `ya_enviada`;
  - es `SECURITY DEFINER` y no de invocador, como decía la spec: `remesa_ficheros` no tiene
    privilegios para las sesiones.
- **En la app:** `marcarRemesaEnviada` es una sola llamada a la función, y cada rechazo se dice con
  lo que hay que hacer (`errores-marcar-enviada.ts`).
- Tests: `remesa-marcar-enviada.rls.test.ts`. Los tests que necesitan una remesa con marca o
  enviada sin pasar por la función entera la preparan como `postgres`, con el marcador, por psql
  contra la BD efímera del CI (`src/test/rls/remesa-como-sus-funciones.ts`).

### El recibo y su dinero: solo por sus funciones (A y B)

Migración `20261222120000_feat_recibo_dinero_solo_por_funcion`; spec `docs/specs/altas-serie.md`,
«Las puertas del recibo» (decisiones A a E del responsable del 2026-11-02). La RLS de `recibos` deja
a Dirección INSERT y UPDATE de cualquier columna, y el congelado exime entero a `service_role`: los
estados de dinero del recibo se ponían y se quitaban por fuera de sus funciones.

- **Trigger `recibos_dinero_solo_por_funcion`** (BEFORE INSERT OR UPDATE OF estado, de invocador),
  para todos, también `service_role`; no a `postgres` ([su llave](#la-llave-de-postgres)):
  - **A.** Un recibo solo entra en `enviado_banco` con el marcador local
    `app.marcar_recibo_enviado` = su id (HINT `enviado_solo_por_marcar`). Ni con un UPDATE desde
    ningún estado ni con un INSERT.
  - **B.** Un hecho de dinero no se deshace por fuera (HINT `hecho_de_dinero`): de `cobrado_manual`
    no se sale, y de `enviado_banco` solo a `devuelto`, que es la devolución que anota Dirección.
- **`marcar_remesa_enviada`** pasa los recibos del fichero uno a uno, cada uno con su marcador, y lo
  limpia al acabar. Es el único que lo pone. El marcador es el id de la fila, como el de la remesa,
  así que el de otro recibo no vale.
- **Lo que no tocaba:** la salida de `devuelto` (`recibos_validar_devolucion`, que sigue igual), las
  entradas en `devuelto` y en `cobrado_manual`, y confirmar y desconfirmar. Las cierra
  `20261223120000` (C y D, la sección siguiente).
- **`service_role` y el congelado (E, decisión):** `congelar_si_mes_cerrado` sigue eximiendo a
  `service_role`. Con esa llave se puede cambiar el contenido de un recibo confirmado y borrar un
  recibo regular que no está en borrador, pero ya no poner ni quitar sus estados de dinero. Se deja
  porque la usan la limpieza de los tests, el borrado de un centro y las destrucciones por plazo.
  Hoy ningún guion la usa para corregir un recibo. El día que haga falta, se hace con una función
  con nombre y su registro en `audit_log`, nunca con un UPDATE suelto.
- Tests: `recibo-dinero-solo-por-funcion.rls.test.ts`. Los fixtures que necesitan un recibo enviado
  lo pasan como la función, con su marcador, por psql (`pasarAEnviadoComoMarcar`, en
  `src/test/rls/remesa-como-sus-funciones.ts`). Por psql y sin JWT, el congelado actúa igual que
  dentro de la función llamada con sesión, porque mira `auth.role()`.

### La devolución, el cobro a mano, confirmar y desconfirmar: por sus funciones (C y D)

Migración `20261223120000_feat_recibo_devuelto_cobrado_por_funcion`; spec
`docs/specs/altas-serie.md`, «Las puertas del recibo» (decisiones C y D, para todos, también
`service_role`; no a `postgres`, [su llave](#la-llave-de-postgres)).

- **`marcar_recibo_devuelto(recibo, fecha, gastos)`** y **`marcar_cobrado_manual(recibo, forma,
fecha, nota)`** (de invocador, `EXECUTE` solo para `authenticated`, `es_admin` del centro del
  recibo, con el recibo bloqueado). Sustituyen a los dos UPDATE directos de la app, con los mismos
  rechazos y su HINT:
  - **la devolución:** fecha futura (`fecha_devolucion_invalida`), anterior al envío
    (`devolucion_antes_del_envio`), gastos negativos (`gastos_invalidos`) y un recibo que no está
    enviado (`no_devolvible`). Conserva `fecha_envio_banco`;
  - **el cobro a mano:** un SEPA pendiente (`sepa_por_remesa`), un devuelto
    (`devolucion_por_resolver`), otro estado (`no_cobrable_manual`), una forma que no es efectivo ni
    transferencia (`forma_no_valida`: el cheque va por `cobrar_recibo_con_cheque`), fecha futura
    (`fecha_cobro_futura`) y una nota de más de 500 (`nota_cobro_larga`). La nota vacía se guarda
    como NULL.

  Un recibo que no existe, o que la sesión no ve, da `no_encontrado`.

- **`recibos_dinero_solo_por_funcion`**, ampliado, para todos salvo `postgres` ([su llave](#la-llave-de-postgres)):
  - entrar en `devuelto`, solo con `app.marcar_recibo_devuelto` (`devuelto_por_funcion`);
  - entrar en `cobrado_manual`, solo con el marcador del cobro a mano, del cheque
    (`app.cobro_cheque`) o de la devolución resuelta (`app.resolver_devolucion`)
    (`cobrado_por_funcion`);
  - de borrador a pendiente, solo con `app.confirmar_recibo`, y la vuelta, solo con
    `app.desconfirmar_recibo` (`confirmar_por_funcion`, `desconfirmar_por_funcion`). Así la marca de
    cierre (`cierre_mensual`) la ponen y la quitan siempre las suyas. Por fuera, con el mes cerrado,
    la vuelta a borrador dejaba el mes cerrado con un borrador dentro;
  - un recibo nace en borrador (`recibo_nace_en_borrador`). En pendiente solo nace el esporádico de
    `crear_recibo_esporadico`, que genera el id antes para su marcador, y el re-giro de
    `resolver_devolucion`.
- Tests:
  - `recibo-devuelto-cobrado-por-funcion.rls.test.ts`;
  - el unit `recibo-devuelto-cobrado-keys.test.ts`, que compara los HINT de cada función con el
    mapa de la app (`errores-devuelto-cobrado.ts`).

  Los fixtures llegan a su estado con `insertarRecibos` y `prepararRecibo(s)` (en
  `src/test/rls/remesa-como-sus-funciones.ts`): el recibo nace en borrador y pasa cada paso con el
  marcador de su función, como `postgres` y con el claim de `service_role`, igual que iban con
  `serviceClient`.

- **Las defensas de antes, detrás.** Por fuera de las funciones responde primero este trigger, y
  las defensas que ya había en el mismo camino (`recibos_validar_cobro_manual`, el trigger del
  cheque, `recibos_validar_devolucion`, `recibos_validar_sin_desborde`,
  `recibos_en_remesa_no_vuelven_a_borrador` y los CHECK) solo se alcanzan con el marcador puesto.
  Sus tests lo miden con `intentarConMarcador`, que siempre se deshace y lleva su control positivo.
  `recibos_congelar` corre ANTES que este trigger (orden alfabético): con sesión, a un recibo en
  remesa que vuelve a borrador le responde él («recibo en remesa: no se puede modificar»).
- **Los rechazos de las dos funciones, medidos uno a uno** (mutaciones en CI: quitado cada uno, su
  test se pone rojo), salvo:
  - **la fecha futura de la devolución y el SEPA pendiente**, que el trigger de detrás repite con el
    mismo código, HINT y mensaje. Por la app no se distinguen; lo que los separa es quién lanza el
    RAISE, y su test lo afirma con el contexto del error (`quienRechaza`, por psql);
  - **`es_admin` (42501), que no se puede alcanzar con la RLS de hoy:** la política de UPDATE de
    `recibos` ya pide `es_admin` del centro, así que el `FOR UPDATE` de la función no encuentra la
    fila de quien no lo es y responde antes `no_encontrado`. Se queda como segunda capa, sin test
    que la alcance: no es probable mientras la política siga así.
- **El DEFAULT de `recibos.estado` es `borrador`** (`20261224120000`; hasta entonces era
  `pendiente_procesar`, y un INSERT sin estado lo rechazaba `recibo_nace_en_borrador`). Las
  funciones y la app que crean recibos dicen su estado igualmente.

### Reabrir una remesa

Migración `20261227120000_feat_reabrir_remesa`; spec `docs/specs/altas-serie.md`, «Reabrir una
remesa» (decisiones del responsable del 2026-10-31 y del 2026-11-03).

- **`reabrir_remesa(remesa, n_recibos, total_centimos)`** (`SECURITY DEFINER`, `EXECUTE` solo para
  `authenticated`): solo la admin del centro (`privado.es_titular`; la directora, el superusuario,
  la profe y otro centro, 42501). Se reabre cualquier remesa con algo que reabrir, también la que
  consta como enviada: la app no sabe si el fichero llegó al banco, y lo que protege del doble
  cobro es el `MsgId` estable y el aviso, no impedirlo. Con la remesa y sus recibos bloqueados:
  - sus recibos en `enviado_banco` vuelven a `pendiente_procesar`, sin `fecha_envio_banco`; los
    devueltos y los cobrados a mano no se tocan;
  - la remesa vuelve a `borrador`, sin `fecha_envio_banco` ni marca: la descarga siguiente es una
    versión nueva, con otro `MsgId` y su fichero;
  - el fichero guardado de la versión **no se borra** (es la prueba de lo que se envió): queda con
    `reabierta_at`;
  - una fila directa `remesa_reabierta` en `audit_log` (ver `data-model.md`);
  - con un número de recibos o un importe que no es el que vio la persona, nada (40001, HINT
    `remesa_cambiada`), como `dar_deuda_por_perdida`;
  - una remesa en borrador sin fichero generado, nada (HINT `nada_que_reabrir`), y el mensaje dice
    por qué: el fichero no se ha generado nunca, y en borrador ya se edita.
- **El aviso y la comprobación leen la misma consulta:** `resumen_reabrir_remesa(remesa)` (la misma
  puerta) devuelve lo que la app enseña (estado, fecha de envío, marca, fichero guardado, los
  cobrables con su número, familias e importe, y cuántos enviados, devueltos y cobrados), y sale de
  `privado.resumen_reabrir_remesa`, la consulta que mira `reabrir_remesa`. Los cobrables son el
  filtro de `registrar_fichero_remesa` y `marcar_remesa_enviada`.
- **Los marcadores** (el patrón de la casa: el id de la fila): `app.reabrir_remesa` = la remesa, en
  `remesas_proteger`, para quitar la marca y volver de enviada a borrador; `app.reabrir_recibo` = el
  recibo, en `recibos_dinero_solo_por_funcion` (B), para la vuelta de `enviado_banco` a
  `pendiente_procesar`. Ningún otro camino, para nadie salvo `postgres` ([su llave](#la-llave-de-postgres)).
- **Un recibo devuelto o cobrado a mano no se desvincula de su remesa** (`recibos_remesa_validar`,
  HINT `recibo_con_historia`): solo pudo llegar ahí con un fichero que el banco recibió, y quitarlo de
  la remesa reabierta borraría la prueba que se guarda el fichero para dar (decisión del
  responsable del 2026-11-03). Para las sesiones: service_role conserva la excepción que el trigger
  ya tenía en el DELETE, porque la limpieza de un centro y la destrucción por plazo de lo fiscal
  (`destruir_fiscal_familia`) borran los enlaces de la familia en cualquier estado.
- **Medido en producción** (2026-11-03, ensayo terminado en RAISE, LF y CRLF): antes de la
  migración, service_role devolvía una remesa enviada a borrador y la sesión de la admin
  desvinculaba un devuelto y un cobrado; con ella, no, y reabrir la remesa de CEI Ejemplo (enviada
  sin fichero) deja su recibo pendiente y la remesa en borrador.
- **En la app:** «Reabrir» en la lista de remesas, solo para la admin (la página pasa
  `esResponsable && !esSuperusuario`) y solo en la enviada o la del fichero descargado. El diálogo
  lee el aviso (`leerAvisoReabrir`: el resumen, y los devueltos y cobrados por su nombre, que tienen
  que ser tantos como cuenta el resumen) y no ofrece confirmar hasta tenerlo; `reabrirRemesa` manda
  los números que se enseñaron. Cada rechazo con su clave (`errores-reabrir.ts`).
- **Borrarla:** una remesa reabierta no se borra (`remesa_con_historia`, `20261228120000`, la
  sección siguiente).
- Tests: `remesa-reabrir.rls.test.ts`; de la app, `reabrir-remesa.test.ts`,
  `leer-aviso-reabrir.test.ts`, `reabrir-remesa-dialog.test.tsx`, `remesas-panel-reabrir.test.tsx` y
  `remesa-reabrir-keys.test.ts`.

### Borrar una remesa

Migración `20261228120000_fix_remesa_borrado_solo_borrador_sin_fichero`. Decisión del responsable
del 2026-11-04, con el criterio de A y B: qué caminos legítimos borran remesas hoy.

- **Lo medido antes** (producción, 2026-11-04; solo lectura y ensayo terminado en RAISE): no hay
  ficheros de remesa huérfanos, ni puede haberlos por borrar una remesa. El barrido de retención
  (`ficheros_remesa_vencidos`, `destruir_fichero_remesa`) encuentra cada fichero por su fecha en
  `remesa_ficheros`, no por su remesa: con la remesa borrada lo sigue listando y destruyendo a su
  plazo. Y la FK RESTRICT de `remesa_ficheros` impide el DELETE de una remesa con fichero. Ese día:
  0 ficheros, 0 objetos en el bucket y ninguna remesa borrada nunca.
- **Lo que se cierra** es más pequeño: que una remesa con historia desaparezca de la app. Lo
  permitían service_role con cualquier remesa, también la enviada (`remesas_proteger` le dejaba
  pasar antes de mirar el borrado), y una sesión con la reabierta, que vuelve a borrador sin la marca
  pero conserva el fichero de su versión anterior.
- **La regla:** el soft delete solo de un borrador que nunca tuvo fichero registrado, para todos,
  también service_role, salvo `postgres` ([su llave](#la-llave-de-postgres)). Rechazos: la enviada (`remesa_cerrada`), la que tiene la marca
  (`remesa_con_fichero`) y la que tuvo un fichero (`remesa_con_historia`).
  `remesas_proteger` se queda sin ninguna excepción de service_role.
- **La pregunta del fichero** va en `privado.remesa_tuvo_fichero(remesa)` (`SECURITY DEFINER`, solo
  sí o no): `remesa_ficheros` no tiene privilegios para nadie y el trigger es de invocador.
  `EXECUTE` para `authenticated` y `service_role`, porque el trigger corre con su rol; fuera de la
  API.
- **El DELETE no cambia.** Los caminos legítimos de hoy, medidos uno a uno antes y después en el
  ensayo: el rollback de `crearRemesa` (soft delete de la remesa recién creada), el DELETE de la
  remesa vacía de `destruir_fiscal_familia` (también una enviada) y el borrado de un centro, en
  cascada.
- Test: `remesa-borrado.rls.test.ts`.

### Los mandatos SEPA: solo por sus funciones

Migración `20261225120000_fix_mandatos_solo_por_funciones`; decisión del responsable del
2026-11-03. Lo que se podía hacer antes, desde qué roles, qué lo medía y qué lo cierra:
[ADR-0065](../decisions/ADR-0065-mandatos-sepa-solo-por-sus-funciones.md).

- **Se cierra la escritura directa en `mandatos_sepa`:** ni las sesiones ni `service_role` tienen
  INSERT, UPDATE, DELETE, TRUNCATE ni MAINTAIN, y no hay políticas de INSERT ni de UPDATE. La
  lectura no cambia (`mandatos_sepa_select`).
- **Escriben solo sus funciones**, SECURITY DEFINER de `postgres`: `registrar_mandato_sepa` y
  `sustituir_mandato_sepa` (con sesión; desde `20270201120000` también `proponer_mandato_sepa` y
  `decidir_mandato_propuesto`), `anular_alta` y `destruir_fiscal_familia` (el servidor).
  La guarda de la migración exige que no haya otra. **Una escritura nueva de un mandato va por
  función, nunca por política ni por `service_role`.**
- Los tests que necesitan un mandato a mano lo escriben como `postgres` por psql
  (`src/test/rls/mandatos-como-postgres.ts`).
- Test: `mandatos-solo-por-funciones.rls.test.ts`.

### El mandato v2 y el CID obligatorio (0c-1 y 0c-2)

Migración `20261229120000_feat_mandato_v2_datos_y_cid_obligatorio`; spec
`docs/specs/altas-serie.md` («SEPA» y las decisiones del 2026-11-04).

- **Sin CID del centro no se firma ningún mandato** (revoca «El CID no toca el alta», del
  2026-10-31): `registrar_mandato_sepa` y `sustituir_mandato_sepa` dan P0001 `centro_sin_cid`
  cuando el centro de la familia no tiene `identificador_acreedor`, para la directora y para el
  tutor. Lo miran después de autorizar: a quien no está autorizado le siguen diciendo «No
  autorizado», sin revelar si el centro tiene CID.
- **El texto canónico v2:** `mandatos_sepa.version_canonico` (1 o 2; los de antes, 1), el
  documento de identidad y la dirección del titular (`titular_documento`, `titular_direccion`) y
  la foto del acreedor con la que se firmó (`acreedor_cid`, `acreedor_nombre`). Las dos funciones
  reciben esos cuatro datos como parámetros opcionales: sin ninguno, P0001 `v1_cerrado` desde
  `20261230120000` (hasta entonces, un v1: la app de antes de #488); con ellos, v2, y tienen que estar todos (`mandato_incompleto`), el CID y el
  nombre ser los del centro (`cid_distinto`, `acreedor_distinto`) y el hash un sha256 en
  hexadecimal (`hash_invalido`). La comprobación común es `privado.version_datos_mandato`, que no
  ejecuta nadie más que ellas.
- **El CHECK `mandatos_sepa_datos_por_version`** exige lo mismo a quien escriba la tabla como
  `postgres`: un v2 con todo y su hash, un v1 (de los que ya existían) sin ninguno de los cuatro. Va envuelto en
  `COALESCE(…, false)`: en un CHECK, NULL pasa, y sin él un v2 sin hash cumplía la regla (medido).
- **Fuera de `audit_log`:** `titular_documento` y `titular_direccion`, como `titular`. El CID y el
  nombre del acreedor sí entran. **En el export:** los cinco.
- **Nada recalcula hoy el hash de un mandato.** La versión es lo que permite hacerlo con el texto
  con el que se firmó. _(Sustituido el 2026-11-22: el v3 lo recalcula la base al firmar. Ver «El
  mandato SEPA como prueba».)_
- **En la app (#488):** los tres caminos (el alta, `/family/domiciliacion` y el presencial de
  Dirección, que hasta aquí iba sin hash) leen el CID y el nombre del centro con la sesión, piden
  «NIF o documento de identidad» y dirección del titular, calculan el hash del texto v2
  (`textoCanonicoMandatoV2`) y mandan los cuatro datos (`mandato-v2-servidor.ts`). Sin CID, el alta
  no monta el paso de domiciliación y se completa en efectivo, y Recibos y la ficha de la familia
  no ofrecen el botón; la ruta y la acción lo rechazan antes de subir nada si llega igual.
- **No se firman mandatos v1 nuevos** (`20261230120000`, #489, después del despliegue de #488).
  Los que ya existían (3 en producción el 2026-11-04) se quedan como están: firmados, con su hash
  recalculable con el texto v1. Dos defensas con HINT distinto, para que un test vea cuál rechaza:
  - `privado.version_datos_mandato` da `v1_cerrado` a la llamada sin los datos del v2, antes de
    escribir (en `sustituir`, antes de revocar el activo). Cubre a las sesiones y a service_role.
  - El trigger `mandatos_sepa_v1_cerrado` (`privado.mandato_v1_cerrado`, BEFORE INSERT OR UPDATE),
    para todos, también el SQL Editor mientras el trigger esté puesto y encendido (`postgres`
    conserva [su llave](#la-llave-de-postgres); los tests lo desactivan para preparar un v1): un INSERT v1 no entra, y un UPDATE que deja
    la fila en v1 solo vale si ya era v1 y no cambia lo firmado (familia, IBAN, titular,
    identificador, firma, nombre tecleado, hash, fecha, método y los datos del v2;
    `v1_solo_existentes`). Revocar uno existente, sí; volver a firmarlo en su sitio como v2 (el
    reintento del alta), también.
  - `version_canonico` pasa a DEFAULT 2.
- Test: `mandato-v2.rls.test.ts` y `mandato-v1-cerrado.rls.test.ts` (los v1 existentes los crea
  `insertarMandatoV1Existente`, con el trigger apagado solo para ese INSERT; `insertarMandato` da un
  v2 completo si no se le pasa la versión). Los centros de test llevan el CID de prueba (`CID_PRUEBA` en
  `setup.ts`) salvo que se pida `sinCid`. En la app: `mandato-sepa/__tests__/route.test.ts`,
  `gestionar-domiciliacion-familia.test.ts`, `documento-identidad.test.ts`, `mandato-sepa.test.ts`
  y `estado-alta.test.ts`.

### El mandato SEPA como prueba (2026-11-22, migración 1)

Migración `20270203120000_feat_mandato_prueba_sellada` (antes del despliegue: solo añade); spec
`docs/specs/mandato-sepa-cierre.md`, con las decisiones del 2026-11-22 literales. Medido abierto y
cerrado en producción (ensayos terminados en RAISE, LF y CRLF; `~/nido-logs/13/sepa/`).

- **El sello v3 ata el PDF a la firma.** El PDF lo compone el SERVIDOR, determinista (fecha de
  creación = la de firma, identificador interno sacado del identificador del mandato, textos
  congelados por versión en `mandato-pdf-plantillas.ts`): con los datos sellados sale el mismo
  fichero, byte a byte. El texto canónico v3 es el v2 más la dirección del acreedor, el sha256 del
  PDF, su idioma y la versión de su plantilla (`documento_sha256`, `documento_idioma`,
  `plantilla_pdf_version`, `acreedor_direccion`; CHECK `mandatos_sepa_documento_v3`).
  `privado.version_y_sello_mandato` RECALCULA el sello con lo que recibe (el IBAN en claro
  incluido; `privado.texto_canonico_mandato_v3`, el mismo texto que `textoCanonicoMandatoV3`) y
  rechaza `sello_distinto`; la ruta tiene que ser la del sello (`ruta_distinta`) y el fichero tiene
  que estar en el bucket (`sin_documento`); la dirección del acreedor, la del centro
  (`acreedor_distinto`). Sin el sha del PDF, las tres funciones siguen firmando el v2 de la app de
  antes; el presencial no tiene PDF (`v3_presencial`).
- **El fichero se llama por el sello**, `{centro}/familia/{familia}/mandato-{sello}.pdf`, y se sube
  sin `upsert`. Si el registro falla, el servidor lo borra; si no puede, solo cuenta el que la fila
  nombra.
- **Volver a firmar crea un mandato nuevo**: `registrar_mandato_sepa` con el mismo IBAN revoca el
  activo y crea otro (antes lo reescribía en su sitio y la firma anterior desaparecía).
- **Quién abre el PDF** (sin enlace, como la ficha firmada de la 10c): `abrir_documento_mandato`
  autoriza (Dirección del centro o un tutor de la familia: decisión de Jose, «es su cuenta», que vale
  mientras la cuenta sea común) y deja la fila en `lecturas_mandato_sepa` antes de que la ruta
  `/{locale}/mandato-sepa/{id}` lea un byte; los bytes salen con la misma sesión, sin caché. La
  tabla no tiene políticas ni privilegios para las sesiones; la leen Dirección y los tutores de la
  familia por `lecturas_mandato_sepa(familia)` (a un tutor, del personal solo el rol). El export
  enlaza a esa ruta.
- **El alta anulada**: el evento del final de `anular_alta` lleva `mandatos_destruidos`
  (identificador, cuatro últimos dígitos, estado, método, fecha de firma), con quién anuló y
  cuándo; nada de la familia, porque en `audit_log` no entra lo que la purga no sabe redactar.
- **El huérfano**: `mandatos_sepa_huerfanos()` (solo `service_role`) lista los ficheros del bucket
  que ninguna fila nombra, de más de un día; el cron los cuenta y los borra
  (`barrerMandatosHuerfanos`, clave `mandatosHuerfanos` de `retencion_pasadas`).
- **Lo que cierra la migración 2**, después del despliegue: la sección siguiente.
- Test: `mandato-prueba-sellada.rls.test.ts`.

### El mandato SEPA como prueba (2026-11-22, migración 2)

Migración `20270204120000_fix_mandato_prueba_inmutable` (después del despliegue de #543); spec
`docs/specs/mandato-sepa-cierre.md`, «La migración 2». Medido abierto y cerrado en producción
(ensayos terminados en RAISE, LF y CRLF; `~/nido-logs/13/m2/`).

- **El bucket `mandato-sepa`**: sin `mandato_sepa_update`, `mandato_sepa_update_familia`,
  `mandato_sepa_delete` ni `mandato_sepa_insert` (la de la ruta del niño). Quedan
  `mandato_sepa_select`, `mandato_sepa_select_familia` y `mandato_sepa_insert_familia`: con sesión,
  un PDF se sube por la ruta de la familia y se lee; ni se cambia ni se borra.
- **El PDF no cambia nunca, para nadie salvo `postgres`** (`mandato_sepa_objeto_defensa` en
  `storage.objects`, como `documentos_centro_objeto_defensa`): ningún objeto del bucket se
  sustituye ni se mueve (P0001 `pdf_mandato_inmutable`), tampoco con `service_role`; deja pasar la
  lectura (`updated_at`, `last_accessed_at` y las columnas generadas). **Un PDF que nombra un
  mandato solo lo borra `service_role`** (`pdf_mandato_solo_servidor`): la anulación del alta y la
  destrucción fiscal, que borran el fichero antes que la fila. El huérfano, que no nombra nadie, lo
  borra el barrido.
- **De la fila solo cambia el estado** (`zz_firma_inmutable`, `privado.mandato_sepa_firma_inmutable`;
  el criterio de la fase 3): `activo → revocado`, `propuesto → activo` y `propuesto → rechazado`
  (`transicion_no_valida`); `nino_id` solo a NULL (informativo, fuera del sello; lo pone
  `anular_alta`). Cualquier otro cambio, `mandato_inmutable`. **Borrar, solo con
  `app.borrar_sin_copia` y sin humano** (`borrar_solo_por_plazo`), el marcador que ya ponen
  `anular_alta` y `destruir_fiscal_familia`: tampoco en cascada desde el niño o el centro. La fila
  ya no la escribía ninguna sesión ni `service_role` (`20261225120000`); esto la cierra a las
  funciones. En un v1, el trigger del v1 dispara antes y da su motivo (`v1_solo_existentes`).
- **Un mandato digital nuevo es v3** (`zz_digital_v3`, `privado.mandato_sepa_digital_v3`,
  `digital_v3`), por cualquier función. El presencial sigue v2: no tiene PDF, la prueba es el papel.
- Las tres funciones, cerradas a todos los roles (también `service_role`); la guarda posterior lo
  comprueba, y la definición de los tres triggers.
- Test: `mandato-prueba-inmutable.rls.test.ts`.

### La red del export art. 15: cada columna, decidida

Migración `20261215120000_feat_export_recibos_red`. `export_datos_sujeto` escribe las columnas de
cada tabla una a una, así que una columna nueva se quedaba fuera sin que nadie lo decidiera (la
fecha de cobro de la F1 y la deuda dada por perdida de `20261212120000`, por ejemplo).

- **El catálogo** (`src/features/export/lib/columnas-export.ts`): por cada sección del export, cada
  columna de su tabla **sale** (con su clave), **no sale** a propósito (con su porqué, escrito para
  quien revise el export) o está **por decidir**. Es un `Record` sobre las columnas de la tabla en
  `Database`: una columna nueva en los tipos no compila hasta decidirla.
- **Los tests**: `columnas-export.test.ts` compara el catálogo con la última migración que define el
  export (lo que dice que sale, sale, con esa clave, y nada más; cada «no sale» con su porqué; lo
  por decidir es lo del 2026-11-01 y solo mengua). `export-columnas.rls.test.ts` compara el catálogo
  con las columnas vivas de la BD del CI (la descripción OpenAPI de PostgREST): los tipos se escriben
  a veces a mano. `export-datos-sujeto.rls.test.ts` comprueba que el recibo sale con exactamente sus
  claves.
- **Del recibo** salen además `id`, `regiro_de`, `diferencia_de` y `fecha_cobro_banco`. Los que
  no salen llevan su porqué en el catálogo. La deuda dada por perdida (`deuda_perdida_en`) **no
  sale**, decisión de Jose del 2026-11-01: el centro solo renuncia a una deuda para ejecutar un
  olvido, y la fecha revelaría al otro tutor que alguien de su familia lo pidió (art. 15.4 RGPD: el
  acceso no puede perjudicar los derechos de terceros). Coste asumido: el interesado ve sin pagar un
  recibo que nadie le va a reclamar.
- **Las reglas R1-R7 en la mitad de la BD** (`20261216120000`, trozo 2b; decididas por el
  responsable el 2026-11-01, el porqué de cada una en el catálogo): 207 columnas técnicas
  decididas por su clase, y el export añade las 64 claves de lo que sale (las fechas de registro,
  `borrado_en`, el motivo de la familia borrada, los ids y enlaces que unen dos cosas del propio
  export y la huella de las firmas). R1 y R2 en el recibo sustituyen a la decisión del #467, y lo
  dice su `nota`. Las claves de notificaciones y de invitación no salen nunca (R6), y del IBAN solo
  los 4 últimos dígitos (2026-10-14). Quedan 27 de contenido por decidir.
  Los nombres de otras personas (salen de un JOIN a `usuarios`, no son columnas) van en
  `NOMBRES_DE_OTROS`, y el test cuenta cada JOIN contra esa lista. La raya: personal del centro →
  el rol; familia del propio niño → el nombre. `otorgado_por` del consentimiento sale (es siempre
  un tutor del niño); `lector` de las lecturas de la ficha médica sale solo si quien leyó es de la
  familia (`rol_lector` tutor_legal o autorizado), y sustituye a la decisión de `20261128120000`,
  que daba siempre el nombre.
- **El contenido del usuario y de los cobros** (`20261218120000`, trozo 2c; decisiones del
  responsable del 2026-11-02): el método de pago elegido a mano, el origen de cada línea y de cada
  concepto asignado, el tipo de personal de la invitación y `por_plazo` del olvido. Y el prospecto
  de la lista de espera **entero**, nota incluida, en el export del tutor que lo apuntó: sustituye,
  solo para el export, a la decisión del 2026-10-14 (solo teléfono y email). Dentro de la app la
  familia sigue sin leer `lista_espera`.
- **El contenido del niño** (`20261219120000`, trozo 2d): del prospecto, cuándo se descartó; de
  los eventos, si pedían confirmación; de los recordatorios, si se enviaron por error;
  del olvido, `por_plazo`. En la app, las 96 columnas del niño que salían sin repasar quedan
  decididas; de los otros adultos no salen sus permisos ni, de sus firmas, la imagen, los datos de
  recogida ni el comentario, y quien está vinculado sale con su nombre. `matriculas.motivo_baja`
  sigue sin salir a la familia (decisión de Jose del 2026-11-02, que mantiene la del 2026-10-14 en
  contra de su criterio para `notas_admin`, asumido; lo valida el abogado en F11-B).
- **La mitad de la app** (trozo 3): `recolectar.ts` leía 19 tablas (y `roles_usuario`, en
  `rolesDelSujetoParaExport`) con `select('*')`, así que una columna nueva salía en el export sin
  que nadie la decidiera. Ahora pide a cada tabla solo las columnas que salen
  (`columnas-recolectar.ts`, `columnasDe`), con el mismo `Record` sobre los tipos. No cambia lo que
  sale: las 279 columnas que el `select('*')` sacaba el 2026-11-01 están como `saleSinRepasar`, en
  una lista fechada que solo mengua. Y un fallo de lectura rompe el export: con las columnas una a
  una, una que ya no está en la base da error, y antes ese error salía como una sección vacía.
  `columnas-recolectar.test.ts` corre los dos recolectores contra un cliente que apunta qué pide
  cada lectura, y `export-columnas.rls.test.ts` compara también este catálogo con la base.
- **Las reglas del trozo 2** (2026-11-01, decididas por el responsable; el texto de cada una en el
  catálogo): las columnas técnicas se deciden por clase. R1, las fechas de registro salen siempre.
  R2, `deleted_at` sale y `deleted_reason` solo en las filas de la propia persona. R3, `centro_id`
  no sale. R4, el uuid de una persona no sale; en seis sitios sale en su lugar el **rol a la
  fecha** (`roles-a-la-fecha.ts`: el vínculo con el niño, el rol en el centro y la asignación al
  aula de ese día; «soporte de la plataforma» para el superusuario; «no consta» si no se puede
  reconstruir), nunca el nombre. R5, un id o un enlace sale solo si une dos cosas que el propio
  export entrega. R6, las claves de notificaciones y de invitación no salen nunca. R7, la huella de
  una firma sale, y la IP y el navegador solo en las firmas propias.
- **En la mitad de la app (2a):** 146 columnas decididas por las reglas, y 133 de contenido salen
  sin repasar todavía (2d y 2c). Lo que el código necesita y no sale se pide igual y se quita
  antes de entregar (`seLee`). Las lecturas de la historia del rol van con el cliente de servicio.
- **Lo que queda**: las reglas en la mitad de la BD (2b) y el contenido, por tablas (2c, 2d).

### La fecha de cobro del recibo, y ponerla en bloque

Migración `20261214120000_feat_recibo_fecha_cobro`; spec `docs/specs/altas-serie.md`, «La fecha
de cobro». Decisión de Jose: «cada recibo tiene su propia fecha, si no indicas nada es el próximo
día, si indicas una fecha es cuando se indica». No se valida ningún plazo: el banco ajusta la fecha
(el plazo vigente es D-1, SDD Core Rulebook 2025).

- **`recibos.fecha_cobro_banco`** (date, NULL): la `ReqdColltnDt` del fichero. Sin ella, el fichero
  pone la del día de su versión (F2).
- **Trigger `recibos_fecha_cobro_proteger`** (BEFORE UPDATE OF la columna, para todos, también
  service_role, salvo `postgres`: [su llave](#la-llave-de-postgres)). El congelado de los recibos confirmados lista las columnas una a una, y una nueva
  quedaba libre en cualquier estado. La fecha solo cambia en `borrador` o `pendiente_procesar`
  (`fecha_cobro_recibo_cerrado`) y fuera de una remesa viva enviada o con el fichero generado
  (`fecha_cobro_en_fichero`): la misma versión del fichero no cambia de fecha entre dos descargas.
  Bloquea las remesas vivas del recibo antes de mirarlas, así la marca espera al cambio.
- **`fijar_fecha_cobro_recibos(centro, recibos, fecha)`** (`SECURITY INVOKER`, `EXECUTE` solo para
  `authenticated`): la misma fecha, o NULL, a una lista de 1 a 1000 recibos, todos o ninguno. Puerta
  propia `es_admin` del centro pedido (con NULL, 42501). Un recibo de otro centro, 42501; uno que no
  es por banco, `recibo_no_sepa`; lista vacía, con huecos o repetidos, 22023. La RLS de `recibos` y su
  auditoría siguen actuando, con quien la pone como actor.
- Test: `recibo-fecha-cobro.rls.test.ts`.

### Cada concepto se gestiona desde el propio concepto

Migración `20261121120000_feat_asignaciones_desde_el_concepto`. Asignar un concepto manual (la
cuota mensual del comedor, un cargo familiar) era niño a niño, en Asignación permanente. Decisión
del responsable: se entra en el concepto, en el catálogo de Cuotas, y ahí se marcan los niños (o las
familias, si el concepto es de familia) que lo tienen. Asignación permanente se queda como está; las
dos escriben las mismas filas.

- **`fijar_asignaciones_concepto(concepto, cambios)`** (`SECURITY INVOKER`, `EXECUTE` solo para
  `authenticated`): cada cambio es `{id, asignada}`, con `id` el niño o la familia según el ámbito
  del concepto. Marcar crea la asignación manual si no la tiene (`ON CONFLICT` sobre el índice de
  asignaciones vivas); desmarcar es el borrado lógico de `desasignarConcepto`. Lo que ya estaba así
  sale `sin_cambio`. Todo en una transacción. Es de invocador: la RLS de `asignacion_concepto` (solo
  Dirección) y su auditoría siguen actuando, con quien guarda como actor.
  - Puerta propia: `es_admin` del centro del concepto, si no 42501. Un niño o una familia de otro
    centro, o un niño en un concepto de familia, tumban el guardado entero (42501).
  - Solo los conceptos que ofrece Asignación permanente, activos y manuales: si no, P0001 con HINT
    `concepto_no_asignable`. Una lista vacía o con repetidos: 22023.
- **En la app:** en el catálogo de conceptos, «Niños» o «Familias» en cada concepto activo y manual,
  para Dirección (también la directora, como en Asignación permanente). El precio por edad sigue en
  «Editar» del concepto (tarifa por año de nacimiento, B1-2).
- Test: `asignaciones-desde-concepto.rls.test.ts`.

### Los conceptos diarios son automáticos

Migración `20261122120000_feat_conceptos_diarios_automaticos`. Decisión del responsable: «el niño
va a comedor y no paga cuota mensual, se le cobra el día suelto». El motor solo cobra los días del
parte con el diario asignado; un diario manual no lo tenía nadie y los días apuntados no se
cobraban.

- **CHECK `conceptos_cobro_diario_automatico`** (`tipo_concepto <> 'diario' OR aplicacion =
'automatico'`): para todos, también con service role. Un CHECK no se apaga con `replica`, pero
  `postgres` puede quitarlo ([su llave](#la-llave-de-postgres)). Al crear o editar, `buildConceptoRow` ya
  guarda el diario como automático, y el formulario no ofrece elegir.
- **La migración** pasa a automáticos los diarios que había y se los siembra a los niños con la
  misma consulta que `proponer_asignaciones` (solo los diarios; quien ya tuvo fila de ese concepto,
  viva o borrada, no se toca). Después, los niños nuevos y los diarios nuevos se reparten al
  generar: «Generar recibos», igual que «Recalcular el mes», da antes los automáticos a quien le
  falten (`proponer_asignaciones`).
- **Consecuencias:** un diario no tiene botón de elegir niños en el catálogo
  (`fijar_asignaciones_concepto` solo acepta manuales) ni sale en Asignación permanente. Quien
  tiene la cuota mensual del mismo servicio tiene también el diario y el motor no le cobra los días
  (PR-4), así que el aviso de «mensual y diario a la vez» se ha quitado.
- Test: `diario-automatico.rls.test.ts`.

### Peticiones de olvido desde la app (F11-B, punto 5)

Migración `20261126120000_feat_olvido_peticiones`; spec `docs/specs/olvido-peticiones.md`. Hasta
ahora solo la titular pedía el olvido, y pedirlo ya borraba (de forma lógica) y daba 30 días sin
forma de deshacerlo.

- **La familia pide; nada se borra.** `pedir_olvido_nino` (un tutor legal, también con el vínculo
  retirado por la baja: `privado.es_tutor_legal_olvido`) y `pedir_olvido_usuario` (la propia
  persona de una familia del centro). La titular puede pedir en nombre de otro
  (`pedida_por_centro`). Una petición abierta por persona y centro (`23505`, HINT `ya_pedida`).
- **Lo que falta se calcula en el momento** (`privado.olvido_bloqueos`): bloquea la matrícula viva
  del niño, y del tutor sus hijos matriculados y los recibos sin cerrar de su familia. Avisan, sin
  bloquear, los recibos de la familia del niño (la deuda es de la familia: art. 17.3.e), los cobros
  por banco de las últimas 8 semanas, el dinero a favor de la familia y el mandato activo.
- **La titular** (`privado.es_responsable`; la directora no) confirma sin bloqueos
  (`confirmar_peticion_olvido`, que hace lo que antes hacía pedir y guarda `estado_previo`),
  rechaza con motivo (`rechazar_peticion_olvido`, que la familia lee) o anota
  (`nota_peticion_olvido`). En los 7 días de gracia deshace su confirmación
  (`deshacer_confirmacion_olvido`): los datos vuelven a como estaban.
- **Retirar** una pendiente: quien la pidió, cualquiera de los tutores legales del niño o la propia
  persona (`retirar_peticion_olvido`).
- **Lecturas** por función: `peticiones_olvido_centro` (titular), `mis_peticiones_olvido` y
  `opciones_olvido` (familia). Con sesión nadie escribe la tabla (no hay policy de escritura), y
  `solicitar_olvido_*` (registrar y confirmar de una vez) solo la ejecuta `service_role`.
- **La purga** solo coge confirmadas (`olvido_pendientes`, `olvido_es_ultimo_centro`), y al
  purgar un trigger vacía el motivo y la nota de las peticiones de esa persona en el centro.
- **Avisos**: correo a la familia en cada cambio (`olvido_destinatarios`, solo `service_role`;
  sin nombres) y push genérica a la titular por cada petición nueva.
- **Tras la purga** (`20261127120000`): la purga pasa los vínculos del niño a `purga_rgpd`, y el
  otro tutor dejaba de ver la petición. Al confirmar, un trigger guarda los tutores legales de ese
  momento (`tutores_legales`) y `mis_peticiones_olvido` se la sigue enseñando a ellos una vez
  purgada; a un ex tutor, no. El correo de «borrada» se redacta antes de purgar y sale después,
  solo si la purga terminó. El export (`export_datos_sujeto`) lleva el estado de las peticiones,
  también las del niño.
- Tests: `olvido-peticiones.rls.test.ts` y los unit de `src/features/olvido`.

### Signup público cerrado (D5)

- `[auth] enable_signup = false` en `config.toml`, y en el panel de producción «Allow new users to
  sign up» está desactivado (#310 y #311). Un `POST /auth/v1/signup` da `signup_disabled`.
- Todas las cuentas las crea el servidor con la API de admin, que no mira esa opción.
- `[auth.email] enable_signup` sigue en `true`: en la CLI esa clave enciende el proveedor de email.
- Tests: `signup-cerrado.rls.test.ts`.

### Tests del frente

| Qué prueba                                     | Fichero                                         |
| ---------------------------------------------- | ----------------------------------------------- |
| `audit_log` sin escritura por permisos         | `audit-log.rls.test.ts`                         |
| RPCs de consentimiento de imagen               | `consent-imagen-rpc-seguridad.rls.test.ts`      |
| Consentimiento de imagen solo del tutor legal  | `consent-imagen-tutor-legal.rls.test.ts`        |
| 10 RPCs críticas cerradas a anon               | `rpc-criticas-anon.rls.test.ts`                 |
| 35 RPCs del grupo B cerradas a anon            | `rpc-grupo-b-anon.rls.test.ts`                  |
| Policies y helpers cerrados a anon             | `rls-helpers-anon.rls.test.ts`                  |
| 46 funciones auxiliares cerradas a anon        | `funciones-auxiliares-anon.rls.test.ts`         |
| Nada para anon en ninguna tabla                | `privilegios-tabla-anon.rls.test.ts`            |
| Rutas de `cambios_pendientes`                  | `cambios-pendientes-ruta.rls.test.ts`           |
| Rutas de `media`                               | `media-ruta.rls.test.ts`                        |
| Rutas de DNI y mandato contra su familia       | `rutas-guardadas-export.rls.test.ts`            |
| Anuncios e invitaciones sin cruzar de centro   | `multicentro-anuncios-invitaciones.rls.test.ts` |
| Actor humano en la auditoría                   | `actor-humano-rpcs.rls.test.ts`                 |
| Signup cerrado                                 | `signup-cerrado.rls.test.ts`                    |
| Invitación sin toma de cuenta                  | `invitacion-toma-de-cuenta.rls.test.ts`         |
| Entre centros, nadie entra sin aceptar         | `vinculacion-entre-centros.rls.test.ts`         |
| Funciones auxiliares solo de su centro         | `funciones-auxiliares-centro.rls.test.ts`       |
| Rutas de Storage sin cruzar de centro          | `storage-ruta-coherente.rls.test.ts`            |
| Funciones auxiliares fuera de la API           | `funciones-esquema-privado.rls.test.ts`         |
| Lo exclusivo de la admin (`es_responsable`)    | `roles-es-responsable.rls.test.ts`              |
| Cada columna del export art. 15 decidida       | `export-columnas.rls.test.ts`                   |
| Lo que lee la app del export, una a una        | `columnas-recolectar.test.ts`                   |
| La directora: día a día, exclusivo, escalada   | `roles-directora.rls.test.ts`                   |
| La identidad de una autorización no cambia     | `autorizaciones-identidad.rls.test.ts`          |
| La app lee a la directora con su sesión        | `roles-directora-app.rls.test.ts`               |
| Traspaso de la admin y baja de Dirección       | `direccion-traspaso.rls.test.ts`                |
| Baja temporal y salida del personal            | `baja-personal.rls.test.ts`                     |
| La tabla de motivos de invitaciones y altas    | `invitaciones-motivos.rls.test.ts`              |
| Las lecturas filtran por su centro             | `check-lecturas-por-centro.test.ts` (guards)    |
| Métricas del panel: solo lo activo             | `platform-metricas.rls.test.ts`                 |
| Crear centro e invitar a su admin              | `platform-crear-centro.rls.test.ts`             |
| Parte de servicios: cualquier profe del centro | `pase-servicios-unico.rls.test.ts`              |
| Cargo puntual a varios niños                   | `cargo-puntual.rls.test.ts`                     |
| Devolución llevada al siguiente recibo         | `devolucion-siguiente-recibo.rls.test.ts`       |
| El sobrante del cheque mayor que el recibo     | `cheque-sobrante.rls.test.ts`                   |
| Un recibo, una remesa; añadir en borrador      | `remesa-recibo-unico.rls.test.ts`               |
| Asignaciones desde el propio concepto          | `asignaciones-desde-concepto.rls.test.ts`       |
| Los conceptos diarios son automáticos          | `diario-automatico.rls.test.ts`                 |
| La fecha de cobro del recibo, en bloque        | `recibo-fecha-cobro.rls.test.ts`                |
| La ficha médica, cifrada entera                | `ficha-medica-cifrada.rls.test.ts`              |
| La ficha médica, sin escritura directa         | `info-medica.rls.test.ts`                       |
| Peticiones de olvido desde la app              | `olvido-peticiones.rls.test.ts`                 |
| Quién ha leído la ficha médica                 | `ficha-medica-lecturas.rls.test.ts`             |

## `matriculas.motivo_baja` — permiso por COLUMNA (F-8 familia)

Migración `20261009120000_fix_matriculas_motivo_baja_por_columna`. `motivo_baja` puede llevar notas internas del centro y es dato **solo de Dirección**. Una policy RLS filtra filas, no columnas, así que se cierra por privilegio de columna:

- `authenticated`/`anon`/`PUBLIC` **no** tienen `SELECT` de tabla sobre `matriculas`. `authenticated` tiene `SELECT` de **todas las columnas menos `motivo_baja`**. Las policies de filas (`matriculas_admin_all`, `matriculas_profe_select`, `matriculas_tutor_select`) no cambian.
- Con sesión, pedir `motivo_baja` —o `select=*` / el embed `matriculas(*)`— da **42501**, también al admin y a la profe. `service_role` conserva su permiso de tabla.
- Dirección lee el motivo por la RPC **`get_motivos_baja_matriculas(p_nino_ids uuid[])`** (`SECURITY DEFINER`; admin del centro de TODOS los niños pedidos, si no 42501; un niño inexistente también se rechaza porque `es_admin(NULL)` sería TRUE).
- La familia ve su recorrido reducido por **`get_recorrido_nino_familia(p_nino_id)`** (`SECURITY DEFINER`, gate `es_tutor_legal_de`): curso, aula, estado `activa`/`baja` y fechas; nunca el motivo ni los tramos `pendiente`/`lista`. El autorizado recibe 42501.
- Las dos RPC: `REVOKE` de `PUBLIC`/`anon`, `GRANT EXECUTE` a `authenticated`.

> ⚠️ **Cada columna nueva de `matriculas` necesita su `GRANT SELECT (columna) ON public.matriculas TO authenticated` explícito** en la misma migración que la crea. Sin él, nadie con sesión la podrá leer (ni Dirección). Tests: `src/test/rls/matriculas-motivo-baja-columna.rls.test.ts`.

## Idioma de la cuenta en los correos de Auth

Migración `20261010120000_feat_idioma_preferido_en_metadatos_auth`. Las plantillas de correo de Supabase Auth (`supabase/templates/invite.html` y `recovery.html`, y sus asuntos en `config.toml`) solo leen los metadatos del usuario (`.Data` = `auth.users.raw_user_meta_data`). La fuente de verdad del idioma es `public.usuarios.idioma_preferido`:

- Trigger **`usuarios_sincronizar_idioma_auth`** (`AFTER UPDATE OF idioma_preferido`, función `sincronizar_idioma_auth()` `SECURITY DEFINER`, sin `EXECUTE` para nadie): copia el idioma a `raw_user_meta_data.idioma_preferido` (merge, solo esa clave). Cubre el cambio por el propio usuario (`usuarios_self_update`) y el de la app.
- Al insertar no hace falta: `handle_new_user` crea `usuarios` desde los metadatos.
- La invitación pasa `idioma_preferido` en los metadatos (lo elige la Dirección; castellano por defecto). Al reinvitar una cuenta provisional GoTrue reenvía con los metadatos ANTIGUOS, así que `prepararIdiomaInvitacion` los actualiza antes de reenviar.
- Las plantillas usan `{{ $idioma := or .Data.idioma_preferido "es" }}`: sin idioma → castellano, y `eq` nunca compara contra nulo.
- Tests: `src/test/rls/correos-auth-idioma.rls.test.ts` (el trigger; las plantillas, contra el GoTrue real, solo en la BD local efímera, que tiene buzón de pruebas).

## Export art. 15 — `export_datos_sujeto`

Migración `20261014120000_feat_export_datos_sujeto`. El export (`/export/me` y `/export/[tipo]/[id]`) lee con la sesión de quien lo pide, y la RLS de muchas tablas no deja a la familia leer sus propios datos: `lista_espera`, `rollover_finaliza`, `invitaciones`, `export_log`, `olvido_solicitudes`, `metodo_pago_familia`, `asignacion_concepto` y las cuatro `beca_comedor_*` son de Dirección, y `parte_servicio_diario`, de Dirección y de las profes del centro (PR-12); `consentimientos` solo los ve quien los dio; `preferencias_usuario`, `push_subscriptions` y `lectura_*` solo el propio usuario. El derecho de acceso no es «lo que tu sesión alcanza».

- **`export_datos_sujeto(p_sujeto_tipo text, p_sujeto_id uuid) → jsonb`** (`SECURITY DEFINER`, `STABLE`, `search_path = public`; `REVOKE` de `PUBLIC`/`anon`, `EXECUTE` a `authenticated`). Devuelve lo que el export añade sobre lo que ya lee por sesión. Solo lectura: no escribe ni toca `audit_log`.
- **Control de acceso** (en la función, no en la app):
  - `usuario`: el propio usuario, o el admin de un centro donde el usuario tiene un rol vivo (patrón de `consentimientos_admin_select`). El admin solo recibe las filas de **su** centro; lo del usuario sin centro (preferencias, dispositivos) sale entero.
  - `nino`: un tutor legal (`es_tutor_legal_de`, principal o secundario) o el admin del centro del niño. La profe, el autorizado, otra familia y el admin de otro centro reciben **42501**. Un niño inexistente también (`es_admin(NULL)` sería TRUE para cualquier admin).
- **Qué devuelve:** del niño, su prospecto entero de `lista_espera`, matrículas (sin `motivo_baja`; la familia solo `activa`/`baja`, como `get_recorrido_nino_familia`), consentimientos por sujeto (también el que dio el otro tutor, sin su IP ni su navegador), acuses del alta, cambios solicitados, «no continúa», citas, eventos y confirmaciones, recordatorios dirigidos a su familia, conceptos asignados, sus líneas de recibo, parte de servicios y beca de comedor. Del usuario, su perfil en `familia_tutores` (solo su fila), sus mandatos (del IBAN solo `iban_ultimos4`), los cobros de su familia, sus prospectos enteros (`tutor_usuario_id`; hasta el 2026-11-02, solo el teléfono y el email), las invitaciones a su email (sin `token`), sus exports y solicitudes de olvido, preferencias, dispositivos (sin `endpoint`, `p256dh` ni `auth`) y lecturas.
- **Fuera, decidido por el responsable:** `auth_attempts`, `audit_log` y el contenido de trabajo del personal (lo que creó o registró: sí su ficha, sus roles y sus mensajes).
- **`motivo_baja`** solo en el export de Dirección (`/export/[tipo]/[id]`), por `get_motivos_baja_matriculas`, que da 42501 a quien no es admin. `/export/me` no lo pide nunca.
- **En la app** (`recolectar.ts`): un 42501 de la función es una ausencia legítima (la profe que exporta a un niño de su aula recibe lo de antes y una nota); cualquier otro error rompe el export, que no puede salir incompleto sin decirlo. El DNI y el mandato firmado salen como enlace firmado. La ruta sigue sin leer datos con `service`.
- Tests: `src/test/rls/export-datos-sujeto.rls.test.ts` (control de acceso, los dos tutores reciben lo mismo, consentimiento por sujeto, telemetría para Dirección, alcance por centro, `motivo_baja`, IBAN) y `src/test/i18n/export-doc-keys.test.ts` (cada etiqueta del render, en es/en/va).

## Familia sin titular — `promover_a_titular`

Migración `20261015120000_fix_purga_rgpd_cierre`. La purga de un usuario da de baja su fila de `familia_tutores` y no asciende al otro tutor: lo decide la directora. Sin titular, el alta de un hermano no se puede cerrar (el paso «tutor 1» escribe el rol `titular`).

- **`promover_a_titular(p_familia_tutor_id uuid)`** (`SECURITY DEFINER`, `search_path = public`; `REVOKE` de `PUBLIC`/`anon`, `EXECUTE` a `authenticated`). Con la sesión de la directora, que queda como actor en `audit_log`. Solo el admin del centro de la familia (fila o centro inexistente: 42501); solo si la familia no tiene titular activo y la fila es un `segundo_tutor` activo (si no, 23514). Pasa la fila a `titular` y sus vínculos con los niños de la familia a `tutor_legal_principal` (mapeo único titular ⇔ principal).
- **El trigger `familia_tutores_proteger_usuario_id`** sigue congelando `usuario_id`, `familia_id` y `rol_familia` fuera de `service_role`, con una única excepción: `segundo_tutor → titular`, sin tocar lo demás, y solo con el marcador local `app.promover_titular` que pone esta función. Un UPDATE directo del rol, ni de la directora, pasa.
- En la app: botón «Pasar a titular» en la ficha de la familia, solo cuando no hay titular, sobre el segundo tutor (`promoverATitular`).

## Qué conserva la familia de cursos pasados

Decisión del responsable, 2026-10-15. **Lo del niño se conserva; lo del aula se queda atrás.** Mientras el niño siga en el centro, el acceso de la familia a lo **personal** del niño depende solo del vínculo vivo (`vinculos_familiares.deleted_at IS NULL`), sin límite de fecha. Lo que es **de aula** depende de la matrícula `activa` en esa aula, y se pierde al cambiar de aula o de curso.

| Se conserva (vínculo vivo, todos los cursos)                                         | Se queda atrás (exige matrícula `activa` en el aula)                           |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Agenda diaria de cualquier fecha y ausencias                                         | Anuncios de aula (`usuario_es_audiencia_anuncio_row`)                          |
| Informes de evolución publicados de todos los cursos                                 | Eventos de aula (`evento_aplica_a_nino`)                                       |
| Mensajes con la profe                                                                | Blog del aula anterior (`familia_ve_aula`), salvo las fotos donde sale su hijo |
| Recorrido (`get_recorrido_nino_familia`, solo tutor legal)                           | Autorizaciones de ámbito aula, también la salida (`es_tutor_en_aula`)          |
| Fotos pasadas donde sale etiquetado (`publicacion_etiqueta_hijo_de`)                 |                                                                                |
| Autorizaciones y firmas del niño; recibos de la familia (por `familia_tutores` vivo) |                                                                                |

Esa línea es la correcta: no es un hueco por cerrar. Cualquier cambio en la visibilidad de la familia tiene que respetarla.

**Con la baja, la familia pierde el acceso.** No es un fallo: la familia que se va no entra el curso siguiente.

- `archivar_nino` (por `baja_nino` o `cerrar_curso`) da de baja los vínculos del niño con `deleted_reason='baja_nino'`. Todo lo de la columna izquierda deja de verse, fotos etiquetadas incluidas. Si queda un hermano activo, la familia sigue entrando por él.
- Si no quedan niños activos, `revocar_acceso_familia` retira además el rol `tutor_legal` y el proxy le cierra `/family`.
- `desarchivar_nino` revive los vínculos y, con ellos, todo lo anterior. La purga RGPD no se revive.
- Qué hacer con las fotos de una familia que se va (borrarlas o entregarlas fuera de la app) lo decide la directora fuera de NIDO.

Esto corrige el «aunque cause baja» del histórico de fotos de ADR-0046, que dejó de ser cierto con `archivar_nino` (F-3-C, ADR-0051). Las dos ADR llevan una nota de 2026-10-15 que dice qué prevalece.

## Después de validar, lo que es prueba no cambia sin Dirección (`20270201120000`)

Regla de Jose del 2026-11-20, opción A (spec `altas-serie.md`, «Después de validar, nada cambia sin
validación»): vale para lo que es prueba de algo, la documentación y las firmas. Medido abierto en
producción el 2026-11-20: con el alta validada, la tutora sobrescribía en su misma ruta el DNI, el libro
de familia, el PDF del mandato, la tarjeta sanitaria y el justificante de gastos, sin cambiar ninguna fila
ni dejar rastro.

- **Storage.** Las seis políticas de UPDATE (`dni_tutores_update`, `libro_familia_update`,
  `mandato_sepa_update`, `mandato_sepa_update_familia`, `sip_ninos_update`,
  `justificantes_gestion_update`) mantienen la rama de Dirección, y la del tutor añade
  `NOT privado.alta_validada_de_ruta(bucket_id, name)`: del niño de la ruta para el libro, la tarjeta y el
  justificante, y de la familia para el DNI y el mandato. El INSERT no cambia: subir a una ruta nueva es
  como se propone el cambio a la cola. En `mandato_sepa_update` la rama del tutor va dentro de un CASE
  que mira que el segundo segmento sea un uuid: en ese bucket conviven las rutas del niño y las de
  familia, y un OR no fija el orden de evaluación (sin el CASE, 22P02 al convertir `familia`; medido en
  el ensayo). _(Sustituido el 2026-11-22 para el mandato, `20270204120000`: el bucket `mandato-sepa` ya
  no tiene ninguna política de UPDATE ni de DELETE, para nadie, y su PDF no cambia tampoco para
  `service_role`. Ver «El mandato SEPA como prueba». Las otras cuatro siguen así.)_
- **El mandato.** `registrar_mandato_sepa` y `sustituir_mandato_sepa`: un tutor con la familia validada
  recibe 42501 `cola_validacion`. Propone con `proponer_mandato_sepa` (tutor de la familia validada; una
  propuesta a la vez, `mandato_pendiente`) y decide Dirección con `decidir_mandato_propuesto` (`es_admin`
  sin el superusuario).
- **La ficha que deja de valer (el 14).** `fichas_firmadas_sin_validez(centro)`, solo Dirección: las altas
  validadas cuya última firma ya no coincide con la ficha (`firma_ficha_vigente` NULL), con la refirma ya
  pedida marcada. La información médica y los datos pedagógicos siguen libres (decisión del 2026-11-20).
- **`usuarios`.** `authenticated` solo puede escribir `foto_url` e `idioma_preferido` (permiso por
  columna). La app escribe esa tabla siempre con service role (medido: cuatro escrituras). `deleted_at`,
  el nombre y las versiones de consentimiento, solo las funciones: antes la tutora se marcaba como
  borrada sin ningún olvido y declaraba versiones de privacidad que no existían.
- Tests: `src/test/rls/prueba-tras-validar.rls.test.ts` (los ficheros, subidos de verdad por la API de
  Storage en la base efímera del CI).
