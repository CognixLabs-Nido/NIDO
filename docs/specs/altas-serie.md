---
feature: altas-serie
wave: 1
status: approved
priority: high
last_updated: 2026-11-16
related_adrs: [ADR-0049, ADR-0050, ADR-0063, ADR-0064]
related_specs: [alta-tutor-driven, autorizaciones-firma, retencion-plazos]
---

# Spec — Serie de altas: la ficha de inscripción del centro dentro de NIDO

## Resumen ejecutivo

Que lo que pide el alta de NIDO coincida con lo que pide hoy la directora en papel (ficha de
solicitud de plaza, orden de domiciliación SEPA, presupuesto y tarifas, normas de régimen interno),
y que la familia firme dentro de la app los documentos del centro tal cual los tiene el centro.

Esta spec recoge las **decisiones del responsable** (2026-10-29 y 2026-10-31) sobre el diagnóstico
del 2026-10-29, el **orden de la serie** y lo que **sigue pendiente**. Cada PR de la serie la
actualiza: lo decidido se mueve de «Pendiente» a su sección y lo construido se marca en «Estado».

## Contexto

Diagnóstico solo lectura del 2026-10-29 (main `777013f`), comparando el alta con los documentos
reales de ANAIA (curso 2026/2027). Lo medido entonces, que motiva la serie:

- DNI del tutor 1, libro de familia y mandato SEPA **ya existían** (F11-G, ADR-0049) y eran
  obligatorios para finalizar el alta. Lo que falta de la ficha de papel es otra cosa: el SIP, los
  teléfonos, el número de DNI y la fecha de nacimiento de los tutores, estudios y empresa, hermanos,
  lugar de nacimiento, DNI del alumno, provincia, «¿cómo nos has conocido?» y la firma de la ficha.
- El botón «Omitir por ahora» del paso SEPA no omitía: llama a finalizar y el gate respondía
  «falta: Mandato SEPA». Una familia que paga en efectivo no podía cerrar el alta.
- En producción, `autorizaciones` y `firmas_autorizacion` tenían 0 filas: las normas de régimen
  interno se aceptaban por casilla sin documento detrás.
- El PDF del mandato SEPA no lleva el identificador del acreedor (CID), ni lo lleva el texto
  canónico que se hashea.
- En el adeudo, el concepto (`Ustrd`) es el UUID del recibo.
- Ningún tutor tiene teléfono guardado: el del prospecto se queda en `lista_espera`.
- `purgar_sujeto_db` anonimiza `familia_tutores` nombrando columna a columna: una columna nueva de
  tutor sobreviviría al olvido sin aviso.
- `firmas_autorizacion` → `autorizaciones` es `ON DELETE CASCADE`.

## Agujeros encontrados al preparar la serie (2026-10-31)

1. **No había spec de la serie en el repo.** Las decisiones del 2026-10-29 solo existían en una
   conversación y en la memoria de la sesión. Esta spec es la primera fuente escrita.
2. **«CORE/B2B» y la «pantalla de altas en proceso»** figuran en el orden de la serie pero **no
   están especificadas en ningún sitio**. CORE/B2B lo decidió el responsable el 2026-10-31 (abajo,
   en SEPA). La pantalla de altas en proceso la decidió el 2026-11-04 (abajo, «La pantalla de
   altas en proceso»).
3. **`MndtId` y `EndToEndId` miden 36 caracteres y pain.008.001.02 admite 35** (`Max35Text`).
   Medido en producción el 2026-10-31: los 3 mandatos (`identificador_mandato`) y los 4 recibos
   (`recibos.id`, UUID con guiones) miden 36. El identificador se genera como
   `NIDO-{8}-{8}-{timestamp en ms, 13 dígitos}` y `MAX_LARGO_IDENTIFICADOR` es 80 (el CHECK de la
   columna), no el límite del banco. Un banco que valide el fichero contra el esquema rechazaría
   la remesa entera. El test del generador pasaba porque su fixture usaba un identificador
   inventado de 16 caracteres (`NIDO-DEMO-TUT1-1`), no la forma real.
4. **Apuntado, sin investigar (decisión del responsable):** CEI Ejemplo tiene una remesa en estado
   `enviada` sin acreedor configurado (sin CID, BIC ni IBAN de acreedor). Son datos de prueba.

## Decisiones del responsable

### Documentos del centro (presupuesto y normas)

- **D1 · Documento subido y firmado tal cual.** El centro sube su PDF, la familia lo ve, se lo
  descarga y lo firma. Nada de copiar el texto a una plantilla dentro de la app.
- **D2 · El presupuesto se firma con trazo,** como las normas. Lo que se busca es que después no
  puedan decir que no lo sabían, y una casilla aguanta menos que una firma.
- **D3 · Son dos documentos distintos y los dos se firman:** el presupuesto y tarifas (el PDF del
  curso, con las tarifas, qué incluye cada servicio y las preguntas frecuentes) y las normas de
  funcionamiento y régimen interno, que es otro fichero. El mecanismo soporta **N documentos
  obligatorios**. Queda abierto qué pasa si el centro no ha subido uno (P-6).
- La firma queda atada a **la versión exacta** firmada (hash del fichero). Subir el presupuesto del
  curso siguiente crea una versión nueva; las firmas anteriores siguen apuntando al documento viejo,
  y una versión con firmas no se puede borrar.
- **Las normas se firman aparte de la ficha** («una cosa es que firme NIDO APP y otra las reglas de
  funcionamiento y régimen interno»).

**Decisiones del 2026-11-04 y del 2026-11-05 (la fase 3, entera):**

- **Se firma una vez por niño.** La familia García, con Lucía y Pablo, firma el presupuesto dos veces,
  una por cada hijo. Si Pablo entra un año después con la misma versión vigente, firma la suya igualmente.
- **La lista de documentos la define cada centro**, con su marca de obligatorio (D3: N documentos).
- **Las firmas van en una tabla nueva** que apunta a la versión con `ON DELETE RESTRICT`. No se
  reutiliza `firmas_autorizacion`: va en `CASCADE` y su hash es de un texto, no de un fichero.
- **J1 · Solo la admin** sube y gestiona los documentos del centro, no la directora. Es el criterio
  que ya rige las plantillas legales (`privado.es_responsable`).
- **J2 · Cada documento dice si es de curso o no.**
  - El **presupuesto es de curso**: cada versión lleva su curso, y la familia firma la de **su
    matrícula**. Lucía, que entra tarde al 2026/27, firma el presupuesto de 2026/27, no el de 2027/28
    que ya está subido.
  - Las **normas no son de curso**: vale la última.
  - En palabras de Jose: **«tienen que firmar uno cada año con los nuevos precios»**. Cada curso trae
    su presupuesto, y se firma otra vez.
- **J3 · Basta con uno de los tutores**, y se guarda quién firmó. La clave única es **(versión,
  niño)**, no por firmante. En la familia García basta con que firme Ana por Lucía; si firma Ana, Luis
  no tiene que firmar.
- **J4 · Una versión corregida a mitad de curso no obliga a volver a firmar.** La firma de septiembre
  sigue valiendo, y la versión nueva la firman solo las altas que entren después. Si las normas pasan
  a la v2 en octubre, Pablo, validado en julio con la v1, no firma otra vez.

> **No confundir «curso nuevo» con «versión corregida».** Se parecen y no son lo mismo:
>
> |                                                                 | ¿Se vuelve a firmar?                   | Ejemplo                                                                                                     |
> | --------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
> | **Curso nuevo** de un documento de curso (J2)                   | **Sí**: cada niño firma el de su curso | El presupuesto de 2027/28: Pablo, que sigue, firma el de 2027/28 aunque ya firmara el de 2026/27            |
> | **Versión corregida** del mismo documento y el mismo curso (J4) | **No**: vale la firma que ya hay       | Una errata corregida en el presupuesto de 2026/27 en noviembre: quien firmó en septiembre no firma otra vez |
>
> Lo que decide es si cambia **el curso**, no si cambia **el fichero**.

### Gastos de gestión

- Un paso del alta donde el tutor **adjunta el justificante de la transferencia o indica que pagará
  en efectivo**. El importe no es fijo: cambia de un curso a otro.
- **D5 · Sin bloqueo automático ni «exento».** La directora ve lo que declaró la familia y el
  justificante si lo hay, y ella decide al validar. Es su criterio, no una regla de la app.
- **D6 · No se crea ningún recibo** por los gastos de gestión. Solo queda la marca de que se cobró.

### SIP

- El **número** se pide en el alta; la **imagen** se adjunta después.
- **D7 · El número es un identificador como el DNI:** en claro, con los datos del niño, **no** en la
  ficha médica cifrada (la ficha se bloquea al terminar el curso de la baja, la Conselleria lo
  quiere en el expediente, y cada consulta ensuciaría el registro de lecturas).
- **D8 · La imagen va en su propio bucket,** como `dni-tutores`. Mismo criterio para el justificante
  de gastos de gestión. Un test comprueba que la purga alcanza los buckets nuevos.

### SEPA

- **D9 · El nombre del niño va en el concepto de cada adeudo,** no en el mandato (el mandato es de la
  familia y cubre a los hermanos).
- **D10 · El SEPA no es obligatorio para cerrar el alta.** «Omitir por ahora» omite de verdad, y esa
  familia queda en método **efectivo** (`familias.metodo_pago` ya vale `efectivo` por defecto).
- **El CID entra en el mandato con una versión 2 del texto canónico,** para que los mandatos ya
  firmados sigan verificando con su hash.
- **Longitud de los identificadores (2026-10-31):** los identificadores nuevos miden 35 caracteres o
  menos; el generador rechaza los largos con un mensaje claro; los 3 mandatos de prueba de CEI
  Ejemplo se quedan como están; los fixtures usan la forma real, no una inventada corta.

Decisiones del 2026-10-31 sobre las cinco preguntas de la fase 1:

- ~~**FRST en el primer cobro de cada mandato, RCUR en los siguientes.**~~ **REVERTIDA el
  2026-11-01: el FRST no se construye y se emite RCUR siempre, como ya hace la app.** Por qué cayó: «A Collection with the optional transaction type ‘first’ is processed as a recurrent Collection» (SDD Core Rulebook 2025, EPC016-06 v1.0, AT-M006). Si FRST se procesa como RCUR, marcarlo no cambia nada en el banco, y lo que acepta
  cualquier banco, la misma razón multicentro de abajo, es RCUR siempre. Lo que se decidió, tal
  cual: La razón es **multicentro**,
  no lo que conteste un banco: cada centro trabaja con su banco, no se puede preguntar a todos ni
  dar por hecho que todos acepten RCUR en el primer cobro (lo que permiten las reglas desde 2016).
  Se emite lo que acepta cualquiera. Era la última pieza de la fase 1. El riesgo que trae, que el mismo
  mandato salga dos veces como FRST (en dos remesas, o en una remesa que se vuelve a abrir), se
  traza junto con reabrir remesas (abajo, pendiente).
- **CORE para todos; B2B no se construye.** Hay centros donde la cuota la paga la empresa de un
  padre desde su cuenta de empresa, y CORE admite a una empresa como deudor. Lo único que añade B2B
  es que el deudor no puede pedir la devolución, a cambio de que cada empresa registre el mandato en
  su banco antes del primer cobro; si no lo hace, el cobro se rechaza. Para una guardería eso es más
  rechazos, no menos riesgo.
- ~~**El CID no toca el alta.**~~ **REVOCADA el 2026-11-04** (decidida el 2026-10-31). Ahora: **sin
  CID del centro no se firma ningún mandato.** El paso de domiciliación no aparece y el alta se
  completa en efectivo, como cuando la familia omite. Por qué cayó: se creía que el mandato
  firmado sin CID se completaría después, y no es así. El CID forma parte del mandato que firma la
  familia, así que un mandato sin él no vale para el banco y habría que volver a firmarlo. El
  aviso de la pantalla de datos bancarios se queda y dice además que sin el CID no se pueden
  domiciliar las familias. La base lo cierra en `registrar_mandato_sepa` y
  `sustituir_mandato_sepa` (HINT `centro_sin_cid`, `20261229120000`). Lo que se decidió, tal cual:
  **El CID no toca el alta.** Que el centro no tenga el identificador de acreedor no cambia nada en
  el alta de la familia: el mandato se firma igual. Lo que se añade es un **aviso en la pantalla
  donde el centro configura sus datos bancarios**: sin ellos no se pueden pasar recibos al banco. Se
  dice qué falta y para qué sirve, nada más. (Corrige la propuesta del 2026-10-31, que lo trataba
  como un caso del paso SEPA.)
- **El mandato pide el NIF y la dirección del titular**, como el papel. Hoy solo lleva nombre e
  IBAN. Se teclean en el paso SEPA, porque el titular puede no ser un tutor. Si al trazarlo aparece
  un caso donde no se puedan pedir, se para y se pregunta antes de construirlo.
  - **El caso apareció y se decidió (2026-11-04):** la app acepta IBAN de 15 países, así que un
    titular con cuenta extranjera puede no tener NIF español (un abuelo francés). El campo es
    **«NIF o documento de identidad»** (no «NIF», en los tres idiomas): admite cualquier documento
    del titular, y solo se comprueba el dígito de control cuando tiene forma española (DNI, NIE o
    CIF). Un titular con documento extranjero puede domiciliar. La columna es
    `mandatos_sepa.titular_documento`, sin formato en la base (1 a 40 caracteres); la
    comprobación de la forma española es de la app (#488).

Decisiones del 2026-11-04 sobre el mandato v2, al trazarlo:

- **El hash v2 también en el mandato presencial de Dirección**, sobre lo que teclea la directora y
  sin PDF (el respaldo es el papel). Hasta aquí `gestionar-domiciliacion-familia.ts` registraba el
  mandato con `texto_hash` NULL: un mandato sin hash no tiene prueba de integridad, y que la
  presencial fuera la única sin ella no tiene defensa.
- **El documento y la dirección del titular se tratan como `titular`:** en claro en la tabla,
  fuera de `audit_log`, dentro del export, y se destruyen con el mandato.
- **Nada recalcula hoy el hash de un mandato.** Se calcula al firmar y se guarda. Que los
  mandatos ya firmados «sigan en v1» significa que su hash se puede recalcular con el texto v1;
  la columna de la versión es lo que lo permite. No hay ningún verificador que buscar.
- **El mandato v2 guarda la foto del acreedor con la que se firmó** (`acreedor_cid`,
  `acreedor_nombre`): sin ella, el hash v2 no se podría recalcular si el centro cambia de nombre o
  de CID. La base comprueba al firmar que son los del centro. Es un añadido de la base del mandato v2 (#487) al trazarlo,
  no una decisión del responsable: el v1 tiene el mismo hueco con el nombre del centro, y se queda.
- **CEI Ejemplo es un centro de pruebas** y no tiene CID. Se le pone uno ficticio con formato
  válido, `ES81ZZZB00000000` (dígitos de control mod 97-10 correctos; el NIF B00000000, un CIF
  todo ceros con su dígito de control, es la marca de que es de prueba), por una operación de
  datos (`supabase/operaciones/20261229100000_cid_prueba_cei_ejemplo.sql`), no por una migración.
  **Ese CID no vale para cobrar nada.** Lo pidió Jose: «el CID es obligatorio, pero lo que tenemos
  ahora es un centro falso y no tiene CID, invéntate algo para que funcione».
- **Los dos mandatos vivos de CEI Ejemplo** miden 36 caracteres (el `MndtId` admite 35) y no
  tienen CID: no sirven para el banco. Se quedan como están (v1); esas familias tendrían que
  volver a firmar.

> **La app del mandato v2, construida el 2026-11-04** (#488; sin migración). Los tres caminos firman el v2: el alta
> (`/alta/[ninoId]/mandato-sepa`), la familia desde Recibos (`/family/domiciliacion`) y el presencial
> de Dirección (`gestionarDomiciliacionFamilia`), con el texto canónico v2 (`textoCanonicoMandatoV2`)
> y los datos que la base guarda (`mandato-v2-servidor.ts`). El v1 (`textoCanonicoMandato`) no
> cambia. Decidido al construirlo, sin decisión del responsable que lo cubra (se puede cambiar):
>
> - **Sin CID del centro, los otros dos caminos tampoco se ofrecen.** La decisión decía el alta (el
>   paso no aparece); en `/family/recibos` y en la ficha de la familia, en lugar del botón sale una
>   línea que lo explica. Si llega igual, la ruta y la acción lo rechazan antes de subir nada, y la
>   base después.
> - **La dirección del titular parte de la del tutor 1** en el alta, que es quien suele firmar; el
>   documento se teclea siempre, porque la app no guarda el número del DNI en ningún otro sitio.
> - **Un acreedor que cambia mientras se firma** (`cid_distinto`, `acreedor_distinto`) se dice: «los
>   datos bancarios del centro han cambiado mientras firmabas».
> - **El número de pasos se calcula una vez, al empezar** (corregido el 2026-11-04 por el
>   responsable: el contador no salta). En un centro sin CID el alta tiene 7 pasos desde el
>   principio, también en la invitación, antes de entrar: la página lee con el cliente de servicio
>   si el centro tiene CID y le pasa al wizard solo ese sí o no. El wizard congela la lista de pasos
>   al montarse. Es el único contador de pasos de la app (`AltaTutorWizard.tsx`).

> **Sin v1 nuevos, el 2026-11-04** (#489; decisión del responsable, después del despliegue de #488): la base deja
> de aceptar mandatos v1 nuevos (`20261230120000`). Si la app ya no los crea, nadie tiene por qué
> crearlos por otra vía. Los 3 que había se quedan como están, firmados y con su hash recalculable
> con el texto v1: se revocan al sustituirlos por un v2 y se pueden volver a firmar en su sitio como
> v2; como v1, no. Registrar y sustituir sin los datos del v2 dan `v1_cerrado`, y por la tabla,
> también como `postgres` mientras el trigger esté encendido ([la llave de `postgres`](../architecture/rls-policies.md#la-llave-de-postgres)), el trigger `mandatos_sepa_v1_cerrado` da `v1_solo_existentes`. Detalle
> en `rls-policies.md`.

- **Concepto del adeudo: centro, niño y mes, sin tildes.** Ejemplo: `ANAIA · Lucia Garcia Lopez ·
Octubre 2026`. Sin tildes porque el juego de caracteres de SEPA no las garantiza; máximo 140
  caracteres. Va en el fichero del banco (#461).
  - **Corrección del 2026-10-31 (al construir el fichero del banco, #461):** esta spec decía «cada recibo es de un solo
    niño», y es falso. El recibo es **de la familia** (`recibos.nino_id` es NULL en los 4 de
    producción) y el niño sale de sus líneas; uno de los 4 lleva **dos hermanos**. #461 pone los
    dos nombres (`ANAIA · Ana Garcia y Pablo Garcia · Octubre 2026`, en orden alfabético) y, sin
    ninguna línea con niño, solo centro y mes. **Confirmado (2026-10-31):** los nombres de todos los
    niños del recibo, para que al ver el extracto se sepa de quién es el cobro.
  - **Caber en 140, decidido y no por recorte (2026-10-31).** Cuatro hermanos con nombre y
    apellidos, o un centro como «Centro de Educación Infantil Els Xiquets de Benimaclet» (54
    caracteres), no caben: el caso medido de cuatro hermanos con apellidos compuestos y ese centro
    mide 247. Orden de importancia: el **niño** dice de quién es el cobro; el **mes** no se toca
    nunca; el **centro** es lo primero que cede, porque el extracto ya enseña al acreedor por su
    nombre (`Cdtr/Nm`). Se prueba cada forma en este orden y se queda la primera que cabe:
    - nombre y apellidos de todos los niños;
    - si todos comparten apellidos, los nombres y los apellidos una vez
      (`Ana, Pablo y Lucia Garcia Lopez`), que es el caso normal de unos hermanos;
    - solo los nombres;
    - cada una de las tres, primero con el centro entero y, si no cabe, con el centro acortado
      **por palabras** a 30 caracteres (`Centro de Educacion Infantil`);
    - si ninguna cabe: el centro acortado, los nombres que quepan y «y N más».

    Nunca se corta a mitad de una palabra (salvo una sola palabra más larga que todo el hueco). Está
    en `concepto-adeudo.ts`, con un test por escalón y otro que comprueba en todos los casos que
    cabe en 140 y que ninguna palabra sale cortada.

  - **El punto medio `·` no está en el juego de caracteres de SEPA** (letras sin tildes, cifras,
    espacio y `/ - ? : ( ) . , ' +`). El concepto se compone con `·`, como lo decidió el
    responsable, y al escribir el fichero pasa a guion: el extracto dice
    `ANAIA - Lucia Garcia Lopez - Octubre 2026`. Cualquier otro carácter de fuera del juego, a
    espacio. **Confirmado (2026-10-31).** **Regla escrita para que nadie los iguale:** el concepto
    se compone con `·` (es el formato decidido, y el que use una pantalla si algún día lo enseña) y
    **solo el fichero** lo escribe con guion (`textoSepa` en `generar-pain008.ts`). Son dos sitios
    con dos reglas; lo dicen los comentarios de los dos ficheros y un test.

### Ficha y tutores

- **D11 · La ficha se firma.** Hoy el alta termina con «Finalizar» y no se firma nada.
- **D12 · DNI del tutor 2:** si hay segundo tutor, su DNI es obligatorio; si no lo hay (divorcio,
  fallecimiento…), no se pide. Las personas autorizadas a recoger ya tienen su DNI (recogida).
- **D13 · Nº de matrícula:** lo que hay sirve. No se construye nada.
- **D14 · Todo tutor que se dé de alta, con teléfono obligatorio.**
- **D15 · Fecha de nacimiento de los tutores: obligatoria.**
- **D16 · Estado civil: se queda como está.**
- **Estudios y empresa** de cada tutor: se quedan, **voluntarios** y marcados como tales en pantalla.

### Niño

- **Nº total de hermanos y lugar que ocupa:** se quedan.
- **DNI del alumno:** no obligatorio (los bebés no suelen tener).
- **Lugar de nacimiento y nacionalidad:** se quedan.
- **¿Cómo nos has conocido?:** se queda, voluntario.

### Servicios (media pensión)

- Media pensión es comedor más jornada extendida (matinera y tarde). En el alta, **una fila por
  servicio** que el centro tenga en Cuotas, con _No / Todos los meses / Días sueltos_ (_Días
  sueltos_ **sustituida el 2026-12-22**: solo _No / Todos los meses_, ver «8b», «Decisiones»). Es una
  **petición**: la directora la aplica al validar (`fijar_asignaciones_concepto`). La familia nunca
  escribe en la facturación.

### Purga

- El test que compara la purga con el **catálogo de columnas** entra en el **mismo PR** que añada
  los campos de tutor, no después.

> D4 del diagnóstico (las 3 aceptaciones de normas por casilla en CEI Ejemplo) se contestó el
> 2026-11-05: «Los acuses de normas por casilla no valen como firma» (Fase 4, «Decisiones
> (2026-11-05)»). Lo aplica el 4b-2 (`20270109120000`): el cierre ya no los acepta y las filas se
> quedan como histórico.

### Después de validar, nada cambia sin validación (2026-11-20)

Regla general de Jose, literal: **«una vez que la directora valide los documentos en el alta, una
familia no debe poder cambiar nada sin validación (ni sepa, ni dni, ni firmas realizadas, ni
nada)»**.

- Manda sobre el encargo del PDF del mandato SEPA: ese PDF es **un caso** de la regla, no el
  encargo.
- **La respuesta no es prohibir:** un cambio hecho después de validar queda **pendiente de que la
  directora lo apruebe**, por la cola de cambios, que es el mecanismo de la casa (ya la usan los
  datos del niño desde el 2026-11-08 y los del tutor desde la fase 6). Hoy los **ficheros y las
  firmas** no pasan por ella.
- **Primero se mide, con sesión de tutor y el alta validada:** qué puede cambiar, borrar o
  sustituir una familia sin pasar por la cola, y por qué vía (política de Storage, política de
  tabla o función). Con ese número se decide el troceo.
- **El troceo va por gravedad:** primero lo que es prueba de algo (el mandato, los DNI, las firmas)
  y después lo que solo es un dato.

**Las dos decisiones, juntas (2026-11-20, opción A de Jose).** La frase que las reconcilia: **la regla
del 2026-11-20 vale para lo que es PRUEBA DE ALGO, la documentación y las firmas.** Así no se
contradicen:

- 2026-11-07 (Fase 5, «Decisiones (2026-11-07 y 2026-11-08)»): los ocho campos que identifican al
  niño van a la cola; **las observaciones, los hermanos y «cómo nos conoció» siguen directos**.
- 2026-11-20: con el alta validada, nada que sea prueba cambia sin que Dirección lo apruebe.

Los 14 de la medición abierta del 2026-11-20 (`~/nido-logs/11/abierto/medida/RESUMEN.md`), con ese
criterio:

- **A la cola, porque son prueba:** 1 a 5, los cinco ficheros (DNI de los tutores, libro de familia,
  PDF del mandato, tarjeta sanitaria, justificante de gastos), y 8, el mandato SEPA, «con su PDF, su
  titular y su firma». _(El PDF del mandato, sustituido el 2026-11-22 por la decisión 1 del cierre del
  mandato, `docs/specs/mandato-sepa-cierre.md`: no lo sobrescribe ni lo borra nadie, ni antes ni
  después de validar, tampoco Dirección; una firma nueva es un fichero nuevo. Migración
  `20270204120000`.)_
- **Libres, porque no son prueba:**
  - 6, la foto del niño; 9, los datos pedagógicos; 11, observaciones y hermanos.
  - 12, firmar un documento del centro: «firmar no es cambiar nada validado, es un acto nuevo del
    tutor».
  - 10, la información médica, «Y ESTA ES LA MÁS IMPORTANTE DE LAS LIBRES: una alergia nueva tiene
    que entrar en el momento. Si la metes en la cola, el día que una madre añada «alérgico a los
    frutos secos» el dato se queda esperando a que la directora lo apruebe, y eso es peor que
    cualquier agujero que estemos cerrando. No la toques.»
  - 13, los consentimientos: «fuera de la regla por el art. 7.3 del RGPD, retirar tiene que ser tan
    fácil como dar. Ni retirar ni dar pasan por validación.»
- **14, la firma de la ficha que deja de valer:** «cuando un cambio libre haga que la firma de la
  ficha deje de valer, DIRECCIÓN TIENE QUE ENTERARSE. Hoy se invalida en silencio, y una ficha que ya
  no vale y nadie sabe es peor que una sin firmar. Que aparezca en su lista, como los que están sin
  SIP.»
- **7, la firma de una autorización de recogida con personas y fotos nuevas: SEGUNDA TANDA, sin
  tocar.** «Es lo más delicado de todo esto —quién puede sacar a un niño del centro— y tiene un coste
  operativo» que hay que preguntar a Jose antes de decidirlo.
- **7, DECIDIDO por Jose el 2026-11-20: opción B, y queda como está.** Una autorización de recogida
  nueva vale desde que la familia la firma, sin pasar por validación: «No construyas cola para eso».
  Con dos cosas más, literales de Jose: «debe llegar el aviso a la profesora y a la directora. Ambos
  deben ver el DNI para confirmar que todo es correcto y ver la foto de quien recoge». Es decir:
  - **aviso a la profe del aula del niño y a Dirección** cuando se firma una autorización de recogida
    nueva o se añade una persona, por el mecanismo de aviso que ya tenga la casa (medido antes; no
    uno nuevo). **Decidido el 2026-11-20 (opción B): al móvil**, con el push que ya usan los mensajes
    y los eventos, «No inventes otro»; el aviso de dentro de la app («Ha llegado una firma nueva», en
    el inicio de `/teacher` y `/admin`) se mantiene, «que no estorba», y el del móvil lleva a la
    autorización, donde están la lista y la foto. Con su test: firmar una recogida nueva y añadir una
    persona avisan a la profe del aula y a Dirección;
  - **la profe y Dirección ven la foto del DNI** de las personas autorizadas a recoger: ver «El
    autorizado: lo que ve y lo que no», las fotos del DNI de recogida (decisión del 2026-11-12,
    corregida y después retirada el 2026-11-20: **la lectura de cualquier profe del centro es a
    propósito**, con el motivo de Jose escrito allí).
  - **La subida** a `recogida-adjuntos` se mide con sesión (quién sube de verdad y para qué) y se
    cierra a quien la necesita: «Ver la foto de quien recoge es el trabajo de la profe; subir
    ficheros a la carpeta de cualquier niño no lo es.» Si una profe tiene un motivo real para
    subirlas, se dice y se queda.
    **Medido el 2026-11-20** (código y ensayo en producción con sesión, terminado en RAISE,
    `~/nido-logs/12/medida/ve/`): en la app solo sube la familia, al firmar la recogida
    (`/recogida/dni`, desde `/family/autorizaciones`); ninguna pantalla de profe ni de Dirección sube
    esas fotos, y en producción no hay ninguna todavía. Por la API de Storage subían la profe del
    aula, la de otra aula, una profe sin aula, Dirección y un autorizado sin permiso de firmar.
    **Ninguna profe tiene un motivo real**: no hay pantalla que lo use. Se cierra
    (`20270202120000`) a quien puede firmar la recogida de ese niño (`puede_firmar_autorizaciones`,
    el permiso de `firmas_insert`). Dirección también queda fuera: no tiene pantalla que lo haga, y
    ADR-0046 ya lo había decidido («La dirección NO sube DNIs»).
    **Confirmado por Jose el 2026-11-21:** «la autorización de recogida la sube siempre la familia
    desde la app, nunca llega en papel». Dirección no sube fotos del DNI de recogida y ADR-0046
    sigue vigente. No se reabre.
  - **La lista, con el mismo alcance que la foto (decidido el 2026-11-21, consecuencia de lo de
    Jose del 2026-11-20).** «Si cualquier profe puede estar en la puerta entregando niños, y por eso
    le dejamos ver la foto del DNI, entonces también tiene que ver LA LISTA y el DNI escrito. Una
    foto sin la lista no sirve para nada: la profe vería una cara y un documento sin saber si esa
    persona está autorizada a llevarse a ese niño, que es justo lo que tiene que comprobar.» Se abre
    a **cualquier profe del centro, nadie más**, la autorización de recogida y su lista (personas y
    DNI escrito), con el mismo motivo escrito en la spec, en `rls-policies.md` y en el `COMMENT` de
    cada política o función, y un test que la fija. Solo la recogida: la medicación no.
    **Diseño aprobado el 2026-11-21**, con su condición medida antes (en el parte de servicios, una
    profe sin aula y una de otra aula ya ven el nombre de todos los niños con matrícula activa):
    el nombre y los apellidos del niño llegan SOLO a través de su recogida, «sin abrir la ficha ni
    los vínculos. Que la función no sirva para listar niños por otro camino»; el listado de la
    profe lleva el nombre en cada fila, primero los de su aula y después el resto del centro; y no
    se abre quién firmó. «Todo con su COMMENT, el motivo de Jose, la comprobación en la migración y
    el test que se pone rojo si alguien lo estrecha.»
  - **El aviso no se amplía** (2026-11-21): a la profe del aula y a Dirección, «que es lo que pidió
    Jose. No lo amplíes a todo el claustro, que serían notificaciones de todos los niños del centro
    para todas; lo que necesita quien esté en la puerta es poder CONSULTAR».
    Va en un PR propio, detrás del #541.

**El PR de ahora es 1 a 5, el 8 y el 14:** «con el alta validada, el tutor no sobrescribe ningún
fichero, y subir uno nuevo crea una propuesta en la cola. El mandato igual.» Y los ficheros se miden
**de verdad, subiendo un fichero por la API de Storage**, antes de cerrarlo: «Leer una política no es
medir lo que deja hacer, y esto es el agujero principal de todo el encargo: que la ruta validada se
quede igual y el contenido cambie sin dejar rastro.»

**Decisiones del 2026-11-20 (tarde), Jose, sobre el PR de ahora:**

- **La prueba de Storage, en la base efímera del CI.** «Retiro lo de «súbelo»: te estaba pidiendo
  sobrescribir el DNI real de una familia en producción, que es justo lo que no se hace, y encima
  Storage no es transaccional, así que ni siquiera cabía en un ensayo que acaba en RAISE.» El test
  «entra con la sesión de la tutora, valida el alta, sube un fichero encima del validado y hoy se pone
  rojo. Nada de prueba en producción, ni por parte de Jose.»
- **La autobaja entra en este PR.** «Es la misma familia que todo lo demás —escribir lo que no te
  toca—»: una cuenta puede quedar marcada como borrada sin que haya existido ningún olvido, y puede
  declarar que aceptó una versión de privacidad que no existe, que luego sale en su propia
  exportación: «un documento que le damos al interesado afirmando algo que él nunca hizo».
  - Se mide antes **qué columnas de `usuarios` escribe la app de verdad**, de dónde, y se dejan solo
    esas; `deleted_at` y las de consentimiento, únicamente para las funciones. Control negativo:
    escribir `deleted_at` con la sesión del tutor tiene que fallar.
  - Lo que quedó sin medir (ya marcada, pide su olvido, Dirección lo confirma y lo deshace) se mide si
    se pueden montar los bloqueos; si no, se dice así en el PR y no se afirma.
- **El PR queda:** los cinco ficheros, el mandato, el aviso a Dirección cuando la firma de la ficha
  deja de valer, y la autobaja. **El 7 sigue fuera**, esperando a Jose.

## Pendiente de decisión del responsable

P-1 a P-5 se contestaron el 2026-10-31 y están arriba, en SEPA. Quedan:

- **Reabrir remesas:** el alcance está decidido (abajo, «Reabrir una remesa») y R-1 a R-4, las
  preguntas de su traza, están contestadas (abajo, «Respuestas del responsable (2026-10-31)»).
- **P-6** se contestó el 2026-11-05: ver «Fase 4: presupuesto y normas, para firmar».

## Reabrir una remesa

Petición del responsable, textual: «una remesa que tiene algún problema, aunque esté validada:
error en la creación del archivo o cualquier otro error, o porque no la pasó finalmente. Se debe
poder abrir, editar y volver a crear.»

### Decidido (2026-10-31)

- **Se puede reabrir cualquier remesa, esté en el estado que esté**, también la que consta como
  enviada al banco. Razón del responsable, textual: «genera o subida al banco, qué coño le importa a
  la app porque no lo va a saber». La app no sabe ni puede saber si el fichero llegó al banco: solo
  sabe lo que alguien marcó. Una puerta cerrada ahí fingiría un conocimiento que no hay.
- **Pero la app avisa, y el aviso da miedo cuando toca.** Si la remesa consta como enviada, antes
  de reabrirla: si el banco ya la tiene, volver a enviarla **cobrará dos veces** a esas familias,
  **con el número de familias y el importe delante**. No un «¿seguro?».
- Queda en `audit_log` quién la reabrió, cuándo, con cuántos recibos y qué importe.

### Lo que hay hoy (medido el 2026-10-31, código de `main` y producción en solo lectura)

- **Estados.** La remesa: `borrador` → `enviada` (`marcarRemesaEnviada`, con `fecha_envio_banco`; desde R-4, por `marcar_remesa_enviada`).
  Sus recibos: `pendiente_procesar` → `enviado_banco` al marcarla enviada. Después, un recibo puede
  pasar a `devuelto` y, resuelta la devolución, a `cobrado_manual` (efectivo o transferencia), o
  quedarse `devuelto` con un re-giro (otro recibo) o con la deuda llevada al siguiente.
- **El XML no se guarda** (decisión G1 de ADR-0050, sustituida el 2026-11-01 por la P-1): se genera cada vez que se descarga. No hay
  fichero que borrar ni que marcar caducado. Lo único que queda es `fichero_generado_at`, la primera
  vez que salió.
- **Los triggers de `20261120120000` cierran la remesa:** con sesión, una enviada no vuelve a
  borrador; la marca del fichero no se quita **para nadie**, tampoco con `service_role` (salvo `postgres`: [la llave de `postgres`](../architecture/rls-policies.md#la-llave-de-postgres)); de una
  remesa enviada o con fichero no entra ni sale ningún recibo. El congelado de los recibos sí deja
  `enviado_banco → pendiente_procesar` (solo prohíbe volver a `borrador`).
- **Permisos:** crear, descargar y marcar enviada es `es_admin` (la admin y las directoras).
  `dar_deuda_por_perdida` es `privado.es_titular`: la admin del centro, sin la directora ni el
  superusuario.
- **El `MsgId` cambiaba en cada descarga** (llevaba la hora: `NIDO-{remesa}-{AAAAMMDDhhmmss}`). Dos
  descargas de la misma remesa eran dos ficheros distintos para el banco, y su control de ficheros
  repetidos (que mira el `MsgId`) no paraba el segundo. Pasaba sin reabrir nada: quien descargaba
  dos veces y subía los dos cobraba dos veces. El `EndToEndId` de cada adeudo es estable (el id del
  recibo; desde #461, sin guiones), pero no todos los bancos rechazan por él. **Arreglado aparte,
  antes de reabrir (R-3):** el `MsgId` sale de la marca del fichero (punto 6).

### Propuesta

1. **Los recibos.** Al reabrir, los que están en `enviado_banco` vuelven a `pendiente_procesar`
   (sin `fecha_envio_banco`) y siguen en la remesa. Los `devuelto` y `cobrado_manual` no se tocan:
   su historia es real, y además **prueban que el banco recibió ese fichero**, así que el aviso los
   nombra. El fichero nuevo no los lleva (`get_mandatos_remesa` solo coge pendientes y enviados).
2. **La remesa** vuelve a `borrador`, sin `fecha_envio_banco` y sin la marca del fichero, para que
   se puedan quitar y añadir recibos. Para eso la migración deja quitar la marca **solo** a la
   función de reabrir, con un marcador local como el de `resolver_devolucion`
   (`app.reabrir_remesa`). Cualquier otro camino sigue sin poder.
3. **Quién:** la admin del centro (`privado.es_titular`), como dar una deuda por perdida. No choca
   con lo que hay: es una función nueva con su propia puerta, y la directora sigue creando,
   descargando y marcando enviadas. Lo que no puede es reabrir la que marcó ella: se lo pide a la
   admin.
4. **El aviso**, con lo que la app sabe de verdad:
   - **Enviada y con fichero generado:** «Esta remesa consta como enviada al banco el {fecha}. Si el
     banco ya la tiene, volver a enviarla cobrará dos veces a {n} familias: {importe} €». Si tiene
     devoluciones: «{k} recibos ya se devolvieron: el banco recibió este fichero».
   - ~~**Enviada sin fichero generado** (el fichero no salió nunca de NIDO): se dice así, y que
     reabrirla no puede cobrar dos veces lo que ningún banco tiene.~~ **Sustituido el 2026-11-03**
     (decisión del responsable): sin la marca, NIDO no sabe que el fichero no salió, solo que no
     consta su descarga, y pudo llegar al banco por otro camino. El aviso dice el síntoma («NIDO no
     tiene constancia de que su fichero se descargara») y el mismo riesgo de cobrar dos veces. Lo
     que decide el caso es la marca, no el fichero guardado: una remesa descargada antes de R-1
     tiene la marca y no el fichero.
   - **Borrador con fichero:** el fichero se descargó y pudo subirse; el mismo aviso, sin la fecha
     de envío.
   - La función recibe el número de recibos y el importe que vio la persona y falla si han cambiado
     entre medias, como `dar_deuda_por_perdida` con `p_centimos`.
5. **`audit_log`:** una fila directa `tabla = 'remesa_reabierta'`, `registro_id` = la remesa,
   `usuario_id` = quien la reabre, `valores_antes` = estado, fecha de envío y marca del fichero, y
   `valores_despues` = `{n_recibos, n_familias, total_centimos, n_devueltos}`. Sin nombres ni
   IBAN: nada que redactar en la purga. Entra en la lista de eventos directos
   (`audit-log-eventos-directos.test.ts`). Los cambios de la remesa y de los recibos los audita
   además su trigger.
6. **El `MsgId`, estable por versión del fichero:** el mismo en todas las descargas de una versión
   y uno nuevo al reabrir. Así un banco que ya tenga el fichero rechaza la segunda subida de la
   misma versión. Trazado:
   - **Antes de la R-3** la ruta del XML lo calculaba con la hora de la descarga
     (`NIDO-{remesa 8}-{AAAAMMDDhhmmss de now()}`), y `PmtInfId` es el mismo valor. Cada descarga,
     también la de una remesa ya enviada (G1: «regenerable»), daba un fichero que el banco no
     reconocía como repetido.
   - **La versión ya existe en la BD:** `fichero_generado_at`, que pone la primera descarga y no
     se quita. El `MsgId` sale de ella (`NIDO-{remesa 8}-{AAAAMMDDhhmmss de fichero_generado_at}`,
     28 caracteres) y no de `now()`: todas las descargas de esa versión dan el mismo `MsgId`.
     `CreDtTm` sigue siendo la hora de la descarga (no lo mira el control de repetidos).
   - **Al reabrir**, la función quita la marca (punto 2); la siguiente descarga pone una nueva y
     con ella sale un `MsgId` nuevo. Es la única forma de tener otro.
   - **La primera descarga** genera, marca y vuelve a generar (`20261120120000`): el `MsgId` se
     calcula con la marca ya puesta, y el primer fichero (el que comprueba que sale) no se sirve.
   - **Una remesa enviada antes de esta pieza** puede no tener marca (la de CEI Ejemplo): sin
     marca no hay versión, y la descarga la pone igual que con una en borrador. Su primera descarga
     fija el `MsgId` de las siguientes; un fichero que ya se bajó antes de la R-3 llevaba otro, que
     no se puede saber (G1: no se guardaba). La de CEI Ejemplo no tiene ese problema: su fichero no
     salió nunca.
   - **Tras poner la marca se vuelve a leer:** si otra descarga la puso a la vez, el UPDATE (con
     `fichero_generado_at IS NULL`) no toca nada y vale la de la otra. Si no se puede leer, la
     descarga da 500: un `MsgId` con la hora sería el doble cobro que esto evita.
   - **Hecho en un PR propio, antes de reabrir (R-3):** `message-id.ts` y la ruta del XML.
7. **Marcar enviada exige el fichero generado.** Hoy se puede marcar enviada una remesa cuyo fichero
   no salió nunca: así nació la de CEI Ejemplo (abajo).

### Cruce con el FRST: ya no hay cruce

**El FRST se canceló el 2026-11-01** (ver «Decisiones del 2026-10-31», la de FRST, revertida). Reabrir
no toca la secuencia: el fichero nuevo va en RCUR, como el primero.

Aquí se escribió que, al reabrir, los mandatos volverían a FRST y que el banco rechazaría el segundo
FRST del mismo mandato, como una red contra el doble cobro. **Esa red no existe:** según el
Rulebook, un FRST se procesa como un RCUR, así que nadie rechaza el segundo. Lo que protege del
doble cobro es:

- el `MsgId` estable por versión (punto 6), con el que el banco ve repetido un fichero que ya tiene;
- el aviso de reabrir, con el número de familias y el importe (punto 4).

### La remesa de CEI Ejemplo (agujero 4)

Medido en producción el 2026-10-31: remesa `146d28b6`, octubre de 2026, **creada y marcada enviada
11 segundos después, sin descargar nunca el fichero** (`fichero_generado_at` NULL), con un recibo de
12,00 € en `enviado_banco` de una familia con mandato activo. El centro no tiene CID, BIC ni IBAN de
acreedor. Con la propuesta **se recupera**: se reabre con el aviso de «el fichero no salió nunca de
NIDO», el recibo vuelve a pendiente y la remesa a borrador. El fichero seguirá sin salir hasta que
el centro ponga sus datos bancarios (el aviso del mandato v2), y lo dirá. El punto 7 impide que se repita.

### Preguntas al responsable

Contestadas el 2026-10-31: ver «Respuestas del responsable», abajo.

- **R-1 · ¿Se guarda el fichero que se envió?** Hoy no hay nada que guardar: es la prueba de lo que
  se envió y no existe. El fichero lleva los IBAN en claro, así que guardarlo entero es otra decisión
  de protección de datos (un bucket cifrado o privado, con su plazo). Propuesta: guardar de cada
  versión el `MsgId`, la huella sha256 del fichero, el número de adeudos, el importe y la lista de
  `EndToEndId` con su importe y mandato, sin IBAN. Basta para probar qué se pidió al banco y cuándo.
- **R-2 · ¿Los mandatos vuelven a FRST al reabrir** (arriba)? Propuesta: sí.
- **R-3 · El `MsgId` estable (punto 6)** arregla un doble cobro que ya puede pasar hoy. ¿Va en este
  PR o antes, sola? **Decidido: en un PR propio, ya, antes que el resto.** Hecho.
- **R-4 · ¿Marcar enviada exige el fichero** (punto 7)?

### Respuestas del responsable (2026-10-31) y lo que cambian

- **R-1 · Se guardan las dos cosas:** el registro de cada versión enviada (`MsgId`, sha256, número
  de adeudos, importe total y, por adeudo, `EndToEndId`, importe y mandato, sin IBAN) **y el fichero
  entero, en privado, como los documentos de los mandatos.** El plazo es el fiscal, con la constante
  que ya existe (`ANIOS_FISCAL`, `retencion/lib/fiscal.ts`), nunca un número escrito a mano. Entra
  en el barrido de retención y en la pasada que lo registra: si se guardan IBAN en un sitio nuevo,
  ese sitio se borra solo como todo lo demás. Se apunta al RAT para cuando vuelva la lista del
  abogado. La razón va al ADR.
- **R-2 · Revisada el 2026-11-01: al reabrir, los mandatos NO vuelven a FRST.** La respuesta
  del 2026-10-31 («sí, como defensa: el rechazo del segundo FRST protege del doble cobro») se apoyaba
  en una red imaginaria: el esquema procesa FRST como RCUR y no rechaza un segundo. El FRST se canceló
  con ella. La protección real contra el doble cobro es el `MsgId` estable y el aviso con las familias
  y el importe.
- **R-3 · El `MsgId` estable, en un PR propio y antes que el resto.** Hecho (punto 6).
- **R-4 · Sí: marcar enviada exige el fichero generado**, y el mensaje dice qué falta, no solo que
  no se puede.

### Diseño (construido el 2026-11-02)

**El fichero de cada versión** (R-1). Una versión empieza con la marca (`fichero_generado_at`) y
acaba al reabrir.

> **Construido el 2026-11-02** (`20261220120000`, primer PR de reabrir remesas): el fichero, el
> registro, el plazo y el barrido. Dos cosas que el diseño no decía, decididas al construirlo:
> la marca de una versión nueva va al segundo (como el `MsgId`, para que dos marcas del mismo
> segundo no den el mismo `MsgId`), y los objetos del bucket sin registro (una subida cuyo registro
> no entró) se borran al día siguiente en la misma pasada. Marcar enviada (R-4) y reabrir van en
> sus PR.

- **Se guarda la primera vez que sale, y desde ahí la descarga sirve el guardado** en vez de
  generarlo otra vez. Es el único modo de que lo guardado sea, byte a byte, lo que se pudo subir al
  banco. Generado de nuevo, cambia aunque los recibos no cambien:
  - `CreDtTm` y la fecha de cobro (`ReqdColltnDt`) llevan hoy la hora y el día de cada descarga;
  - el mandato de una familia puede cambiar entre dos descargas (un IBAN nuevo).

  **La razón de peso es el mandato, no la fecha:** `get_mandatos_remesa` toma el mandato activo
  más reciente de la familia **en cada descarga** (cuerpo vivo leído en producción el 2026-11-01).
  Si la familia firma otro mandato entre dos descargas (otro IBAN), la segunda lleva el IBAN nuevo
  y el `MndtId` nuevo para el mismo recibo; y si se lo revocan sin otro, la remesa ya enviada deja
  de generarse (`sin_mandato`). Hoy, dos descargas de la misma remesa pueden llevar IBAN distintos
  para la misma familia.

  Cambia G1 («regenerable»): dentro de una versión el fichero ya no se regenera. Al reabrir sale una
  versión nueva, con su fichero.

- **El fichero, en el bucket privado `remesas-ficheros`**, en `{centro}/{remesa}/{MsgId}.xml`. Sin
  políticas de Storage para las sesiones: lo lee y lo escribe el servidor con `service_role`, después
  de autorizar con la RLS de la remesa (`es_admin`), como el export con los documentos.
- **El registro**, en tablas nuevas sin políticas ni privilegios para las sesiones, sin auditar (lo
  fiscal se borra sin copia) y leído por funciones de Dirección:
  - `remesa_ficheros`: centro, remesa, `msg_id`, `generado_at` (la marca), sha256, número de
    adeudos, importe total, ruta, `enviada_at` (la pone marcar enviada) y `reabierta_at` (la pone
    reabrir);
  - `remesa_fichero_adeudos`: el fichero, el recibo, `end_to_end_id`, importe y `mandato_id` con su
    `MndtId`. Sin IBAN ni nombres.

  Se escribe en la misma transacción que la marca. Si no se puede guardar, no hay marca ni fichero
  (500): sin registro no se sirve nada.

- **Cada versión se conserva, también la reabierta.** Si el banco la tuvo, es la prueba.

**Plazo y barrido** (R-1).

- **Cada fichero vence a los `ANIOS_FISCAL` años de su `generado_at`.** Se borran el fichero de
  Storage, sus adeudos y su fila. Es el patrón de los documentos de los mandatos: la app borra el
  fichero antes y, si falla, no toca la base de datos.
- **Espera a la retención:** con una familia del fichero retenida (`privado.retenido`), no se
  destruye.
- **Lo fiscal de la familia espera a sus ficheros.** `privado.familia_fiscal_vencida` añade «ningún
  fichero de remesa vivo con un recibo suyo». Casi nunca frena: un recibo entra en un fichero
  después de quedar pendiente y se paga después, así que el plazo de la familia acaba igual o más
  tarde que el del fichero. La excepción es la familia que no pagó nunca (un devuelto dado por
  perdido), cuyo plazo cuenta desde el final del curso de la baja y puede acabar antes. Sin esta
  espera se borraría la familia y seguiría su IBAN en un fichero; con ella se conserva de más, como
  el resto de lo fiscal.
- **El barrido nuevo** (`ficheros_remesa_vencidos` y `destruir_fichero_remesa`, solo
  `service_role`) entra en el cron y en `retencion_pasadas` con su clave. El CHECK de los recuentos
  pasa de doce claves a trece, y su test con él.
- **Docs:** fila en la tabla de `retencion-plazos.md`, el ADR con la razón, y el apunte en
  `follow-ups.md`: el punto del pain.008 que decía «no se almacena» pasa a «se almacena, en privado,
  con plazo fiscal», pendiente del RAT y de la lista del abogado.

**Marcar enviada** (R-4).

> **Construido el 2026-11-02** (`20261221120000`, segundo PR de reabrir remesas). Decidido al
> construirlo, con el visto bueno del responsable del 2026-11-02:
>
> - la función es `SECURITY DEFINER` con `es_admin` explícito, no de invocador: tiene que poner
>   `enviada_at` y `remesa_ficheros` no tiene privilegios para las sesiones (R-1);
> - **la marca solo la pone el registro del fichero**, para todos salvo `postgres` (trigger y marcador
>   `app.registrar_fichero`): Dirección podía ponerla con un UPDATE directo, sin fichero detrás.
>   Cerrada esa puerta, una caída entre la subida y el registro deja la remesa sin marca y la
>   siguiente descarga guarda (otra marca, otra ruta), sin el 409 hasta el día siguiente;
> - **la remesa solo pasa a enviada por esta función** (trigger y marcador
>   `app.marcar_remesa_enviada`): con un UPDATE directo se saltaba las exigencias;
> - **marcar enviada exige además que los recibos cobrables sean los del fichero**, con el mismo
>   importe (HINT `fichero_no_coincide`, que dice que hay que reabrirla), y **pasan a
>   `enviado_banco` solo los del fichero**: marcar enviados los que el banco no recibió es decirle
>   al centro que ha cobrado algo que nadie pidió cobrar. Hasta que exista reabrir (el PR
>   siguiente), una remesa así se queda en borrador.

- **Una función** (`marcar_remesa_enviada`, `SECURITY DEFINER`, `es_admin`; la propuesta decía de
  invocador) en vez de dos UPDATE desde la
  app. Hoy la app pasa la remesa a enviada y después, en otra llamada, los recibos a `enviado_banco`:
  si la segunda falla, la remesa queda enviada con los recibos pendientes.
- **Exige la marca y su fichero guardado.** Sin ellos, P0001 con HINT `sin_fichero`, y el mensaje
  dice qué falta: «Falta descargar el fichero: descárgalo, súbelo al banco y vuelve a marcarla
  enviada».
- **Lo que el centro no tiene** (CID, BIC, IBAN de acreedor) ya lo dice la descarga, que no genera
  el fichero (422). El aviso de los datos bancarios es del mandato v2.
- **Pone `enviada_at`** en el fichero de la versión.

**Las puertas del recibo** (censo del 2026-11-02, decisiones A a E del responsable de ese día). La
RLS de `recibos` deja a Dirección INSERT y UPDATE de cualquier columna, y el congelado exime entero
a `service_role`: los estados de dinero del recibo se podían poner y quitar por fuera de sus
funciones. La regla: **un hecho de dinero no se deshace por fuera**, y lo pone solo su función.

- **A · `enviado_banco`, solo por `marcar_remesa_enviada`, también para `service_role`.** Los tests
  preparan sus recibos enviados con el helper de psql, como la función.
- **B · ninguna vuelta atrás por fuera**, en el mismo PR y el mismo trigger que A: de
  `cobrado_manual` no se sale, y de `enviado_banco` solo a `devuelto`. Reabrir trae su vuelta
  atrás con su marcador (`app.reabrir_recibo`, `20261227120000`).
- **C · `devuelto` y `cobrado_manual` por función**, PR propio después del de A y B.
  `marcarReciboDevuelto` y `marcarCobradoManual` son UPDATE directos desde la app, sin función SQL
  detrás: crear esas dos funciones es el trabajo del PR, y el trigger es la consecuencia. Cierra
  también entrar en `devuelto` sin haber ido al banco y el INSERT directo en `cobrado_manual`.
- **D · confirmar y desconfirmar por sus funciones**, en el PR de C: saltarse `confirmar_recibo`
  deja un recibo en pendiente sin su ancla de `cierre_mensual`, y la vuelta sin quitarla. Y el
  INSERT de un recibo regular directamente en `pendiente_procesar`.
- **E · `service_role` conserva la exención del congelado. Es una decisión, no un hueco.**
  - **Qué permite esa llave:** con `service_role`, `congelar_si_mes_cerrado` no actúa, así que se
    puede cambiar el total, el método, la familia, el mes o el concepto de un recibo confirmado,
    enviado o cobrado, y borrar un recibo regular que no está en borrador. Desde A y B no puede
    poner ni quitar los estados de dinero (`enviado_banco`, `cobrado_manual`).
  - **Por qué se deja:** es la llave del servidor, que nunca va al cliente. La usan la limpieza de
    los tests, el borrado de un centro en cascada y las destrucciones por plazo
    (`destruir_fiscal_familia` borra recibos de meses cerrados). Cerrarla obligaría a cada una de
    ellas a llevar su propio marcador.
  - **Hoy no hay ningún guion que la use para corregir un recibo:** ni en `scripts/`, ni en
    `supabase/operaciones/`, ni en un runbook.
  - **La condición:** el día que haga falta corregir un recibo con esa llave, se hace con una
    función con nombre y su registro en `audit_log`, nunca con un UPDATE suelto.

> **A y B construidos el 2026-11-03** (`20261222120000`, tercer PR de reabrir remesas). Trigger
> `recibos_dinero_solo_por_funcion` (BEFORE INSERT OR UPDATE OF estado, de invocador, para todos
> salvo `postgres`: [la llave de `postgres`](../architecture/rls-policies.md#la-llave-de-postgres)).
> `marcar_remesa_enviada` pasa ahora los recibos del fichero uno a uno, cada uno con el marcador
> `app.marcar_recibo_enviado` = su id (el patrón de la casa: el marcador es el id de la fila). Con
> un marcador por remesa, los recibos enviados fuera de toda remesa que preparan los tests no se
> podían preparar como la función. El ensayo en producción comprobó primero que las 18 vías del
> censo estaban abiertas, y lo estaban todas.

> **C y D construidos el 2026-11-03** (`20261223120000`, cuarto PR de reabrir remesas). Decidido ese
> día por el responsable: **C y D valen para todos, también service_role** (no `postgres`: [la llave de `postgres`](../architecture/rls-policies.md#la-llave-de-postgres)). Para D, la razón no es
> la simetría: una excepción que se deja «porque cuesta» es la que nadie recuerda dentro de un año,
> y E ya es la excepción, escrita y con su condición.
>
> - **Los dos hechos de dinero tienen dueño en la base:** `marcar_recibo_devuelto` y
>   `marcar_cobrado_manual`, de invocador, con el recibo bloqueado, `es_admin` y los mismos
>   rechazos que hacía la app, cada uno con su HINT. La app hace una sola llamada a cada una. Un
>   test compara los HINT de cada función con el mapa que los traduce, en los dos sentidos: un
>   rechazo que se quedara sin traducir sería un rechazo perdido por el camino.
> - **El trigger es la consecuencia:** en devuelto solo se entra con la función de la devolución; en
>   cobrado, con la del cobro a mano, el cheque o la devolución resuelta; de borrador a pendiente
>   solo `confirmar_recibo`, y la vuelta solo `desconfirmar_recibo`; y un recibo nace en borrador,
>   salvo el esporádico de `crear_recibo_esporadico` y el re-giro de `resolver_devolucion`.
> - **Lo que descuadraba un cierre ya hecho.** La vuelta de pendiente a borrador por fuera pasaba
>   también con el mes cerrado, y dejaba la marca de cierre (`cierre_mensual`) puesta: el mes
>   quedaba cerrado con un borrador dentro. No era solo saltarse una función. El ensayo lo comprobó
>   aparte: sin la migración, el mes 8 seguía cerrado y con un borrador regular dentro; con ella,
>   la vuelta no pasa y `desconfirmar_recibo` quita el cierre.
> - El ensayo comprobó primero que las 20 vías del censo de C y D estaban abiertas, y lo estaban
>   todas.
> - **Las defensas de antes siguen vivas, detrás.** Siete grupos de tests medían una defensa antigua
>   (el cobro a mano de un SEPA, el cheque, la devolución resuelta, el desborde, la remesa) por el
>   UPDATE directo, que ahora para antes el trigger nuevo. Cada uno lleva dos casos: por fuera, el
>   HINT del trigger nuevo; y el que separa las dos defensas, con el marcador de la función puesto,
>   donde la de detrás tiene que seguir respondiendo con lo suyo (con su control positivo: el mismo
>   marcador en un caso bueno pasa). Es lo que caza una función que un día se equivoque.
> - **Un rechazo se afirma por su HINT, o por su mensaje si no tiene, no por el P0001 a secas.** En
>   el mismo camino ya hay dos defensas, y un P0001 no dice cuál respondió. El que parecía contestar
>   por otra razón no lo hacía: a la vuelta a borrador de un recibo en remesa, con sesión, responde
>   la salvaguarda del congelado, que corre antes que el trigger nuevo (los triggers van por orden
>   alfabético); con service_role, el trigger nuevo, y con el marcador puesto, la de la remesa.
>   Medido en el ensayo, y afirmado así en el test.
> - **El DEFAULT de `recibos.estado` es `pendiente_procesar`.** Un INSERT sin estado nace en
>   pendiente, y desde la D lo rechaza `recibo_nace_en_borrador`. Las funciones que crean recibos
>   dicen todas su estado (medido en producción), y la app también. Un test del tutor que insertaba
>   sin estado y solo miraba que hubiera error seguía en verde por esa razón: ahora inserta en
>   borrador y afirma el 42501 de la RLS.
> - **Desde `20261224120000` el DEFAULT es `borrador`** (decisión del responsable del 2026-11-03: el
>   estado por defecto tiene que ser el inocuo). Un INSERT sin estado nace en borrador. El mismo día
>   se censaron los demás DEFAULT de la base y se le contaron los que afirman un hecho, sin cambiar
>   ninguno.

**Reabrir.** Puntos 1 a 5 de la propuesta, con el `MsgId` y el fichero de arriba. La función
(`reabrir_remesa`, `privado.es_titular`) pone `reabierta_at` en el fichero de la versión y quita la
marca con `app.reabrir_remesa`. La siguiente descarga crea la versión nueva. La vuelta de sus
recibos de `enviado_banco` a pendiente pasa por `recibos_dinero_solo_por_funcion` (B): reabrir la
abre con su propio marcador, como el resto.

> **Reabrir, la base de datos, construida el 2026-11-03** (`20261227120000`, quinto PR de reabrir
> remesas, #484; el botón y el aviso, en el sexto, abajo). Decidido ese día por el responsable:
>
> - **Una remesa enviada no vuelve a borrador por fuera, para nadie salvo `postgres`:** `remesas_proteger` dejaba
>   pasar a service_role antes de mirarlo. Medido abierto en producción antes de cerrarlo.
> - **Un recibo devuelto o cobrado a mano no se desvincula de la remesa reabierta**
>   (`recibo_con_historia`): si se pudiera quitar, se perdería la prueba de que el banco recibió ese
>   fichero, que es justo lo que se guarda el fichero para demostrar. Para las sesiones:
>   service_role conserva la excepción del DELETE, porque la destrucción por plazo de lo fiscal
>   borra los enlaces de la familia en cualquier estado.
> - **El aviso y la comprobación leen la misma consulta** (`resumen_reabrir_remesa` y
>   `reabrir_remesa`, las dos sobre `privado.resumen_reabrir_remesa`): el aviso que dice un importe y
>   la comprobación que mira otro es el fallo clásico de estos botones.
> - **Reabrir un borrador sin fichero dice qué pasa** (`nada_que_reabrir`): no hay nada que
>   reabrir porque nunca se generó el fichero.

> **Reabrir, la app, construida el 2026-11-03** (sexto PR de reabrir remesas). «Reabrir» sale solo
> a la admin del centro (responsable y no superusuario, como `privado.es_titular`) y solo en las
> remesas con algo que reabrir: la enviada y la del fichero descargado. El aviso se lee al abrir el
> diálogo y, hasta tenerlo, no hay botón de confirmar: la admin ve **antes de pulsar** el número de
> familias y el importe, el riesgo de cobrar dos veces en sus tres casos (enviada, enviada sin
> constancia de la descarga, borrador con el fichero descargado) y **por su nombre** a las familias
> de los recibos devueltos o cobrados a mano, que no se tocan. Esos nombres se leen con la sesión y
> tienen que salir tantos como cuenta el resumen; si no, no hay aviso (`aviso_incompleto`).
> Confirmar manda los números que se enseñaron; si cambiaron, no reabre y enseña los de ahora.

> **Borrar una remesa, cerrado el 2026-11-04** (`20261228120000`, séptimo PR de reabrir remesas).
> Medido antes de construir: borrar una remesa no deja huérfano su fichero (el barrido de retención
> lo busca por su fecha, no por su remesa) y la FK impide el DELETE de una con fichero; hoy no hay
> ningún fichero huérfano. Lo que se cerró es que una remesa con historia desaparezca de la app: solo
> se borra (soft delete) un borrador que nunca tuvo fichero, para todos, también service_role (no `postgres`: [la llave de `postgres`](../architecture/rls-policies.md#la-llave-de-postgres)). El
> DELETE no cambia: el rollback de `crearRemesa`, la destrucción fiscal y el borrado de un centro
> siguen pasando, medidos uno a uno.

**Sin FRST.** El FRST está cancelado (R-2, revisada): el fichero de cada versión va en RCUR. No se
construye ninguna marca de «primer cobro» por mandato.

### Respuestas del responsable (2026-11-01)

- **P-1 · Sí.** El fichero se guarda la primera vez que sale y todas las descargas siguientes
  entregan ese mismo, byte a byte. Para cambiar algo, se reabre y sale una versión nueva con su
  fichero. G1 queda escrita como sustituida, con la fecha y el porqué (ADR-0050 y ADR-0052). La
  razón de peso es que hoy dos descargas pueden llevar IBAN distintos para la misma familia
  (arriba).
- **P-3 · Sí.** Lo fiscal de una familia no se destruye mientras exista un fichero guardado donde
  salga. El fichero no se recorta: dejaría de ser lo que se envió al banco. Va al ADR, con el plazo
  provisional como los demás hasta que lo valide el abogado.
- **P-2 · La fecha de cobro, pieza aparte y antes de reabrir** (orden: fecha de cobro → reabrir →
  el mandato v2; el FRST se canceló). Ver «La fecha de cobro», abajo.

### La fecha de cobro (pieza aparte)

Lo dicho por Jose: «la fecha se indica en cada recibo, es decir, si no indicas nada, el banco lo
cobra al día siguiente; si seleccionas una fecha futura se cobra el día que indiques».

Lo que hay (medido el 2026-11-01, `main` y producción en solo lectura):

- **El generador** escribe un solo bloque de pago (`PmtInf`) con una sola `ReqdColltnDt` para todos
  los adeudos, y esa fecha es el día de la descarga (`route.ts`, `collectionDate`). _(Hasta la F2:
  desde entonces, un bloque por fecha, y la fecha por defecto y `CreDtTm` salen de la marca.)_
- **El recibo no tiene fecha de cobro al banco.** Ni `recibos`, ni `remesas`, ni `lineas_recibo`, ni
  `recibos_remesa` tienen una columna así, ni en el código ni en producción. Lo que se llama «fecha
  de cobro» en el código es la del cobro a mano (`cobro_fecha`: efectivo, transferencia, cheque), que
  no admite fechas futuras.
- **En pain.008 la fecha va por bloque**, no por adeudo. Un fichero con fechas distintas lleva un
  bloque por fecha, todos con el mismo `MsgId`, cada uno con su `PmtInfId` y sus totales. La
  secuencia es siempre RCUR (el FRST se canceló), así que no parte bloques.

**Decidido (responsable y Jose, 2026-11-01):**

- **Cada recibo lleva su propia fecha de cobro, opcional.** Palabras de Jose: «cada recibo tiene su
  propia fecha, si no indicas nada es el próximo día, si indicas una fecha es cuando se indica».
- **Sin fecha en el recibo, el fichero pone la del día en que se genera la versión** (el día de la
  marca, no el de cada descarga). Si no cumple plazos, el banco la ajusta: el cuaderno 19-14 dice
  que la entidad «podrá rechazar su proceso o ajustar la fecha de cobro a la primera disponible», y
  la guía de CaixaBank que la ajusta «a la primera que cumpla los plazos mínimos». No es cosa
  nuestra.
- **No hay aviso de «fichero caducado».** Generar el lunes y subir el jueves no rompe nada: el banco
  cobra en cuanto puede. (Se propuso y se retira.)
- **Un bloque de pago por fecha distinta**, todos con el mismo `MsgId` y cada uno con su `PmtInfId`
  (`{MsgId}-{n}`, 31 caracteres como mucho) y sus totales. Con una sola fecha, un bloque, como hoy.
- **La directora no toca los recibos uno a uno:** pone «el 5» a todos los de una remesa de golpe, o
  a los que marque, y también en uno solo si hace falta.
- **Días hábiles:** TARGET2, y si el banco de un centro dice otra cosa, manda el banco. Con lo
  decidido, NIDO no calcula ningún día hábil: solo se usaría si algún día se valida.

**Hecho en la F2 (el generador):**

- Un bloque por fecha, de la más temprana a la más tardía. Con una sola fecha, `PmtInfId` = `MsgId`,
  como antes; con varias, `{MsgId}-{n}`, que entra en la comprobación de Max35.
- Todo lo que no sale de los recibos sale de la marca (`versionRemesa`): el `MsgId`, `CreDtTm` (antes
  era la hora de la descarga) y la fecha de los recibos sin la suya, que es el día de la marca en
  Europe/Madrid. Con la marca puesta, la BD no deja cambiar la fecha de ningún recibo de la remesa
  (F1), así que dos descargas en días distintos sin cambios dan el mismo fichero byte a byte.
- Los adeudos van en un orden fijo (familia y recibo). `get_mandatos_remesa` solo ordena por familia,
  y una familia con dos recibos en la remesa podía salir en otro orden en la descarga siguiente.
- La cabecera cuenta los adeudos que entraron y cada bloque los suyos. Si el reparto no cuadra con
  el total, el fichero no sale.
- Lo que sigue pudiendo cambiar entre descargas es el mandato activo de la familia: eso lo cierra
  guardar el fichero (P-1, con reabrir remesas).

**Hecho en la F3 (la pantalla, Cuotas → Remesas):**

- Cada recibo por marcar dice cuándo se cobra: «El 5 nov 2026» o «En cuanto el banco pueda».
- Debajo de la lista, el campo «Fecha de cobro» con «Poner esta fecha a los N marcados» y «Dejar
  sin fecha». Junto al campo, a la vista y como su descripción, qué pasa sin fecha: «el banco lo
  cobra en cuanto pueda: normalmente, el siguiente día hábil». No es una ayuda escondida.
- Cada remesa dice cuándo se cobran sus recibos. En borrador y sin fichero, «Cambiar fecha de
  cobro» abre sus recibos, todos marcados, para cambiarlos a la vez o uno a uno. Con el fichero
  generado o enviada no hay botón: dice por qué no se deja.
- Cada «no» de la BD llega con su motivo (`fecha_cobro_en_fichero`, `fecha_cobro_recibo_cerrado`,
  `recibo_no_sepa`) y con «no se ha cambiado ninguno».

**El plazo vigente, de la fuente** (SDD Core Rulebook 2025, EPC016-06 versión 1.0, emitido el
28-11-2024, en vigor desde el 5-10-2025; la 1.1 no cambia reglas, y rige hasta el 21-11-2027):

- **D-1 para todos los adeudos**, primeros, recurrentes y únicos, desde la versión 9.0 (noviembre
  de 2016). El 7 y el 4 de los cuadernos de 2013-2014 ya no rigen, y no van al código.
- **No antes de 14 días naturales** de la fecha de cobro, «unless otherwise agreed between the
  Creditor and the Creditor PSP».
- En consulta pública (EPC010-26, marzo de 2026) hay una propuesta de pasar de D-1 a D. No está en
  vigor.
- **No se valida nada.** El banco ajusta. Si algún día se valida, el plazo sale de una constante con
  su fuente escrita al lado.

**Lo que cambia la R-2, de la misma fuente.** El Rulebook dice, en AT-M006: «A Collection with the
optional transaction type ‘first’ is processed as a recurrent Collection». Desde 2016, FRST es
opcional y se procesa como RCUR. **Un segundo FRST no lo rechaza el esquema**, así que la red de la
R-2 («el rechazo del segundo FRST protege del doble cobro») no existe en las reglas del esquema.
Puede existir en un banco concreto, pero eso no lo dice el Rulebook. **Decidido el 2026-11-01:**
la R-2 se revisa (al reabrir no se vuelve a FRST) y el FRST se cancela.

## Fase 2: la pantalla de altas en proceso

Decidida por el responsable el 2026-11-04. Lo que dijo el 2026-10-29, que es el punto de partida:
«la directora deberia ver un listado con todas las altas en proceso»; «un listado con todo donde
puedes filtrar y seleccionar»; «a los 30 dias, pero la directora puede verlo y cancelar cuando
quiera»; «si el email es incorrecto se debera poder cancelar y enviar otra nueva. Si la familia no
quiere entrar se borra»; «Si no ha aceptado la invitacion el boton la cancela. Si ha iniciado el
proceso, se anula el proceso.»

**Lo que ya había, medido el 2026-11-04** (código de `main` `572c263` y producción en solo
lectura): casi todo por debajo, del PR-8 pieza 4 (#446, `20261209120000`): la lista
`altas_sin_terminar` con su estado y sus 30 días, el botón que cancela o borra (con el borrado de
la familia nueva o solo del alta, que decide la base) y «Enviar una invitación nueva». Se veía en
tres sitios sueltos: un aviso en Inicio (solo las de más de 30 días), el filtro de Niños (solo el
nombre y una etiqueta) y la ficha del niño (el estado y los botones, de una en una). Lo que no se
veía en ninguna parte: la invitación al segundo tutor que sale al validar el alta y no se acepta.

**Decisiones:**

- **La lista es todo** («la lista es todo de todo»): las altas sin terminar (invitación sin
  aceptar, invitación caducada o cancelada, la familia ha empezado), las terminadas que falta
  validar (con el enlace para validarlas y sin borrar) y, porque no salía en ninguna parte, el
  segundo tutor que no ha entrado en un alta ya validada, con su invitación sin aceptar o sin
  ninguna. ~~Solo se ve: no hay botón para reenviar ni cancelar su invitación.~~ **Sustituida el
  2026-11-04** por «El segundo tutor: reenviar y cancelar» (abajo).
- **No hay borrado múltiple** («que se borren de una en una»). Los filtros sirven para ver y
  acotar; ninguna acción opera sobre varias a la vez. Cada alta se cancela o se borra en su fila,
  con su confirmación, como en la ficha.
- **Se enseña lo que llevan hecho, no dónde se pararon** (opción A), sacado de lo que ya está
  guardado, sin migración. Cada línea dice «hecho» solo por algo que hizo la familia: la identidad
  del niño y el nombre del tutor 1 los ponen la invitación y aceptarla, así que «Datos del niño» es
  el libro de familia y «Tutor 1» es su DNI. Lo mismo en la ficha, que marcaba «Datos del niño»
  hecho desde el principio. El tutor 2 y el SEPA son opcionales y, sin hacer, salen neutros; sin
  CID del centro no hay línea de SEPA.
- **Página propia** en el menú de Dirección, junto a Admisiones (`/admin/altas`). El aviso de
  Inicio lleva a ella, con el filtro de más de 30 días.

### La invitación del segundo tutor es de la familia

**Esta invitación es de la familia, no de un niño.** La fila de `invitaciones` lleva un `nino_id`,
pero al aceptarla el segundo tutor queda vinculado a **todos** los hijos de la familia
(`ninosAVincular` en `accept-invitation.ts`: el niño de la invitación y sus hermanos, con
`dar_vinculos_de_invitacion`, todos o ninguno), y su ficha es una sola (`familia_tutores`, rol `segundo_tutor`). Que cuelgue
de un niño es un detalle de cómo se guarda; lo que se invita es a una persona a una familia.

**La trampa:** tratarla como si fuera de un niño deja basura en los hermanos. Pasó en #492 (el botón
limpiaba solo el niño de su fila) y lo cerró #493; no fue un descuido de un caso, fue este desajuste
de concepto. La base no lo protege: `cancelar_invitacion_tutor2` trabaja **por niño**, y quien la
llama tiene que recorrer la familia.

**Lo siguiente que la toque**, antes de escribir:

- **Buscar en toda la familia**, nunca solo en el niño por el que se entra: las invitaciones del
  segundo tutor, sus cuentas provisionales y si ya tiene una abierta.
- **No abrir una segunda** si un hermano ya tiene la invitación al mismo email: se reenvía esa.
- **Cancelar o corregir el email es para toda la familia**: lo de los emails viejos se va en cada
  hermano.
- **Leer con la misma idea**: una familia es una fila del segundo tutor, no una por hijo.

**Dónde se cumple hoy:** `invitarTutor2AlValidar` (no invita si un hermano ya tiene una abierta),
`invitarTutor2` y `cancelarInvitacionTutor2Familia` (`src/features/matriculas/lib/invitacion-tutor2.ts`;
los usan el botón de «Altas en proceso» y la cola), y la pantalla, que saca una fila por familia.
Lo afirma el test del cambio que entra por el hermano sin la invitación
(`cola-invita-tutor2.rls.test.ts`). Medido el 2026-11-04 en producción: 0 familias con invitaciones
del segundo tutor en dos hijos.

### El segundo tutor: reenviar y cancelar (2026-11-04)

**Por qué existe** (medido el 2026-11-04): la invitación al segundo tutor solo sale al validar el
alta (`invitarTutor2AlValidar`, desde `activar-matricula.ts`). Hoy, si la familia corrige el email
del tutor 2 o añade un tutor 2 después de validar, la cola escribe la fila (`aplicar.ts`) y **no se
invita a nadie**. Esa persona se queda fuera para siempre y nadie se entera. El botón de reenviar
es lo único que cierra los dos casos. _(Desde el 2026-11-04 la cola también invita al aprobar:
«La cola invita al segundo tutor», abajo.)_

**Decisiones del responsable:**

- **Reenviar y cancelar, en la fila del segundo tutor** de «Altas en proceso». Reenviar va siempre
  al email de su ficha; cancelar pide confirmación y deja la ficha, para poder reenviar después.
- **El email no lo corrige Dirección.** Sería una segunda vía que se salta la cola, y un cambio
  pendiente de ese tutor se la pisaría al aprobarse. Lo corrige el tutor 1 por la cola, como hoy, y
  Dirección lo aprueba; después, reenvía.
- **Sin basura.** Una invitación que se cancela se lleva la cuenta provisional que creó y nunca
  entró, en Auth y en `usuarios`, con el mismo filtro que `reinvitar_alta`. El reenvío al mismo
  email reutiliza la invitación y la cuenta provisional (`sendInvitation` le alarga el plazo y
  GoTrue reenvía a la misma cuenta): una cuenta y una invitación, no dos. El reenvío a un email
  corregido cancela antes las invitaciones a los emails viejos.
- **La base** (`20261231120000`): `cancelar_invitacion_tutor2(niño, actor, email_que_se_queda)`,
  solo `service_role`, que vuelve a mirar `privado.es_direccion`. Borra sin copia las invitaciones
  sin aceptar del segundo tutor del niño (salvo la del email que se queda), no toca la del tutor
  principal, y deja quién lo hizo como evento `invitacion_tutor2`.
- ~~**Pendiente de decidir:** que aprobar en la cola un cambio de email del tutor 2, o su alta
  después de validar, mande la invitación por sí solo.~~ **Decidido el 2026-11-04** (abajo).

### La cola invita al segundo tutor (2026-11-04)

**Por qué:** el botón está bien para recuperar, pero que alguien tenga que acordarse de pulsarlo es
lo que deja a una persona fuera durante meses. Si la cola ya sabe que el email cambió, que invite
ella (decisión del responsable).

- **Al aprobar** (`aprobarCambio`) un cambio de datos del segundo tutor con el alta validada, si su
  email es nuevo —cambió, o el segundo tutor se añade ahora— se le invita con el mismo núcleo que
  el botón (`invitarTutor2`). Un cambio que deja el mismo email (la dirección, el nombre) no manda
  nada: no se mandan correos por cambiar un piso.
- **El email de antes se lee ANTES de aplicar**, del perfil compartido (`familia_tutores`). Si esa
  lectura falla, no se aplica nada y el cambio vuelve a pendiente.
- **Un fallo al invitar no deshace la aprobación.** Queda como aviso: el dato está aprobado y la
  invitación no ha salido; se reenvía a mano desde «Altas en proceso».
- **En toda la familia** («La invitación del segundo tutor es de la familia», arriba): el
  reenvío y la cancelación, del botón y de la cola, limpian en todos los hermanos, y si uno ya tiene
  la invitación al email actual se reenvía esa. Hasta #493 el botón limpiaba solo el niño de su
  fila.
- Sin migración: usa `cancelar_invitacion_tutor2` (`20261231120000`) una vez por hermano.

## Fase 3: documentos del centro versionados

### Lo que dice Jose del presupuesto (2026-11-05)

> «Si se ha equivocado al subir el presupuesto, lo puede modificar y que lo vuelvan a firmar todos.
> Es una cosa de cajón. Lo que hay que tener en cuenta es que se sube uno por curso. Es decir, yo
> este año puedo subir uno para el curso 26-27 con unos precios y a la vez para el curso 27-28 tener
> otro presupuesto para otros niños que se estén dando de alta ya. Entonces tengo los dos y cada uno
> firma el suyo, el que se dé de alta. Y al finalizar el curso, los que vayan a continuar, pues
> firmarán el nuevo.»

**Hay varios vivos a la vez.** No hay «la versión vigente» de un documento de curso: hay **la
vigente de cada curso**. En mayo de 2027 pueden estar vivos a la vez el presupuesto de 2026/27 (lo
firma Lucía, que entra tarde a 2026/27) y el de 2027/28 (lo firman los que se dan de alta para
septiembre, y en junio los que continúan). Cada familia firma el de **su matrícula**. El modelo y la
pantalla cuentan con eso desde el principio: la vigente es la última versión **de ese documento y
ese curso**. En un documento que no es de curso, como las normas, es la última del documento.

### Decisiones (2026-11-05)

- **J5 · Una versión se puede borrar mientras no tenga ninguna firma**, y queda registro de quién la
  borró. Un PDF subido por error puede llevar datos de otra familia, y guardarlo para siempre es un
  problema de protección de datos sin ninguna contrapartida. En cuanto tenga una firma, el `RESTRICT`
  de la tabla de firmas (3b) lo impide y ya no se borra nunca, salvo con [la llave de `postgres`](../architecture/rls-policies.md#la-llave-de-postgres), que con `replica` también se salta un `RESTRICT`. Borrar no es cambiar: lo que se borra
  se va entero, la fila y el fichero.
- **J6 · «De curso» se puede cambiar mientras el documento no tenga versiones.** Después queda fijo:
  si estaba mal, se crea otro documento. Así ninguna versión se queda sin curso en un documento de
  curso, ni con curso en uno que no lo es.
- **J7 · El título va en un solo idioma**, como lo escribe el centro: el PDF también está en uno.
- **Cursos:** una versión solo se sube para un curso del centro `planificado` o `activo`, nunca
  `cerrado`, y el curso tiene que existir antes. Para subir el presupuesto de 2027/28, antes se crea
  el curso 2027/28.

### Pedir que lo vuelvan a firmar (la refirma)

Jose: «si se ha equivocado al subir el presupuesto, lo puede modificar y que lo vuelvan a firmar
todos». Es funcionalidad nueva, y **no es el J4**: una versión nueva **no** obliga a refirmar por sí
sola. Lo que se pide es que la admin **pueda pedirlo** cuando se ha equivocado. Es una acción suya,
no un automatismo. **Construida en el 4d** (`20270111120000`; ver «4d · La refirma»).

**Lo que el 3a dejó preparado para no impedirlo:** cada versión lleva `pide_refirma` (`false` hasta
el 4d). Con `true`, las firmas de las versiones anteriores del mismo documento y curso
dejan de valer. La fila de una versión no cambia nunca, así que se decide **al subir la corregida**:
«sube la buena y pide que la firmen otra vez». Si algún día hiciera falta pedirlo después de subirla,
iría en una tabla aparte, sin tocar la de versiones.

### 3a · Documentos y versiones (base de datos)

- **`documentos_centro`**: centro, título (J7), `de_curso` (J2; J6), `obligatorio`, orden,
  `retirado_at`, quién lo creó.
- **`documentos_centro_versiones`**: documento, curso (obligatorio si el documento es de curso,
  prohibido si no), número (correlativo por documento y curso), `sha256`, ruta, bytes,
  `pide_refirma`, quién y cuándo la subió.
- **Sin políticas ni privilegios para nadie** en las dos tablas, como `remesa_ficheros`: solo las
  funciones. Todas exigen la admin del centro (`privado.es_responsable`, J1): crear y editar un
  documento, registrar una versión, borrarla y la lista para la pantalla.
- **El bucket `documentos-centro`**: privado, PDF, 10 MB, sin políticas en `storage.objects`. Ruta
  `{centro}/{documento}/{sha256}.pdf`. El hash lo calcula **el servidor** a partir de los bytes que
  sube. La función que registra comprueba que la ruta es esa y que el objeto está en el bucket, con
  su tamaño y su tipo, y la base vuelve a mirar el curso y el documento.
- **Una versión no cambia nunca**: ni la admin, ni `service_role`, ni `postgres` mientras los
  triggers estén puestos y encendidos ([la llave de `postgres`](../architecture/rls-policies.md#la-llave-de-postgres)):
  - un trigger impide todo `UPDATE` de la fila;
  - otro impide su `DELETE` salvo por la función de borrar, que deja el registro (J5);
  - en `storage.objects`, solo para este bucket y solo sobre un objeto al que apunta una versión,
    otro impide cambiar su contenido (sustituirlo, moverlo) y borrarlo. No impide leerlo: Storage
    toca `last_accessed_at` y `updated_at` al servirlo.
- **«La vigente» no existe a secas.** La tabla de versiones guarda varias vivas a la vez del mismo
  documento, una por curso: la de 2026/27 y la de 2027/28 del presupuesto son las dos vigentes, cada
  una de su curso. La vigente es la de número mayor **de ese documento y ese curso**; leer «la de
  número mayor del documento» daría a Lucía, que entra tarde a 2026/27, el presupuesto de 2027/28.
- **`postgres` conserva su llave sobre las dos defensas.** Puede quitar los dos triggers, el de la
  fila y el del fichero, o apagarlos con `session_replication_role = replica`. Es una decisión, no un
  hueco, y vale para todas las defensas de la base: [la llave de `postgres`](../architecture/rls-policies.md#la-llave-de-postgres). Ningún guion la
  usa sobre estas tablas: la limpieza de los tests borra versiones como `postgres`, pero por el
  marcador de la función, sin quitar ni apagar el trigger.
- **Registro (J5):** crear y editar un documento, subir una versión y borrarla dejan un evento
  directo en `audit_log` (`documento_centro`), con la acción y los identificadores, sin datos de
  ninguna familia.
- **En la app**, sin pantalla (la pantalla es el 3c): la acción que sube (comprueba la sesión, que es
  un PDF, calcula el hash, sube y registra) y la que borra (borra la versión y después su fichero; si
  el fichero no se va, lo dice, y se reintenta).

### 3b · Las firmas (base de datos)

Migración `20270102120000_feat_firmas_documentos_centro`. La pantalla de firmar es la fase 4: el 3b
deja la tabla, sus defensas y toda la retención, y nadie escribe todavía con sesión.

- **`firmas_documentos_centro`**: una firma por versión y niño (J3), con quién firmó, su rol, cómo
  (`metodo_firma`), el nombre tecleado, el trazo, la IP y el navegador. Apunta a la versión con
  `RESTRICT`; al niño, con `CASCADE` (anular un alta sin terminar se la lleva, como las de
  autorizaciones); al firmante, con `RESTRICT`.
- **La copia de lo firmado**: título, número, curso con su nombre y `sha256`, que pone el trigger
  desde la versión aunque quien firma diga otra cosa. La familia no lee la tabla de versiones, y la
  firma tiene que decir sola qué se firmó (lo usa el export).
- **No cambia nunca** (`firma_inmutable`). Se borra por la destrucción a los 5 años o con el niño.
- **Leen** quien firmó, los tutores del niño y la Dirección del centro. La profe no: la firma es del
  alta, no del aula.
- **J5, con el primer `ENABLE ALWAYS` del esquema.** Una versión con firmas no se borra nunca. El
  `RESTRICT` no basta: con `session_replication_role = replica` no dispara (rls-policies.md, «La
  llave de `postgres`»). Dos triggers en `ENABLE ALWAYS` lo sostienen, uno por fila y otro por
  sentencia, porque `TRUNCATE … CASCADE` no pasa por los de fila. Medido en producción el
  2026-11-05, en ensayos terminados en RAISE: en `replica`, borrar la versión firmada y vaciar la
  tabla dan `version_firmada` (23503); con el trigger vuelto a `ENABLE` normal, los dos pasan.
- **La retención, la misma que `firmas_autorizacion`**, en la misma migración, partiendo de las
  definiciones vivas de producción (la guarda previa compara su md5 normalizado): la política
  `RESTRICTIVE` `bloqueo_retencion`, `datos_bloqueados` y `contenido_bloqueado` (código
  `firmas_documentos`), `queda_conservado_nino`, `quedan_firmas_usuario`, `destruir_firmas_nino`
  (salvo la del tutor retenido), `_claves_pii_nino` (`firma_imagen`) y `audit_trigger_function`
  (centro directo). El export, en las dos capas: la base, por `datos_bloqueados`; la app, con dos
  secciones (`nino.firmas_documentos` y `usuario.firmas_documentos_realizadas`) con las reglas de
  las firmas de autorizaciones: del otro tutor no salen su IP, su navegador ni su trazo.

**La firma en persona (decisión de Jose del 2026-11-05):** «ya está previsto, como cuando la
directora sube toda la información, porque se lo entregan en físico». El presupuesto y las normas se
firman también en papel, delante de Dirección, como el mandato presencial y la firma presencial de
las autorizaciones. Va en el 3b, como una columna más. Las dos formas acaban en la misma tabla, y
esto es lo que las distingue como prueba (la base lo exige con
`firmas_documentos_centro_forma_por_metodo`):

|                        | Con el dedo (`digital`)                                              | En persona (`presencial`)                                                       |
| ---------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Quién la firma         | El tutor, con su sesión                                              | La familia, en papel, delante de Dirección                                      |
| `firmante_id`, `rol`   | El tutor; su vínculo (nunca `admin`)                                 | Quien de Dirección la registró; `admin`                                         |
| `nombre_tecleado`      | El que teclea el tutor al firmar                                     | El nombre de quien firmó el papel, que teclea Dirección                         |
| Trazo (`firma_imagen`) | Obligatorio (D2)                                                     | Ninguno: no se dibuja una firma que no se ha hecho en la pantalla               |
| IP y navegador         | Los del tutor                                                        | Los de quien registró, si los hay: no dicen nada de la familia                  |
| Lo que prueba la fila  | Que el tutor firmó en la app ese PDF exacto (`sha256`), con su trazo | Que Dirección registró que la familia firmó ese PDF exacto (`sha256`), y cuándo |
| La prueba de la firma  | La fila                                                              | **El papel firmado, que guarda el centro**; la fila es su registro              |

El hash, como en el mandato presencial desde el mandato v2, es de lo que se firma: allí, el texto canónico
que sale de lo que teclea la directora; aquí, el PDF de la versión (`sha256`), que es el mismo en
las dos formas. Quién puede registrar una en persona (Dirección del centro, no el superusuario,
como en las autorizaciones) lo decide la función de firmar de la fase 4.

### 3c · La pantalla de la admin

`/admin/documentos-centro`, en el menú de la admin junto a «Centro». Sin migración: usa las
funciones del 3a y la tabla de firmas del 3b. La familia sigue sin ver nada hasta la fase 4.

- **Solo la admin del centro (J1)**, con el mismo criterio que la base (`es_responsable`): ni la
  entrada del menú ni la página existen para una directora, y la base contesta 42501 si llega.
- **La lista** sale de `documentos_centro_admin`: cada documento con su orden, título, si es de
  curso, si es obligatorio y si está retirado, y debajo sus versiones **agrupadas por curso**, con el
  nombre del curso, el número, la fecha, el tamaño y la vigente de cada curso marcada. Varias vivas
  a la vez se ven como lo que son: una por curso, no «la vigente» del documento.
- **Cuántas firmas tiene cada versión** se lee de `firmas_documentos_centro` con la sesión de la
  admin (la Dirección lee las firmas, 3b), solo `version_id`. No es la regla de borrar, es lo que se
  enseña: el botón de borrar sale solo con cero firmas visibles, y si la base encuentra alguna que la
  admin no ve (una firma bloqueada por retención), contesta `version_firmada` y la pantalla lo dice.
- **Crear y editar un documento:** título (J7), de curso o no, obligatorio y orden. «De curso» solo
  se puede cambiar mientras no tenga versiones (J6): con versiones, la casilla no se ofrece, y la
  base lo vuelve a mirar (`de_curso_fijo`). **Retirar** y **volver a poner**, sin borrar nada.
- **Subir una versión:** un PDF de hasta 10 MB, por la ruta del 3a. En un documento de curso se
  elige el curso entre los `planificado` y `activo` del centro; en uno que no es de curso no se
  pregunta. La pantalla avisa de lo que hace: **una versión nueva no pide que vuelvan a firmar**
  (J4), salvo que la admin lo pida al subirla (4d).
- **Ver el PDF de una versión:** un enlace firmado de 60 segundos, después de comprobar que la
  versión está en la lista de la admin.
- **Borrar una versión sin firmas (J5):** con confirmación. Si el fichero no se va, la pantalla lo
  dice, y los **ficheros pendientes de borrar** salen arriba con «reintentar».

## Fase 4: presupuesto y normas, para firmar

### Decisiones (2026-11-05)

- **P-6 · Un documento que no existe no bloquea el alta.** Jose: «B — lo firmará cuando se genere el
  documento». Si el centro no tiene definido un documento, o no hay versión para el curso del niño,
  el alta se cierra igual, y esa familia queda con la firma **pendiente**: la firma cuando se suba.
  Lo que sí bloquea es una versión que existe y está por firmar.
- **Los acuses de normas por casilla no valen como firma.** Los niños validados con la casilla
  firmarán cuando el documento exista, igual que los demás, y con el J2 pasan por ahí de todas formas
  al curso siguiente. Las filas de `acuses_alta` se quedan como histórico. Medido en producción el
  2026-11-05: los 3 acuses de normas son los 3 niños activos, y los tres firmantes son del buzón del
  responsable (dos alias `+nino1` y `+nino3`, y su cuenta de entonces como admin). No hay ninguna
  familia de otro buzón. El gate deja de aceptarlos en el 4b, que es quien lo cambia (y barre lo que
  lo afirma, regla 12). **Hecho en el 4b-2** (`20270109120000`).
- **El 4c es lo importante de la fase**, no un extra: sin él, una familia que se matricula hoy no firma
  nunca y nadie se entera. La familia ve «documentos por firmar» en cuanto existe la versión que le
  toca, y Dirección lo ve **en su inicio y por niño**, sin buscarlo.
- **«No existía» no es «no ha firmado».** Pendiente porque el documento no existe no es de la
  familia; pendiente porque no lo ha firmado, sí. Por eso hay dos estados distintos, y el segundo
  lleva desde cuándo pudo firmarlo.
- **U-3, corregido en la base.** El acuse médico del cierre del alta se exigía de quien cierra para
  cualquier niño; U-3 lo pasó a «de ese niño» solo en la app. El 4a lo corrige en
  `marcar_matricula_lista`.

### Decisiones (2026-11-06)

- **Las normas son un documento del centro, y se firman solo por ahí.** Jose: se quita el tipo
  «normas de régimen interno» del catálogo de Autorizaciones. Su razón: **dos caminos para firmar lo
  mismo significa que dentro de un año nadie sabrá cuál vale.** En producción hay 0 autorizaciones de
  ese tipo (medido el 2026-11-06): nada que migrar, solo cerrar. Va en el 4b-3, detrás del 4b-2,
  porque cerrar el tipo es recrearlo: lo usan su columna, su índice único, dos funciones, las dos
  políticas de escritura y el CHECK de la tabla (y la de lectura, que llama a una de las funciones con
  el tipo en su firma: tres políticas en total). **Hecho en el 4b-3** (`20270110120000`).
- **El único momento de la historia del producto en que un alta se cierra sin normas.** Con la P-6 y
  la casilla fuera, mientras el centro no suba sus normas un alta se cierra **sin normas de ninguna
  clase**, ni casilla ni firma, y la familia las firma en el 4c cuando la admin las suba. Es lo que
  eligió Jose con la P-6 («lo firmará cuando se genere el documento»). La casilla no se queda con una
  condición: un camino viejo que sobrevive «solo mientras» no se quita nunca. Ejemplo, medido el
  2026-11-06: CEI Ejemplo no tiene ningún documento subido y tiene un alta pendiente; con el 4b-2 esa
  alta se cierra sin normas.
- **La puerta, también en la base.** Hoy un tutor que llama directamente a `marcar_matricula_lista`
  cierra el alta sin haber firmado nada: la puerta de las normas vive solo en `finalizarAlta`. La de
  los documentos va en las dos (4b-2, con su migración y sus controles).
- **El botón de firmar sale después de abrir el PDF** (decisión del responsable). No prueba que lo
  hayan leído, y no se presenta así: una familia que firma sin haber abierto el documento es una
  reclamación esperando, y abrirlo cuesta un toque. Ningún texto dice «he leído»: la pantalla dice
  «Has abierto el documento» y el botón, «Firmar «Normas»».

**Orden:** 4a (base) → 4b (la familia firma en el alta) → 4c (firmar fuera del alta y lo pendiente en
el inicio de Dirección) → 4d (la refirma, que necesita dónde firmar otra vez).

### 4b · La familia firma en el alta

En tres PRs, porque la puerta no puede llegar antes que el sitio donde firmar (el 3c ya está
desplegado: la admin puede subir un documento en cualquier momento):

- **4b-1, dónde firmar** (sin migración). En el paso de los acuses del alta, antes que las normas de
  siempre, los documentos que le tocan al niño (`documentos_firma_nino`), cada uno con su estado:
  - el que el centro no ha subido: «El centro todavía no ha subido «Normas». Se firmará cuando
    esté.» No frena nada (P-6);
  - el que está por firmar: «Abrir el documento» (un enlace firmado de un minuto, a la versión que
    al niño le toca, `ruta_version_documento_nino`), y al abrirlo, el nombre, el trazo y «Firmar»;
  - el firmado: cuándo, y si fue en papel.

  **Cómo se firma lo decide el servidor**, con la regla de la entrada del alta: con vínculo vivo con
  el niño, como familia, con el dedo (`firmar_documento_centro`); sin vínculo y de Dirección del
  centro del niño, en persona, sin trazo (`registrar_firma_documento_presencial`), aunque el
  navegador mande uno; el superusuario no (ADR-0061). Es el patrón del mandato con una diferencia:
  el mandato decide «en persona» por ser de Dirección, sin mirar el vínculo, y aquí se mira primero
  el vínculo, para que la pantalla (que entra en modo Dirección solo sin vínculo) y el servidor
  digan lo mismo. Una directora que es madre del niño firma como madre.

  La casilla, la autorización de normas y la puerta de `finalizarAlta` no cambian en este PR.

- **4b-2, la puerta y el barrido** (con migración, `20270109120000`). `finalizarAlta` y
  `marcar_matricula_lista` exigen firmada cada versión obligatoria que está por firmar; lo que falta no
  frena (P-6), ni lo opcional. La regla vive en tres sitios que dicen lo mismo: `frenaElAlta`
  (`regla-documentos-alta.ts`) para el gate y el avance, y en la base
  `d.obligatorio AND d.estado = 'por_firmar'` sobre `privado.documentos_del_nino`. Si la base frena
  (`documentos_por_firmar`), la app dice lo que falta. Fuera del alta la casilla y la autorización de
  normas, con todo lo que las afirma (regla 12), y la casilla cerrada también en la base: sin la
  política de INSERT de `acuses_alta` y sin el privilegio para `authenticated` (cada cerrojo basta
  solo; `service_role` lo conserva, sin código que lo use). Las filas de `acuses_alta` se quedan como
  histórico. En «Altas en proceso», la línea «Normas» pasa a «Documentos del centro», con la regla del
  gate, y no sale mientras el niño no tenga nada obligatorio subido (como el SEPA sin CID): «hecho»
  por un documento que no existe diría que la familia hizo algo.

  **Orden: mergear, esperar el despliegue, aplicar.** La migración cierra la casilla que la app de
  antes todavía enseña.

- **4b-3, el tipo fuera del catálogo** (con migración). Ver «Decisiones (2026-11-06)».

### 4d · La refirma

Migración `20270111120000`. Decidido (J4): una versión nueva no pide volver a firmar sola; **la admin
lo pide al subir una versión corregida**. Una versión no cambia nunca, así que se decide al subirla.

- **Pedirlo:** al subir, «Pedir que vuelvan a firmar». Solo se ofrece si ese documento y ese curso ya
  tienen una versión: en la primera no hay nada que volver a firmar, y la base tampoco lo deja
  (`sin_version_anterior`). La pantalla dice cuántos niños firmaron una versión anterior. Se manda
  siempre dicho: no pedirlo es `false`, no olvidarlo. La versión que lo pidió lleva su etiqueta en la
  lista de la admin, y el evento `version_subida` lo dice.
- **Qué firma vale** (`privado.documentos_del_nino`): una firma de ese documento y ese curso vale si
  su versión es la misma o posterior a la última que pidió volver a firmar. Si no, el niño vuelve a
  «por firmar» la vigente:
  - con la firma de antes a la vista (`firma_id`): la pantalla dice «el centro ha corregido… y pide
    volver a firmarlo», con la fecha de la firma anterior;
  - desde la subida de la versión que lo pidió. Quien nunca firmó cuenta desde la primera versión.
- **Dónde sale:** donde ya sale lo pendiente, porque todo lee esa función: el alta (y su puerta, que
  frena el cierre hasta volver a firmar), la ficha del niño y los dos inicios (4c).
- **Se firma la vigente:** ni la que se firmó antes ni una intermedia (`version_no_vigente`).
- **Una versión posterior que no lo pide** no deshace nada: la firma de la que lo pidió sigue
  valiendo.
- **Orden: aplicar antes de mergear.** La migración no rompe la app de antes (subir con cuatro
  argumentos es no pedirlo), y la app nueva manda el quinto.

### 4c · Firmar fuera del alta y lo pendiente en el inicio

Sin migración: la base del 4a ya lo tiene todo, y nada de firmar depende del alta
(`firmar_documento_centro` y `registrar_firma_documento_presencial` piden una matrícula viva, no una
pendiente). Lo que faltaba era dónde.

- **Dónde se firma:** en la ficha del niño, con la misma pieza que en el alta
  (`DocumentosParaFirmar`, que sale de `alta/` a `documentos-centro/` con nombres que no dicen «alta»,
  y su PDF en `/{locale}/documento-centro/{niño}/{versión}`). La familia, en `/family/nino/{id}`,
  solo el tutor legal (el autorizado ni los lee, 4a). La Dirección, en la pestaña Documentación de
  su ficha del niño, con el modo que decide el servidor con la regla de siempre
  (`modoFirmaDocumento`: con vínculo, con el dedo; sin él, en papel).
- **Qué se reclama:** lo obligatorio por firmar, con la misma regla que no deja cerrar el alta
  (`laFamiliaLoDebe` llama a `frenaElAlta`). Un opcional sale en la lista del niño, pero no en un
  aviso: una familia que decide no firmarlo lo vería para siempre.
- **El inicio de la familia:** una línea por hijo con algo debido, que lleva a su ficha. Los hijos
  con el alta en curso no: el alta ya se lo pide.
- **El inicio de Dirección**, sin buscarlo (`documentos_firma_centro`):
  - **por firmar**, de la familia: por documento y curso, cuántos niños y desde cuándo el que más
    lleva, y desplegada la lista de niños, cada uno a la pestaña Documentación de su ficha;
  - **sin subir**, del centro, aparte y dicho como lo que es: «el centro no lo ha subido; lo
    necesitan N niños». El enlace para subirlo, solo a la admin (la pantalla de documentos es suya,
    J1); la directora ve la línea sin el enlace.
- **Una lectura que falla se dice** («no hemos podido comprobar…»), en los dos inicios y en la ficha.
  Callar diría «no hay nada que firmar».

### 4a · La base

Migración `20270103120000_feat_firmar_documentos_centro`. Sin pantalla.

- **Lo que le toca a cada niño** (`privado.documentos_del_nino`): por cada documento no retirado de
  su centro, en uno de curso una fila por cada curso no cerrado de sus matrículas vivas (Lucía, en el
  curso activo y en el planificado, tiene dos presupuestos), y en uno que no es de curso, una. Cada
  fila con su estado:

  | Estado            | Qué es                                                            | De quién es      |
  | ----------------- | ----------------------------------------------------------------- | ---------------- |
  | `falta_documento` | No hay versión para ese curso: no hay nada que firmar             | Del centro (P-6) |
  | `por_firmar`      | La versión existe y no hay firma de ese documento y curso         | De la familia    |
  | `firmado`         | Hay una firma de ese documento y curso, de cualquier versión (J4) | —                |

  Desde el 4d, una firma vale salvo que una versión posterior a la firmada pidiera volver a firmar.

  `por_firmar` lleva `disponible_desde`: la primera versión subida de ese documento y curso, o la
  entrada del niño si fue después. Un documento subido hoy dice «desde hoy». Un niño sin matrícula
  viva no tiene nada que firmar.

- **Quién lo lee:** por niño, sus tutores legales y la Dirección de su centro
  (`documentos_firma_nino`); el centro entero, solo lo pendiente, la Dirección
  (`documentos_firma_centro`, para el inicio del 4c). El autorizado y la profe, no.
- **Firmar con el dedo** (`firmar_documento_centro`): el tutor legal, solo la versión vigente que le
  toca y está por firmar. Basta uno (J3): el segundo recibe `ya_firmado`. La IP y el navegador los
  pone la app de la petición, como en las firmas de autorizaciones.
- **En persona** (`registrar_firma_documento_presencial`): la Dirección del centro, sin trazo y con
  rol `admin`; el superusuario no, como el mandato presencial.
- **El PDF** (`ruta_version_documento_nino`): la ruta de la versión que le toca o que ya firmó, para
  que la app la sirva con un enlace firmado.
- **Lo que no va aquí:** la puerta de los documentos en el cierre del alta va en el 4b, con la
  pantalla de firmar. Con ella aquí, un documento subido desde la pantalla del 3c (ya desplegada)
  dejaría todas las altas sin poder cerrarse y sin sitio donde firmar.

## Fase 5: campos del niño

Lo que pide la ficha de solicitud de plaza de ANAIA (curso 2026/2027) y la app no tenía. Medido el
2026-11-07 contra el texto de la ficha (llegó pegado el 2026-10-29, con la comparación de ese día) y
contra `main` 5bda873: las columnas de `ninos` eran las mismas que el 29-10. Faltaban el lugar de
nacimiento, el DNI, los hermanos, la provincia, las observaciones de la familia y «¿cómo nos has
conocido?», y los dos apellidos por separado. Nacionalidad y fecha de nacimiento ya estaban. El SIP
es la Fase 7; la media pensión, la 8; el número de matrícula no se construye (D13); los tutores, la 6.

### Decisiones (2026-11-07)

- **P5-1 · Dos apellidos**, primero y segundo, también en el prospecto de la lista de espera: la
  Dirección escribe dos casillas. Nadie parte unos apellidos, ni por el primer espacio ni de ninguna
  forma: «de la Fuente Martín» no tiene una partición que se pueda adivinar, y una mal hecha no se
  distingue luego de un apellido simple.
- **P5-2 · La provincia** se añade, opcional, junto a la ciudad.
- **P5-3 · No hay teléfono del niño.** Los teléfonos son de los tutores (Fase 6), y el de emergencia
  está en la ficha médica.
- **P5-4 · Observaciones de la familia**, con el aviso de que los datos de salud van en la ficha
  médica. Se borran con el niño.
- **P5-5 · «¿Cómo nos has conocido?»**: lista cerrada (internet, redes sociales, recomendación de otra
  familia, pasé por delante) con «otro» y su texto. Solo a las familias nuevas en el centro: al
  segundo hijo no se le pregunta.
- **P5-6 · Hermanos**: el total cuenta al niño, y el lugar que ocupa va de 1 (el mayor) al total.
  Lucía, con Pablo mayor y Ana menor: 3 hermanos, lugar 2. `tiene_hermanos_en_centro` (datos
  pedagógicos) se queda: es otra pregunta.
- **P5-7 · Campos fijos.** La configuración por centro (oculto, opcional u obligatorio) se hace cuando
  exista el segundo centro. Coste aceptado: entonces se vuelven a tocar el alta y las fichas.
- **P5-8 · Lo obligatorio para cerrar el alta:** lugar de nacimiento, nacionalidad (antes opcional) y
  hermanos. Opcionales: DNI del alumno, «¿cómo nos has conocido?», provincia y observaciones.
- **Lo que se tomó por defecto:** nada es retroactivo (los niños con el alta ya validada no se
  bloquean); el DNI del niño va en claro, como el SIP (D7), y se borra con el niño; se aceptan DNI y
  NIE, con la letra comprobada.

### 5a · La base

Migración `20270112120000`, sin pantalla (la pone la 5b).

- **Los apellidos, derivados por la base.** `ninos.apellidos` y `lista_espera.apellidos_nino` pasan a
  ser columnas generadas de `primer_apellido`/`segundo_apellido` y
  `primer_apellido_nino`/`segundo_apellido_nino`: lo que la base puede derivar, no lo acepta del
  cliente (#507, ver `rls-policies.md`, «Rutas e identificadores del cliente: se validan en la BD
  contra la fila»). Tres consecuencias:
  - los que solo **leen** el nombre (102 ficheros de la app, el concepto del adeudo SEPA, las listas,
    los avisos, el export y cinco funciones) no se tocan: siguen recibiendo «García López»;
  - escribir `apellidos` pasa a ser un **error** para todos, también para la Dirección y el servicio
    (428C9). Un escritor que se escape lo caza el CI, y el compilador: en los tipos es `never`;
  - el concepto del adeudo, el PDF del mandato y las listas no tuvieron que partir nada: ninguno lo
    hacía.
- **La conversión**, niño a niño y prospecto a prospecto, con su valor escrito en la migración y una
  guarda que comprueba que cada uno sigue teniendo exactamente ese valor. Los 4 niños y los 5
  prospectos de producción son de una sola palabra: van enteros al primer apellido. Una fila que no
  esté en la lista, o que haya cambiado, **para** la migración, y se pregunta.
- **Los campos nuevos de `ninos`:** `lugar_nacimiento`, `dni` (normalizado; CHECK con la letra,
  `privado.dni_nie_valido`), `hermanos_total` y `hermanos_lugar` (juntos, 1 ≤ lugar ≤ total ≤ 20),
  `direccion_provincia`, `observaciones_familia` y `como_nos_conocio` con `como_nos_conocio_otro`.
  Todos opcionales en la base: lo obligatorio para cerrar el alta va en la 5b, que es la que los
  pregunta. Los CHECK escriben el `IS NOT NULL` a la vista: un CHECK que da NULL deja pasar la fila,
  y el ensayo lo midió («otro» sin texto entraba).
- **Quién los escribe:** la tutora legal por `actualizar_identidad_nino_tutor` (firma nueva: los dos
  apellidos en pareja y los campos nuevos; NULL deja lo que hay y vacío lo borra, como el setter
  médico); la provincia, con la dirección, por `actualizar_familia_nino`; los dos apellidos del
  prospecto, por `crear_o_anadir_a_familia` (firma nueva). La Dirección sigue escribiendo la ficha
  directamente (`ninos_admin_all`), con los mismos CHECK.
- **La purga** los borra (`privado.purgar_nino`) y la redacción de `audit_log` los conoce
  (`_claves_pii_nino`, también los dos del prospecto). `purgar_sujeto_db` no escribe `apellidos` y no
  se toca (su `k_nino` no se usa en el cuerpo); va en la guarda.
- **El export** entrega los campos nuevos de la ficha del niño. Del prospecto entrega `apellidos_nino`,
  que es los dos unidos.
- **ORDEN: aplicar y mergear seguidos.** Con la migración aplicada, la app de antes no puede escribir
  los apellidos, y la nueva no funciona sin la migración. No hay orden sin ventana que no adivine.
- Medido en producción el 2026-11-07 (ensayo terminado en RAISE, LF y CRLF idénticos, sobre el alta
  pendiente de CEI Ejemplo y el niño validado).
- Test: `src/test/rls/campos-nino-base.rls.test.ts`.

**Lo que queda para la 5b:** las pantallas (el alta, las dos fichas, el prospecto ya lleva sus dos
casillas desde la 5a), lo obligatorio al cerrar el alta (la app y `marcar_matricula_lista`), la
pregunta de «cómo nos has conocido» solo a familias nuevas, sus valores traducidos en el export y la
provincia en la cola de cambios.

**Cerrado el 2026-11-08** («La puerta de identidad», abajo): con el alta validada,
`actualizar_identidad_nino_tutor` dejaba a la tutora legal cambiar la identidad de su hijo sin pasar
por la cola.

### La puerta de identidad (entre la 5a y la 5b)

**Decisiones (2026-11-07 y 2026-11-08).** PR propio, detrás de la 5a y antes de la 5b: la 5b no se
construye encima de una puerta que se va a cerrar.

- **Los ocho campos que identifican al niño van a la cola**: nombre, los dos apellidos, fecha y lugar
  de nacimiento, sexo, nacionalidad y DNI. Los otros seis siguen directos: idioma, hermanos (total y
  lugar), observaciones y cómo nos conoció. Corregir el número de hermanos no necesita a Dirección;
  cambiar el nombre o el DNI, sí. Meter los catorce haría de la cola un trámite que se aprueba sin
  mirar, y una cola que se aprueba sin mirar no protege nada.
  > El 2026-11-20 Jose confirmó esta decisión junto a su regla general («nada cambia sin validación»):
  > la regla vale para lo que es **prueba de algo**, la documentación y las firmas; estos campos no lo
  > son y siguen directos. Las dos, juntas, en «Después de validar, nada cambia sin validación».
- **Solo se encola lo que cambia** respecto a lo guardado, también en el domicilio y en los datos del
  tutor. Hasta ahora, con el alta validada, guardar el paso del menor encolaba un cambio de domicilio
  cada vez, aunque no se hubiera tocado nada (en producción, el 2026-11-08, la cola tenía 0 entradas:
  no había nada que limpiar).
- **La cola enseña antes → después de cada campo, en todas las entradas**: si unas enseñaran los
  valores y otras solo el nombre del campo, se aprendería a aprobar las segundas sin mirar. Sustituye
  a «el valor propuesto no se muestra; la dirección revisa el dato real en la ficha».
- **El aviso de la pantalla dice qué va a la cola y qué se guarda al momento**, y el mensaje de
  después de guardar, qué pasó con cada parte. El de antes decía que los datos sensibles iban a
  Dirección mientras la identidad se guardaba directa.

**En la base** (`20270113120000`): con el alta validada, `actualizar_identidad_nino_tutor` rechaza
(42501, HINT `cola_validacion`) un CAMBIO en cualquiera de los ocho; mandar el mismo valor no es un
cambio, con las mismas expresiones que el UPDATE (el DNI sin espacios, puntos ni guiones). Es el
respaldo: la app encola antes de llamar. La entrada de identidad lleva el DNI en el payload: la
auditoría no lo copia y la purga del niño la borra (lo comprueba la guarda posterior).

**Antes:** la tutora legal cambiaba la identidad de su hijo con el alta validada sin pasar por la
cola, cuando el domicilio sí iba a la cola (`actualizar_familia_nino`). Medido en el ensayo de la 5a,
antes y después, y en el de esta pieza.

- Medido en producción el 2026-11-08 (ensayo terminado en RAISE, LF y CRLF idénticos): antes, la
  puerta abierta; después, cada uno de los ocho da `cola_validacion`, los mismos ocho valores y el
  mismo DNI escrito de otra forma pasan, el idioma y los hermanos siguen directos, el niño sin validar
  y la Dirección no cambian, y la entrada con el DNI no deja copia del payload y la purga la borra.
- **ORDEN: da igual**, en el sentido de que ningún orden rompe nada: con la migración y la app de
  antes, un cambio de identidad con el alta validada falla con «no autorizado» sin escribir nada; la
  app nueva funciona con o sin la migración. Se hizo con el orden prudente (#518: mergear, esperar el
  despliegue, aplicar): aplicada el 2026-11-11 a las 09:10 UTC, comprobada en producción la puerta
  en la función y su fila en `schema_migrations`.
- Tests: `src/test/rls/campos-nino-puerta.rls.test.ts`, y los unit
  `src/features/cambios-pendientes/lib/__tests__/diff.test.ts`,
  `src/features/ninos/actions/__tests__/actualizar-nino-tutor.test.ts`,
  `src/features/cambios-pendientes/queries/__tests__/get-cola.test.ts` y
  `src/test/i18n/cola-antes-despues-keys.test.ts`.

### 5b · Las pantallas y lo obligatorio al cerrar el alta

**Decisiones (2026-11-10 y 2026-11-11).** Las de la fase (P5-1 a P5-8) y, al medir antes de construir:

- **La Dirección rellena la ficha del niño con su sesión, decidido en el servidor, sin pasar por la
  cola. Dirección no se valida a sí misma.** En el alta en papel («modo Dirección») el paso del menor
  guardaba la identidad con la función de la tutora, cuya puerta es `es_tutor_legal_de` en todas sus
  versiones: la Dirección recibía 42501 (medido en producción el 2026-11-08 y otra vez el 2026-11-11,
  con su control positivo y su control negativo; ver abajo). Con los obligatorios de la 5b, la
  Dirección no habría podido cerrar nunca un alta en papel, que es el camino de CEI Ejemplo cuando
  la familia llega con los papeles. `actualizarNinoTutor` pregunta en el servidor si quien guarda es
  Dirección del centro del niño (`esAdminDeCentroDeNino`, como `registrar-consentimiento-tutor`) y,
  si lo es, escribe la ficha directamente (`ninos_admin_all`, con los mismos CHECK), con la misma
  regla que la función aplica a la tutora (`parcheNinoDireccion`: NULL deja lo que hay, vacío borra).
  Una tutora no tiene ese camino: la RLS no la deja escribir la tabla (0 filas, sin error).
- **Qué ve el autorizado en la ficha de la familia** (decidido por el responsable el 2026-11-11, con la
  línea que ya había en esa pantalla: la identidad básica la ve cualquier vínculo, lo de gestión solo
  el tutor legal). El lugar de nacimiento es identidad y lo ven todos; el DNI, los hermanos, la
  provincia, las observaciones y «cómo nos has conocido», solo el tutor legal. El DNI no entra aunque
  identifique: quien recoge a un niño no necesita su número de documento, y es el dato que más daño
  hace suelto. Lo que no se enseña tampoco se lee (`leerCamposAltaFicha`).
- **El agujero de la base** (el autorizado leía la fila entera de `ninos` saltándose la pantalla):
  cerrado en su propia pieza, «El autorizado: lo que ve y lo que no», justo debajo.
- **«Familia nueva en el centro»** = ningún otro niño con su `familia_id`, vivo, de baja o archivado.
  Se cuenta con el servicio y solo sale un número (`esFamiliaNuevaEnCentro`): con la sesión, la tutora
  no ve a un hermano de baja y la Dirección no tiene vínculos, y las dos darían «nueva» sin serlo. Si
  la lectura falla no se pregunta. Si ya está contestada, se enseña para poder corregirla.

**En la base** (`20270114120000`): `marcar_matricula_lista`, con la matrícula pendiente, frena
(P0001, HINT `datos_nino_por_completar`) si falta el lugar de nacimiento, la nacionalidad o los
hermanos, o los apellidos o la fecha. Esos dos ya se exigían, pero **en silencio**: el UPDATE tocaba 0
filas, la función devolvía NULL y la app lo trataba como un cierre ya hecho. No es retroactivo: solo
mira al cerrar una pendiente (una reactivación crea una pendiente y pasa por el asistente: también se
le piden). Lo demás de la función no cambia.

**En la app:**

- El paso del menor pregunta lugar de nacimiento, DNI o NIE (opcional, con la letra comprobada),
  hermanos (total y lugar), provincia, observaciones (con el aviso de que lo médico va en la ficha
  médica) y, a las familias nuevas, «¿cómo nos has conocido?». Obligatorios marcados: lugar,
  nacionalidad y hermanos. _(Desde el 2026-12-21, los hermanos, las observaciones y «cómo nos has
  conocido» van en la pantalla «Familia»: `fallos-leidos-c/decisiones/2026-12-21-el-orden-de-las-pantallas-del-alta.md`.)_
- Con el alta validada, el lugar de nacimiento y el DNI van a la cola (puerta de identidad); los
  hermanos, las observaciones y «cómo nos conoció», directos.
- La provincia viaja con el domicilio (`actualizarNinoFamilia`); en la cola, el parche de domicilio
  es `strict` desde aquí: sin eso, una clave que no estaba en el esquema (la provincia lo estuvo hasta
  ahora) se descartaba en silencio al aprobar.
- `finalizarAlta` exige los mismos cinco datos (bloque «identidad») y traduce el HINT nuevo a lo que
  falta.
- La exportación traduce los cinco códigos de «cómo nos conoció»: cuatro salían en castellano en en y
  va. Un test lee los códigos del CHECK de la base, del enum de la app, del diccionario del export y
  de los mensajes.
- La ficha de Dirección enseña los campos nuevos, solo lectura; la de la familia, por quién mira (arriba).
- `PasoIdentidad.tsx` se quita: nadie lo pintaba. El #518 le cambió el mensaje de después de
  guardar, y ese mismo arreglo está en `PasoMenor`, que es el que se pinta (con sus tests): no había
  nada del #518 que viviera solo en el componente muerto. Otros tres componentes muertos, de mayo
  (`CalendarioCentroReadOnly`, `BrandedLoading`, `LoadingSkeleton`), van aparte.

- Medido en producción el 2026-11-11 (sonda sin migración y ensayo LF y CRLF, terminados en RAISE):
  la Dirección recibe 42501 de la función de la tutora (control positivo: la tutora pasa) y escribe
  directo con su sesión (los CHECK le valen: el DNI con la letra mala, 23514); la tutora, por ese
  camino, 0 filas. Antes de la migración, el niño sin los datos nuevos cerraba y sin apellidos daba
  NULL en silencio; después, cada uno de los cinco, quitado solo, frena con su motivo, completo
  cierra, la Dirección rellena y cierra, el niño validado no se toca, y el acuse médico sigue
  frenando antes.
- **ORDEN: mergear, esperar el despliegue, aplicar.** Con la migración aplicada y la app de antes,
  que no pregunta lugar ni hermanos, nadie podría cerrar un alta.
- Tests: `src/test/rls/alta-exige-datos-nino.rls.test.ts`, y los unit
  `src/features/ninos/actions/__tests__/actualizar-nino-tutor.test.ts`,
  `src/features/ninos/lib/__tests__/parche-nino.test.ts`,
  `src/features/alta/actions/__tests__/finalizar-alta.test.ts`,
  `src/features/alta/components/__tests__/PasoMenor.campos-5b.test.tsx` y
  `src/test/i18n/como-nos-conocio-codigos.test.ts`.

### El autorizado: lo que ve y lo que no (entre la 5b y la fase 6)

Migraciones `20270115120000_feat_lecturas_por_funcion` (las funciones; solo añade, va en su PR y se
aplica antes) y `20270115130000_fix_autorizado_lee_solo_lo_suyo` (el cierre). Decisiones del responsable del
2026-11-11.

**Medido abierto antes de tocar nada** (2026-11-11). En producción, con un ensayo terminado en RAISE,
un vínculo de autorizado con todos los permisos a falso simulado dentro y una fila marcada de cada
cosa (en producción ese día no había ningún autorizado, ni firmas, ni recogidas, ni medicación
administrada, ni fotos de DNI): el autorizado leía la fila entera del niño (`notas_admin`, DNI,
observaciones), la firma del tutor legal con su trazo, su IP, su navegador y el DNI de la persona
autorizada, la recogida que creó el tutor legal, la medicación administrada sin permiso médico y la
foto del DNI de recogida (por `storage.objects`; no por la API de Storage, que pasa por la misma
política). En la base efímera del CI, con el `GET` real de `/export/nino/[id]`: el autorizado
exportaba al niño con la nota y el DNI, y descargaba el libro de familia con el enlace que firma el
servicio, aunque su sesión no puede abrir ese bucket. Con el mismo montaje, `/export/usuario/[id]` le
daba 404 (no lee la fila del tutor en `usuarios`), y los DNI de los tutores y de la recogida no
entran en la exportación del niño: van en la del usuario. La causa: las políticas eran `es_tutor_de`
(cualquier vínculo vivo) sin mirar ningún permiso, y `ninos` no tenía permisos por columna.

**Lo que ve cada uno:**

- **`ninos`**: la identidad (nombre, apellidos, fecha, sexo, nacionalidad, lugar de nacimiento,
  idioma, foto…) la sigue leyendo la sesión de cualquiera con acceso al niño. Las 14 de gestión —las
  notas de Dirección, el DNI, las observaciones, la dirección con la provincia, el estado civil, el
  libro de familia, los hermanos y «cómo nos conoció»— solo la Dirección y el tutor legal, por
  `ficha_gestion_ninos`. **La profe tampoco**: que la fila le llegara entera no fue una decisión, era
  la forma de la puerta (las notas, además, «no se comparten con nadie nunca, es como si escribe notas
  en una agenda personal»). Ninguna pantalla de la profe las pedía; su exportación adelgaza.
- **Firmas de autorización (opción b)**: la fila se sigue viendo —quién firmó, qué decidió y cuándo,
  el estado de una autorización—, pero el trazo, la IP, el navegador, el nombre tecleado, el
  comentario y `datos` salen por `contenido_firmas`: quien firmó, el tutor legal, la profe del niño y
  la Dirección. El autorizado, de las firmas de otros, no. El trazo de una firma se copia.
- **Autorizaciones de ámbito niño**: el autorizado ve las suyas (las que creó o firmó: necesita saber
  a qué se ha comprometido) y no las de otros; las de medicación, con `puede_ver_info_medica`.
- **Medicación administrada**: con `puede_ver_info_medica`, como la ficha médica (y la Dirección y la
  profe, como antes). Un dato de salud con permiso y otro sin ninguno era incoherente.
- **Fotos del DNI de recogida**: el tutor legal, o quien subió el fichero (`owner_id`).
  _(**CORREGIDA el 2026-11-20** por el responsable, regla 12: «en el PR del autorizado cerré las
  fotos de DNI de recogida al tutor legal y a quien la subió, y dejé fuera a la profe. Estaba mal: es
  ella la que entrega al niño en la puerta y tiene que poder comprobar que quien se lo lleva es quien
  dice ser.» Alcance justo: **la profe del aula del niño y Dirección ven la foto del DNI de las
  personas autorizadas a recoger a los niños de su aula. «Ni cualquier profe del centro, ni el
  autorizado, ni el otro tutor más de lo que ya ve.»** Antes de abrirlo se mide qué ve hoy la profe de
  verdad. Va con la decisión del 7, opción B, en «Después de validar, nada cambia sin validación».)_
  _(**RETIRADA el mismo 2026-11-20: decisión de Jose. CUALQUIER PROFE DEL CENTRO VE LA FOTO DEL DNI
  DE QUIEN RECOGE, A PROPÓSITO.** Su frase: «puede que la profe titular no sea la que entrega a los
  niños». El motivo: en una escuela infantil la salida la hace quien está en ese momento, así que
  cualquier profe del centro necesita poder ver la foto del DNI de quien recoge, no solo la del aula
  del niño. Medido ese día (ensayo en producción terminado en RAISE,
  `~/nido-logs/12/medida/ve/`): la política de staff `recogida_adjuntos_select`
  (`es_admin` o `es_profe_en_centro` de la carpeta del centro) ya deja leer y listar las fotos a
  toda profe del centro, también a una sin aula; el cierre del 2026-11-12 solo tocó la del lado del
  tutor. **No es un agujero: no se estrecha.** Quien mida y vea «cualquier profe del centro lee las
  fotos de DNI de recogida de todos los niños» está viendo esta decisión; cerrarla rompe la salida
  del centro. La política lleva un `COMMENT ON POLICY` que dice lo mismo.)_
- **La exportación del niño** (art. 15): la Dirección, la profe del niño (sin lo de gestión) y el
  tutor legal (`puede_exportar_nino`). El autorizado recibe 404.
- **El alta** (`/alta/[ninoId]`): el autorizado va a su inicio. El alta es del tutor legal.

**El radio**, medido antes de construir: 12 ficheros de la app leían columnas de gestión de `ninos`
(un escáner que se autocomprueba con 9 casos, y a mano los que las nombran por variable) y 5 leían
`datos` de las firmas. En la base, ninguna función de invocador ni política lee esas columnas. Las
dos listas de la app (`COLUMNAS_GESTION_NINO`, `COLUMNAS_CONTENIDO_FIRMA`) se comparan en un test con
las de la migración. Cada columna nueva de `ninos` o de `firmas_autorizacion` necesita su
`GRANT SELECT (columna)` o su sitio en la función.

**ORDEN: mergear la primera → aplicarla → mergear la segunda con la app → esperar el despliegue →
aplicar la segunda.** En una sola migración no había orden sin ventana rota: la app de antes lee las
columnas cerradas con la sesión (la migración antes la rompe), y la app nueva llama a las funciones
nuevas en 16 sitios (antes que la migración, la exportación fallaba para todos, la profe no podía
registrar la medicación y el formulario del alta abría vacío). Partida, la primera solo añade: la app
de antes no la nota (medido: con ella sola en producción, todo lo que cierra la segunda sigue abierto)
y la nueva funciona con ella y la tabla abierta. La segunda exige en su guarda previa la primera
aplicada, con el md5 normalizado de cada función.

- Medido cerrado en producción (ensayo terminado en RAISE, LF y CRLF, 25 medidas), con los controles
  de las guardas: un `GRANT` de más, una política con `es_tutor_de` y un `EXECUTE` para `anon` las
  hacen saltar. Partida, el ensayo en serie (la primera y después la segunda, también la primera en
  CRLF y la segunda en LF) da las mismas 25; la primera sola deja todo abierto; y la guarda previa de
  la segunda salta sin la primera, con un cuerpo cambiado y con `EXECUTE` para `anon`.
- Tests: `src/test/rls/lecturas-por-funcion.rls.test.ts` (la primera),
  `src/test/rls/autorizado-lee-solo-lo-suyo.rls.test.ts`,
  `src/test/i18n/columnas-cerradas-migracion.test.ts` y los unit de `entrada-alta` y
  `campos-ficha-familia`.
- Las tablas de gravedad media y baja (`firmas_documentos_centro`, `acuses_alta`, `matriculas`,
  `confirmaciones_evento`) van en el PR siguiente, medidas abiertas antes igual.

#### Una lectura que falla no se lee como «no hay» (2026-11-11 y 2026-11-12)

Pasar lecturas a funciones abre una pregunta en cada sitio: ¿qué hace la pantalla si la lectura
falla? Donde la respuesta era «como si no hubiera nada», se cambia. **El formulario no guarda lo que
no pudo leer.**

- **El detalle de una autorización** (`getAutorizacionDetalle`): si fallan las firmas o su contenido,
  error. Antes salía sin firmas: una recogida «sin nadie autorizado».
- **La documentación del alta** (`getAltaDocumentacion`): `libroLeido`; la pestaña dice que no se
  pudo leer en vez de «—».
- **La ficha del niño en el alta**: sin la fila o sin la ficha de gestión, la página no pinta el
  asistente. Medido antes: «Guardar» del paso del menor dejaba a null el DNI, las observaciones, la
  dirección y «cómo nos conoció», con el aviso de guardado.
- **La ficha médica en el alta** (`leerInfoMedicaParaEditar`): si no se lee —falla, o se le niega al
  tutor sin `puede_ver_info_medica`—, los dos pasos médicos (uno solo desde el 2026-12-21) lo dicen y
  no guardan; se pueden omitir,
  y el acuse sigue. Medido antes: guardar sin tocar no pisaba (`null` no toca), pero lo tecleado
  sustituía lo guardado y lo borrado lo vaciaba, sobre algo que nadie había visto, con el aviso de
  guardado. El camino sin fallo simulado es el tutor legal sin el permiso: la escritura del tutor solo
  mira `es_tutor_legal_de`. En producción, el 2026-11-12, los 6 vínculos de tutor legal tienen el
  permiso. La ausencia legítima (sin ficha) llega como 0 filas sin error, y entonces se escribe.
- El resto del patrón en la app (el censo: 454 sitios) va aparte.
- Tests: `alta-no-pisa-lo-que-no-leyo.rls.test.ts`, `alta-no-pisa-ficha-medica.rls.test.ts` y el
  bloque «una lectura que falla no se lee como «no hay»» de `autorizado-lee-solo-lo-suyo.rls.test.ts`;
  cada uno afirma la fila guardada, no cómo se evita, con su control sin fallo.

#### Las cuatro de gravedad media y baja (decidido el 2026-11-12; escrito el 2026-11-16)

La 5 dejó escrito que `firmas_documentos_centro`, `acuses_alta`, `matriculas` y
`confirmaciones_evento` iban «en el PR siguiente». Ese PR no se hizo, y la decisión sobre las
confirmaciones vivió cuatro días solo en una conversación. **Una decisión que no está escrita donde
viven las decisiones no existe**: por eso va aquí, con sus palabras.

- **Confirmaciones de eventos: solo los padres.** La pregunta, en el prompt del responsable del
  2026-11-12 («¿una persona autorizada puede confirmar la asistencia del niño a un evento del
  centro?»), con lo que se decidía: «El autorizado no confirma y no lee las confirmaciones. Cierras
  lectura y escritura. Una excursión saca al niño del centro y eso lo decide quien tiene la patria
  potestad, no quien solo puede recogerlo a la salida.» **La decisión, de Jose, 2026-11-13**,
  literal: «solo confirman los padres» (fuente: el responsable, 2026-11-16; el mensaje de Jose no está
  en las conversaciones guardadas). El calendario del autorizado se queda para **ver** los eventos,
  que los necesita si va a recogerlo. Sustituye a la ADR-0038 donde decía «cualquier tutor del niño
  confirma por él».
- **Firmas de los documentos del centro**: el criterio de las firmas de autorización (opción b): la
  fila se ve —quién firmó, en calidad de qué y cuándo—; el trazo, la IP, el navegador y el nombre
  tecleado, solo por función, para quien firmó, el tutor legal y la Dirección. La profe no: la tabla
  ya no se la dejaba leer (3b), y la función no amplía a nadie lo que la política da. En dos
  migraciones: la primera añade la función y la app la usa; la segunda, después del despliegue,
  quita el permiso de esas columnas.
- **Acuses del alta: el tutor legal y la Dirección.** Decisión del responsable del 2026-11-16: «El
  acuse del alta es el registro de lo que la familia recibió y aceptó, y el autorizado no pinta nada
  ahí.» (No había decisión explícita antes: «el alta es del tutor legal», del 2026-11-11, era sobre la
  ruta `/alta`.)
- **Matrículas: la tabla se queda abierta; la puerta de `/family` se arregla.** Las dos
  instrucciones valen, porque hablaban de cosas distintas (el responsable, 2026-11-16). La del
  2026-11-12 («MATRÍCULAS: NO LA DEJES ABIERTA… la puerta de /family no lee la tabla con la sesión,
  pregunta por función») miraba la **puerta**: `/family` lee con la sesión y convierte el fallo en
  `[]`, uno de los 454 del censo. Lo medido el 2026-11-16 —el inicio del autorizado lee con su sesión
  el **aula** del niño, no solo si tiene matrícula (`get-ninos-de-familia`)— deja la **tabla**
  abierta: el autorizado la necesita y lo sensible (`motivo_baja`) ya está cerrado por columna. Lo que
  sigue vivo de la del 12: **un fallo de lectura no se lee como «no tiene matrícula»**. Antes de
  arreglarlo se mide el bucle `/family` ↔ `/alta`, que hasta hoy está leído, no medido.
  - **El bucle, medido (2026-11-16): no existe.** Lo leído el 2026-11-12 era falso: la puerta
    (`estadoAltaFamilia`) filtra a los vínculos `tutor_legal_*` **antes** de leer `matriculas`, y
    `/alta` manda al autorizado a su inicio antes de leer nada. Con el filtro quitado (mutación), dos
    tests de `gate-familia.test.ts` se ponen rojos, los dos predichos: el autorizado no llega a la
    lectura por ningún camino.
  - **La puerta, arreglada** (sin migración): si la lectura de matrículas falla, `estadoAltaFamilia`
    lanza en vez de devolver «sin alta» (el tutor con un hijo en alta caía en el panel en vez del
    asistente). Lo recoge la página de error general (tres idiomas, «reintentar», Sentry). Test: el
    caso nuevo de `gate-familia.test.ts`, rojo sin el arreglo («promise resolved … instead of
    rejecting») y verde con él.

**Construido** (2026-11-17), en dos migraciones con la app en medio, como la 5:

- **La primera** (`20270125120000`, #533): `contenido_firmas_documentos`. Solo añade. Aplicada el
  2026-11-17 (md5 del fichero `62eb3cd6…`, verificado en producción en solo lectura: la versión en
  el registro, la función con el cuerpo del fichero y el trazo todavía abierto).
- **La segunda** (`20270125130000`, con la app; se aplica **después del despliegue**): la sesión deja
  de leer de `firmas_documentos_centro` el trazo, la IP, el navegador y el nombre tecleado (la
  exportación del niño y la del usuario los piden a la función); `confirmaciones_evento` y
  `acuses_alta` pasan de `es_tutor_de` a `es_tutor_legal_de`. En la app, el calendario de la familia
  enseña y deja confirmar solo a los niños de los que quien mira es tutor legal; al autorizado que
  solo lo es no le sale el bloque de confirmaciones, y el evento sí. En producción hoy: 0
  confirmaciones y 0 vínculos de autorizado (2026-11-17), así que el cierre no deja ninguna fila sin
  dueño.

**Medido abierto otra vez** (2026-11-16, ensayo en producción terminado en RAISE, las predicciones
escritas antes; 21 de 21): un autorizado con todos los permisos a falso lee la fila de las cuatro,
y en `firmas_documentos_centro` el trazo, la IP, el navegador y el nombre del tutor legal que firmó.
El mismo usuario sin vínculo no lee nada y el tutor legal (control positivo) lo lee todo;
`matriculas.motivo_baja` ya estaba cerrada por columna para todas las familias. Lo mismo que el
2026-11-12: nada cambió en seis fases.

## Fase 6: campos de tutores

### Decisiones (2026-11-12 y 2026-11-13)

- **Lo que se pide de cada tutor.** Teléfono (D14), fecha de nacimiento (D15), número del DNI y,
  si hay segundo tutor, el PDF de su DNI (D12): obligatorios para cerrar el alta, para los dos
  tutores, también si solo hay uno. Dirección de los dos: calle, código postal y ciudad sí; el
  número no («s/n»). Estudios y empresa, voluntarios y marcados así en pantalla. El email y el
  nombre del segundo tutor, obligatorios. «No hay segundo tutor» sigue siendo un clic, sin motivo.
  El teléfono que dejó en la lista de espera rellena el del tutor 1, editable.
- **Validaciones que no dejan fuera a una familia real.** Teléfono internacional (de 6 a 15 cifras,
  con o sin +; uno español sin prefijo también). Número del DNI: cualquier documento de 1 a 40
  caracteres, y la letra solo se comprueba cuando tiene forma de DNI o NIE (como el titular del
  mandato SEPA). Fecha de nacimiento en el pasado y de hace menos de 120 años, **sin mayoría de
  edad**: un padre o una madre menor existe.
- **UNA REGLA.** Mientras el tutor 2 no tiene cuenta, sus datos los gestiona el tutor 1: los escribe
  y los lee (teléfono, fecha de nacimiento, número y foto del DNI). En cuanto acepta la invitación
  y tiene cuenta, el tutor 1 deja de ver todo eso salvo el teléfono, y cada tutor ve los suyos. El
  bucket `dni-tutores` se cierra con la misma regla.
- **Quién ve qué.** El teléfono: la Dirección, los dos tutores y la profe del aula del niño. La
  fecha de nacimiento, el número del DNI, los estudios y la empresa: la Dirección y el propio tutor
  (y el tutor 1 mientras el 2 no tiene cuenta). El autorizado, nada. Una pantalla que no puede leer
  un dato lo dice y no ofrece guardar: nunca un formulario en blanco.
- **La cola de cambios, en la base y por familia** (2026-11-13). Con el alta validada, cualquier
  cambio de un tutor en sus datos va a la cola que aprueba la Dirección: los cinco nuevos igual que
  el nombre, el email, la dirección y el DNI. La Dirección escribe siempre.
- **La profe ve el teléfono** con el botón «Llamar a la familia», junto a «Escribir a la familia» en
  la tarjeta de cada niño de su aula. Los teléfonos se leen al pulsar, no con la lista.
- **El export art. 15** lleva los cinco datos a la fila de su tutor. Los del tutor 2 sin cuenta no van
  en el export del tutor 1: son del tutor 2, y si los pide se los da la Dirección (sujeto `tutor`).
- **Nada es retroactivo.** La Dirección puede rellenar los campos, y el alta en papel cumple lo mismo.
  La base exige los datos de los tutores al cerrar el alta (`marcar_matricula_lista`); los documentos
  y la imagen, en el punto 3.
- **D3 sustituida en la parte del DNI** (ver `alta-tutor-driven.md`). El abogado revisa en F11-B la
  base legal para exigir el DNI: D3 la apoyaba en el consentimiento (art. 7.4).

### Lo que se midió antes (producción, ensayos terminados en RAISE)

- **La tabla estaba abierta por columnas** (paso 1, `20270117120000`): una columna nueva la leían la
  Dirección y los dos tutores, cada uno la del otro. Ahora cada columna nueva nace cerrada.
- **La cola del tutor solo existía en la app.** Con el alta validada, un tutor escribía directo su
  dirección, el nombre del otro tutor aunque tuviera cuenta, el email del titular, y su ruta del DNI.
  La identidad del niño sí la paraba la base desde el 2026-11-08.
- **Por el alta de un hermano sin validar**, la app no encolaba: decidía por niño y los datos son de
  la familia.
- **El tutor 2 abría el PDF del DNI del tutor 1.**
- **La Dirección no podía exportar a un tutor sin cuenta** por ningún camino: no es un usuario, y el
  export del niño no lleva los tutores.

### 6 · La base (`20270118120000`)

- Las cinco columnas, sin `GRANT` a la sesión. CHECK del teléfono, del documento
  (`privado.documento_tutor_valido`), de la fecha (tope fijo; el de 120 años y el «pasado» los aplica
  la función) y del largo de estudios y empresa.
- La escritura del tutor, solo por `guardar_tutor` y `fijar_dni_tutor`: la regla
  (`privado.gestiona_tutor`) y la cola por familia (`privado.familia_alta_validada`, 42501 HINT
  `cola_validacion`). Las políticas de escritura del tutor se van; las de la Dirección se quedan.
- La lectura, por `tutores_de_familia` (con `ve_telefono` y `ve_personales`) y
  `telefonos_familia_de_nino`.
- `dni-tutores`: el tutor abre el PDF de una fila que gestiona, el que dejó en la cola mientras siga
  gestionando la fila, o el que acaba de subir mientras nadie lo apunta (la subida lo relee).
- `marcar_matricula_lista` frena con HINT `datos_tutor_por_completar` (`privado.tutor_completo`).
- La purga (`purgar_sujeto_db`, las dos ramas y su redacción en `audit_log`) y el export
  (`export_datos_sujeto`, más el sujeto `tutor`), regenerados desde su cuerpo vivo con guarda de md5.

## Fase 7: la tarjeta sanitaria

### Decisiones

- **D7 y D8 (2026-10-29), se construyen tal cual:** el número en claro en `ninos`, con los datos del
  niño y **no** en la ficha médica cifrada; la imagen en su propio bucket (`sip-ninos`), con el
  criterio de `dni-tutores`.
- **2026-11-13, del responsable (copiando el criterio del DNI y del teléfono de la fase 6):**
  - **El número es obligatorio para cerrar el alta**, y la base también lo exige. **Decisión de
    Jose, 2026-11-13**, justo después del mensaje de las 20:27 del responsable, literal: «SIP si es
    obligatorio en españa». El responsable la pasó en «NIDO · SIP · CORRECCIÓN DE JOSE»: obligatorio
    para cerrar el alta, la base también lo exige, la imagen sigue sin ser obligatoria, y se acepta
    cualquier tarjeta porque obligatorio es **tenerla**, no que sea valenciana. (Fuente: el
    responsable, 2026-11-16, que lo cita; el mensaje de Jose y ese prompt no están en las
    conversaciones guardadas. Se escribe aquí para que no vuelva a vivir solo en un prompt.)
    - _Sustituida el 2026-11-13 por la decisión de Jose de arriba_, una hora después de decirse: lo
      que había decidido el responsable a las 20:27, «NO es obligatorio para cerrar el alta. Un bebé
      de cuatro meses puede no tener SIP todavía». Se corrigió antes de construir nada.
  - **Cualquier tarjeta**: de otra comunidad, de una aseguradora privada o de una familia extranjera.
    La forma propia solo se valida cuando parece un SIP valenciano, como la letra del DNI en la fase
    6 (ver «Lo que no se construyó», abajo).
  - **La imagen** la suben la familia o Dirección, después del alta, y **no es obligatoria nunca**.
    Anverso y reverso en un PDF, como el DNI de los tutores.
  - **Quién la ve:** el número, la Dirección, el tutor legal y **la profe del aula** (puede ser ella
    quien lleve al niño al centro de salud); la imagen, no: con el número le basta. El autorizado,
    ni número ni imagen.
  - **Lo demás, como el DNI del niño:** un cambio con el alta validada pasa por la cola, sale en el
    export del art. 15, se purga con el niño, el autorizado no lo ve y no es retroactivo.
  - **Dirección ve quién está sin tarjeta.** Como no es retroactivo, las familias ya matriculadas no
    la tienen y alguien se la tiene que reclamar.
  - **El test de los buckets es más que D8.** D8 pedía comprobar que la purga alcanza los buckets
    nuevos; eso cubre el del SIP y deja el agujero abierto para el siguiente. El test compara la
    lista de la purga con los buckets **que existen**, y se pone rojo con uno que no esté.
- **Para el abogado, sin resolver:** si la Conselleria exige conservar el expediente más allá de la
  baja, eso afecta al expediente entero, no solo al SIP, y es la política de retención pendiente en
  F11-B. Mientras tanto, el SIP se purga con el niño.

### Lo que se midió antes (producción, 2026-11-13, solo lectura y ensayo terminado en RAISE)

- **No había SIP en ningún sitio:** ni columna (tampoco con otro nombre: `sanitari`, `tarjeta`,
  `cip`, `nuss`, `mutua`), ni bucket, ni función. Control: el mismo patrón con `dni` encuentra 3
  columnas y 5 funciones.
- **Un alta se cerraba sin tarjeta:** con los datos del niño, el titular completo y el acuse, la
  tutora y la Dirección cerraban el alta pendiente (id y matrícula en `lista`). Controles: sin acuse,
  42501; sin lugar de nacimiento, `datos_nino_por_completar`.
- **La purga borra los ficheros según una lista escrita a mano** (`FUENTES_ADJUNTOS`) y nada la
  comparaba con los buckets reales: un bucket nuevo sin añadir sobreviviría al olvido sin rojo.
- `ninos` va por columnas: una columna nueva nace cerrada para leer; el UPDATE de la sesión es de
  tabla y solo lo deja pasar `ninos_admin_all` (la Dirección).

### Lo que no se construyó: la forma del SIP valenciano

La tarjeta valenciana trae el «Nº de SIP» y un «DC: dígito de control» aparte
([Conselleria de Sanidad](https://www.san.gva.es/es/web/tarjeta-sanitaria/tarjeta-sanitaria-individual)),
y una fuente secundaria da 7 u 8 cifras para el código autonómico. **El cálculo del dígito de
control no está publicado** (buscado el 2026-11-13). Sin él no hay equivalente a la letra del DNI que
comprobar: validar la longitud dejaría fuera una tarjeta buena y no cazaría una mala. Se acepta la
forma que comparten todas (5 a 30 letras o cifras, sin espacios, puntos, guiones ni barras) y la
comprobación valenciana espera a tener la regla de una fuente oficial.

### 7 · La base, en dos migraciones

**`20270119120000` (aditiva; antes del despliegue):**

- `ninos.sip` (normalizado por `privado.sip_normalizado`; CHECK `ninos_sip_forma`) y
  `ninos.sip_documento_path` (el trigger de rutas la valida como la del libro), sin `GRANT` a la
  sesión.
- `actualizar_identidad_nino_tutor` recibe `p_sip` (último, con DEFAULT) y lo trata como el DNI: con
  el alta validada, un cambio → 42501 `cola_validacion`.
- `fijar_sip_documento_nino`: la imagen, del tutor legal o de la Dirección; con el alta validada, el
  tutor a la cola; la misma ruta no es un cambio.
- `sip_de_ninos`: el número a la Dirección, al tutor legal y a la profe del niño; la ruta, solo a los
  dos primeros (`ve_documento`). El autorizado no recibe filas.
- El bucket `sip-ninos` (privado, PDF, 10 MB) con las políticas de `libro-familia`.
- La cola: el CHECK de la ruta admite `ninos_sip_documento`.
- La purga: `privado.purgar_nino` borra las dos columnas y `_claves_pii_nino` las conoce.

**`20270119130000` (después del despliegue):** `marcar_matricula_lista` añade `sip IS NULL` al bloque
`datos_nino_por_completar`. No es retroactivo.

### Pantallas

- El paso del menor pide el número (obligatorio; «vale la de cualquier comunidad o la de una
  aseguradora»), y el cierre del alta y la vista de avance lo exigen («Datos del niño»).
- La ficha del niño (Dirección y familia): el número y la imagen, que se sube cuando se quiera.
- La profe: «Tarjeta sanitaria» en la tarjeta del niño del aula, junto a «Llamar a la familia» (se
  lee al pulsar).
- «Altas en proceso»: los matriculados sin tarjeta, para reclamarla.
- El catálogo de buckets (`catalogo-buckets.ts`): cada bucket que existe lo borra el olvido o está
  fuera con su motivo y quién lo borra.

## Fase 8: servicios en el alta

### Decisiones

- **2026-12-22, de Jose y del responsable (sustituye _Días sueltos_ en lo de abajo):** un servicio se
  contrata o no; si un día el niño se queda, se pasa lista y se cobra suelto. Vale para comedor,
  matinera y vespertina. La pantalla ofrece solo _No / Todos los meses_; un servicio con solo el
  diario no se pregunta; el aviso dice lo que cuesta ese día con el importe del centro; el cobro del
  día suelto sigue saliendo del parte. Medido: «días sueltos» no contrataba nada (0 filas en
  producción). `20270304120000`; decisión en
  `docs/specs/fallos-leidos-c/decisiones/2026-12-22-servicios-solo-se-contratan-todos-los-meses.md`.
- **La de partida (2026-10-29, arriba en «Servicios (media pensión)»):** una fila por servicio que el
  centro tenga en Cuotas, con _No / Todos los meses / Días sueltos_, como **petición** que la
  directora aplica al validar; la familia nunca escribe en la facturación.
- **2026-11-14, de Jose:**
  - **«Si el niño se queda a la hora de comer, come y se cobra. Punto.»** Sin avisos ni
    confirmaciones: el parte es la verdad. _No_ y _Días sueltos_ no cambian nada del cobro del día
    suelto; la respuesta de la familia es información para Dirección y la profe, no una puerta.
  - **La mensual empieza el mes siguiente, completo.** El mes en que el niño entra se cobra por días.
    Encaja con lo que hay sin prorrateo: el diario es automático para todos (#425) y quien tiene la
    mensual no paga esos días (#404).
  - **La fecha de incorporación** (opción B, con su caso: «yo puedo validar un alta en enero para el
    curso siguiente que empieza en septiembre»). Es un campo nuevo, lo pone Dirección al validar el
    alta y es **obligatorio para validar**: no se da por buena un alta sin saber qué día empieza a
    venir el niño.
  - **Gobierna la generación de recibos entera**, no solo los servicios: `generar_recibos_mes` no
    cobra **nada** (ni mensual, ni diario, ni escolaridad) de un mes anterior al de la incorporación.
    Añadir el campo y que solo lo respetara el comedor dejaría vivo, a propósito, el cobro de la
    escolaridad de un niño que no ha pisado el centro.
  - **Las matrículas ya activas** reciben como fecha la de su activación. Una sola regla, sin «si es
    NULL, cobra como antes».
  - La mensual empieza el día 1 del mes siguiente al de la incorporación; la fecha, en hora de Madrid.
- **2026-11-14, del responsable:**
  - Contestar cada fila es **obligatorio para cerrar el alta**, y lo exige también la base.
  - El alta **enseña el precio** de cada servicio, el del concepto.
  - Dirección ve la petición al validar y **puede corregirla antes de aplicarla**. No le bloquea la
    validación: queda avisada, como los documentos en P-6.
  - **Solo las opciones que el centro tiene creadas**: un servicio solo con mensual no ofrece el día
    suelto, y al revés. Un centro sin ningún concepto de servicio no ve el paso, como el SEPA sin CID.
  - Los **cambios después del alta**, por la cola. Una mensual nueva empieza el día 1 del mes
    siguiente a aplicarla; una que se quita termina el último día del mes en curso.
  - **La petición guarda el concepto**, no solo el servicio (un centro puede tener dos mensuales del
    mismo servicio).
  - La profe ve en su pase **quién tiene la mensual**.
  - La petición sale en el export del art. 15, se purga con el niño y no es retroactiva.
  - La familia nunca escribe en la facturación: **la petición es una tabla aparte**, no una
    asignación.
  - **Partida en dos PRs pegados**, los dos antes de la fase 9: 8a, la fecha y que la facturación la
    respete; 8b, la petición de servicios del alta.
- **Anotado, fuera de la fase 8:** el presupuesto firmado (fase 4) y los importes de los conceptos
  son dos datos sin relación que nada compara (ver `docs/follow-ups.md`).

### Lo que se midió antes (producción, 2026-11-14, solo lectura y ensayos terminados en RAISE)

- **La vigencia permite la regla de la mensual:** el motor y la regla de #404 miran la vigencia de
  cada asignación con solapamiento sobre el mes (`vigencia_desde <= último día`, `vigencia_hasta >=
día 1`). Con la mensual desde el 1 de abril, marzo cobra los días del parte y abril la mensual sin
  los días; sin vigencia, marzo cobra la mensual (el control). Una vigencia a mitad de mes cobra la
  mensual entera de ese mes: por eso siempre el día 1.
- **El día 1 del mes siguiente, en hora de Madrid:** en UTC, las 00:30 del día 1 (Madrid) caen en el
  mes anterior y las 00:30 del 1 de abril en marzo; las dos dan un mes equivocado.
- **No había ninguna fecha de comienzo:** `matriculas.fecha_alta` es `DEFAULT CURRENT_DATE` (el día
  en que se creó la matrícula) y `activada_at` es la validación.
- **Medido abierto, el cobro indebido:** con «Recalcular el mes» (proponer y generar), un niño
  validado hoy para septiembre de 2027 recibía en febrero y en agosto «Escolaridad 300 €» (y la beca
  automática del centro); con el parte, también el día de comedor. Con la matrícula pendiente (el
  control), nada. `generar_recibos_mes` solo, sin proponer, no cobraba nada porque el niño aún no
  tenía asignaciones: la siembra es de la acción de la app, no del motor.
- **Quién activa una matrícula:** validar el alta (`activarMatricula`), reincorporar
  (`desarchivar_nino`, inserta `activa`), pasar de curso (`cerrar_curso`, las propuestas
  `pendiente` del curso planificado, que son de niños que continúan) y cambiar de aula. Las altas
  nuevas se crean siempre en el curso activo.

### 8a · La fecha de incorporación, en dos migraciones

**`20270120120000` (aditiva; antes del despliegue):**

- `ninos.fecha_incorporacion` (date), legible por la sesión como las demás columnas no sensibles.
  Va en el niño y no en la matrícula: cambiar de aula o pasar de curso no lo vuelven a incorporar.
- Relleno: los niños con alguna matrícula activada, con su primera activación en hora de Madrid;
  los purgados, no. Las cuatro de producción quedan con su fecha y no cambia lo que se les cobra.
- `validar_alta(matrícula, fecha)`: Dirección del centro, con fecha (22004
  `falta_fecha_incorporacion`), solo una matrícula `lista`; pone la fecha y activa, las dos o
  ninguna.
- `desarchivar_nino(niño, aula, fecha)`: reincorporar es incorporar. La de dos argumentos se queda
  hasta la B, para la app de antes.
- La purga y `_claves_pii_nino` la conocen; sale en el export del art. 15.

**`20270120130000` (después del despliegue):**

- La base lo exige: una matrícula `activa` de un niño sin fecha, 23514 `falta_fecha_incorporacion`
  (por cualquier camino); a un niño con matrícula activa no se le quita la fecha.
- `generar_recibos_mes`: «hijo activo» es además «incorporado ese mes o antes» en los seis sitios que
  lo miran (las familias, los cargos de cada niño, los descuentos por niño, los dos rankings de
  hermanos y las becas). De un mes anterior, nada; una familia sin ningún hijo incorporado ese mes,
  sin recibo. El mes de la incorporación se cobraba entero; desde el prorrateo (abajo), por días.
- Se borra `desarchivar_nino` de dos argumentos.
- Va después del despliegue porque la app de antes valida sin fecha. Su guarda previa para si queda
  algún niño activo sin fecha.

**Pantallas:** «Activar matrícula» pide la fecha de incorporación (sin ella no se pulsa), y
«Reincorporar» también.

### 8b · La petición de servicios, en dos migraciones

**Medido abierto antes** (producción, 2026-11-14, ensayo terminado en RAISE): con el único camino que
había (Cuotas → Destinatarios, `fijar_asignaciones_concepto`, sin vigencia), la mensual de comedor del
niño que entra el 15 de septiembre se cobraba **entera** en septiembre (150 €) y los días del parte no
(#404); sin ella, los dos días (24 €). La familia no escribe en la facturación (42501 en la tabla y en
la función) y no lee el catálogo de conceptos; no había dónde guardar la petición, el cierre no la
miraba y el pase no sabía quién tenía la mensual.

**`20270122120000` (aditiva; antes del despliegue):**

- `peticion_servicio`: una fila por niño y servicio, con `respuesta` (`no`, `mensual`,
  `dias_sueltos`; desde `20270304120000`, solo `no` y `mensual`) y el `concepto_id` pedido (NULL si y solo si «no»). El centro lo pone un trigger
  desde el niño, y otro comprueba que el concepto es de ese centro, de ese servicio y del tipo de la
  respuesta. Auditada. RLS: la leen el tutor legal y la Dirección del centro; nadie la escribe con
  su sesión.
- Lo que se ofrece (`privado.servicios_ofrecidos`): conceptos activos, de cobro, fijos, por niño,
  con servicio; mensuales manuales (una automática la tendría todo el mundo) y diarios. Con el precio
  del niño (la tarifa de su año si la hay; si no, la base). La familia no lee `conceptos_cobro`:
  `servicios_alta(niño)` se lo da a ella y a la Dirección.
- `guardar_peticion_servicios(niño, respuestas)`: el tutor legal o la Dirección, antes de validar
  (con el alta validada, HINT `alta_validada`). Cada respuesta tiene que ser una opción ofrecida
  hoy (HINT `opcion_no_ofrecida`); lo que no cambia no se reescribe.
- `validar_alta` aplica las mensuales pedidas: asignación del concepto desde el **día 1 del mes
  siguiente al de la incorporación** (`privado.mes_siguiente`), también si entra el día 1. «No» y
  «días sueltos» no tocan nada. Sin petición, valida igual. Una mensual que Dirección hubiera puesto
  a mano antes, del mismo concepto, se mueve a esa fecha; no se quita nada.
- La cola: `cambios_pendientes` con entidad `peticion_servicios`; al aprobar,
  `aplicar_peticion_servicios(niño, respuestas)` (Dirección, alta validada) guarda las respuestas y
  cambia lo que se cobra: una mensual nueva desde el día 1 del mes siguiente a hoy (Madrid), y nunca
  antes del mes siguiente a la incorporación; la que se quita (otra respuesta u otra mensual del
  mismo servicio) hasta el último día del mes en curso, y si aún no había empezado, se borra. Volver
  a pedirla seguida reabre la misma fila; con un hueco, se cierra la vieja y se crea otra, salvo que
  la vieja tenga un recibo en borrador (HINT `mensual_anterior_en_borrador`: regenerarlo la perdería).
- `listado_pase_servicios(centro, fecha)`: además, `mensuales` (los servicios con la mensual vigente
  ese día, con las condiciones del motor) y `pedidos` (lo que pidió la familia). La de un argumento
  se sustituye por esta, con la fecha opcional (hoy en Madrid).
- El export del art. 15 del niño lleva `servicios_pedidos`; `privado.purgar_nino` borra la petición;
  la auditoría conoce la tabla.

**`20270122130000` (después del despliegue):** `marcar_matricula_lista`, al cerrar un alta pendiente,
para con HINT `servicios_por_contestar` si falta algún servicio de los que el centro ofrece al niño.
No es retroactiva. Va después porque con la app de antes la familia no ve el paso.

**Pantallas:** el paso «Servicios» del alta (entre emergencia y la domiciliación; sin conceptos de
servicio no sale, como el SEPA sin CID), con una fila por servicio, sus opciones y su precio, y el
aviso de que el día suelto se cobra si el niño se queda. La tarjeta de validación de Dirección enseña
la petición, avisa de lo que falta y deja corregirla. La cola enseña antes → después de cada
servicio. El pase marca «Mensual» o lo que pidió la familia.

**Decisiones de implementación** (no las tomó el responsable; se dicen para que se puedan cambiar):

- La incorporación el día 1 también deja la mensual para el mes siguiente: la regla se aplica tal
  como está escrita, sin excepción.
- Validar no quita nada; solo pone las mensuales pedidas.
- Una respuesta cuyo concepto el centro desactiva después cuenta como sin contestar en la pantalla,
  pero no en la base: la base no frena el cierre por ella, porque la comprobó al guardar.

### El prorrateo del mes de incorporación (entre la 8a y la 8b)

**Decisiones (2026-11-14).** Jose: el mes de la incorporación se cobra por **días naturales** desde
el día de entrada, que cuenta («escolaridad de 400 €, incorporación el 15 de septiembre → 16 días de
30 → 213,33 €»), propuesto por el motor y modificable por Dirección. Los recibos se cobran **por
adelantado**: el recibo del mes de entrada se genera antes de que el niño haya entrado, así que el
cálculo sale de la fecha y del mes, nunca de hoy. **No hay prorrateo de baja**: cuando un niño se va,
su mes ya está cobrado. El responsable, el mismo día:

- Solo el mes de la incorporación y solo si no entra el día 1. Solo las mensuales **sin servicio**
  (la escolaridad y cualquier otra sin día suelto). Las mensuales de servicio no: empiezan el mes
  siguiente y el de entrada va por el parte. Los diarios y la beca comedor, tampoco.
- **Los descuentos fijos del niño, con la misma fracción** (la Beca Conselleria de −400 € pasa a
  −213,33 €; si no, el recibo saldría a favor). Los de porcentaje, solos: su base ya va prorrateada.
  El de hermanos fijo, con la fracción del hermano que lo recibe.
- **Al céntimo, y los empates hacia arriba en valor absoluto**, para que el cargo y su beca redondeen
  simétricos. Un test lo fija con un caso no exacto y con un empate de cada signo.
- **La corrección a mano manda.** La propuesta se corrige con lo que ya existía: editar la línea del
  borrador (`editarLineaRecibo`, que la marca manual; `lineas_recibo` se audita con la sesión de quien
  la cambia). Hasta aquí, al regenerar, el motor volvía a poner la automática al lado de la corregida
  y la familia pagaba el concepto dos veces. Desde ahora, una línea manual con concepto sustituye a la
  automática del mismo niño (o de la familia) y concepto. Se buscó si detrás de «la automática
  vuelve» había una decisión escrita: no. Lo escrito (#273, 2026-08-14, B1) es que tocar una línea a
  mano la convierte en manual, «lo tocado a mano se respeta»; que la automática volviera solo estaba
  en dos asertos (`r2-motor-preserva-manuales`, «ciclo B1», y `r4-ciclo-completo-recibos`, paso 5),
  que se cambian. Los descuentos se siguen derivando del catálogo (decisión A).
- **Fuera de esta pieza, anotado:** la Beca Conselleria fija (−400 €) es mayor que la tarifa de
  escolaridad de los nacidos en 2026 (300 €), así que su recibo ya sale a favor sin prorrateo
  (`docs/follow-ups.md`).

**Medido abierto antes** (producción, ensayo terminado en RAISE con el motor de la B, generado el
2026-11-14 para septiembre de 2027): el niño de 400 € que entra el día 15 pagaba 400 €; y si Dirección
corregía la línea a 250 € y se regeneraba, el recibo llevaba la corregida y la automática (3 líneas,
250 € en vez de 36,67 €).

**`20270121120000`:** `privado.prorrateo_incorporacion` y `privado.prorrateo_texto` (cerradas a las
sesiones), el motor con el prorrateo en sus cinco sitios y la corrección que manda, después del PASE 3.
Su guarda previa exige la A y la B registradas y el motor de la B (md5 normalizado); la posterior, el
redondeo con sus casos, los cinco sitios, la corrección y las funciones cerradas. El diálogo de
«Regenerar» decía que se descartaban las ediciones manuales, falso desde R-2: ahora dice lo que pasa.

## Fase 9: gastos de gestión

### Decisiones

- **Las de partida (2026-10-29, arriba en «Gastos de gestión» y «SIP»):** un paso del alta donde el
  tutor «adjunta el justificante de la transferencia o indica que pagará en efectivo»; el importe no
  es fijo, cambia de un curso a otro. **D5**, sin bloqueo automático ni «exento»: la directora ve lo
  que declaró la familia y el justificante, y decide al validar. **D6**, no se crea ningún recibo:
  solo la marca de que se cobró. **D8**, el justificante en su propio bucket, y un test de que la
  purga lo alcanza.
- **2026-11-16, de Jose:**
  - ~~Se pagan **cada curso**, también los niños que continúan.~~ **Sustituida el 2026-11-16 por la
    de abajo** («la fase 9 es solo el alta nueva»).
  - **Por niño:** el segundo hermano los vuelve a pagar.
  - **El centro fija un importe por curso**, y Dirección ve si lo que ha transferido la familia
    cuadra. Un centro que no fije importe no ve el paso en el alta.
  - «Como todo, dirección puede cambiar lo que quiera o hacer descuentos cuando quiera.» El importe
    del curso es una **propuesta**: Dirección pone otro para un niño, o cero, cuando quiera, y queda en
    la auditoría con quién y cuándo. El mismo patrón que la línea prorrateada.
- **2026-11-16, de Jose (después, y manda sobre la de «cada curso»): la fase 9 es solo el ALTA
  nueva.** Dirección cobra cualquier concepto a cualquiera cuando quiere, y los gastos del curso
  siguiente son eso: la directora crea un concepto («Gastos de gestión», «Altas» o como lo llame) y en
  abril, mayo o junio se lo pasa a los alumnos que continúan con un **cargo puntual**. El que continúa
  no declara nada: se le cobra en un recibo. Fuera de la fase: la cola de la familia que renueva, su
  aviso de inicio, su sección en la ficha y cualquier obligación de contestar en una renovación.
- **2026-11-16, del responsable:**
  - Contestar el paso es **obligatorio para cerrar el alta**: justificante o «pagaré en efectivo». Lo
    que no bloquea es que esté cobrado (D5).
  - La familia puede **subir el justificante después**, por la cola.
  - Dirección **marca el cobro en cualquier momento** y ve **la lista de los que faltan**.
  - Se aceptan **PDF e imágenes** (un justificante suele ser una captura del banco).
  - Si se **anula un alta**, el justificante se va con lo demás. NIDO no gestiona devoluciones.
  - D6 intacta: ningún recibo; la marca de cobro, el importe y el justificante.
  - D8: bucket propio y el test de que la purga llega **a los ficheros**, no solo el del catálogo.
- **Anotado, fuera de la fase:** el plazo del justificante (¿se borra con el niño o se guarda como
  prueba de un pago?) queda para el abogado; se construye como D8, borrándose con el niño. Y ningún
  test comprueba que la purga llegue a los ficheros de `sip-ninos` (fase 7): anotado, sin tocar.

### Lo que se midió antes (2026-11-16, producción en solo lectura y ensayos terminados en RAISE)

- **No existe nada:** ningún concepto, tabla, columna, paso ni bucket de gastos de gestión. Con D6 no
  hay recibo, así que el motor no puede cobrarlos en un mes equivocado; un centro que los modelara
  como concepto `mensual` los cobraría cada mes desde la incorporación, y como `esporadico`, en el mes
  que eligiera Dirección a mano (0 en producción).
- **La renovación de curso existe** (la medida sigue valiendo; lo que se colgaba de ella, no: ver
  «la fase 9 es solo el alta nueva»). «Pasar de curso»
  propone una matrícula `pendiente` en el curso siguiente para cada niño que sigue, y
  `documentos_del_nino` pide el documento de curso de **cada matrícula viva en un curso no cerrado**.
  Medido con un curso 2027-28, su presupuesto y la propuesta del niño: sin propuesta, el niño debe solo
  el de 2026-27; con ella, también el de 2027-28 (`por_firmar`). Nunca se ha usado en producción (un
  solo curso, ninguno planificado, 0 documentos).
- **Una propuesta de renovación tiene la forma de un alta en curso** (matrícula `pendiente`): las
  puertas de `marcar_matricula_lista` le saltan (medido: 42501, el acuse médico; sin la propuesta,
  ninguna). La app no la trata como alta (`gate-familia.ts`: un hijo con matrícula `activa` no está en
  alta), y la familia nunca llama a esa función para él.
- **El cargo a los que continúan ya se puede en bloque** (2026-11-16, producción, ensayo terminado en
  RAISE con la guarda de md5 de `anadir_cargo_puntual` y su control). Cuotas → panel del mes →
  «Cargo puntual»: el concepto del catálogo (rellena descripción e importe), una casilla por clase y
  «Añadir». **Para 60 niños, 4 + 1 por clase clics** (8 con 4 clases). Los 3 niños activos de CEI
  Ejemplo de una vez: 3 líneas en 2 recibos (uno por familia); repetirlo da «ya incluido» y no cobra dos
  veces; el tutor, 42501. Una familia con el recibo de ese mes ya validado no se toca: sale «no
  incluida», con su estado (un recibo validado no se modifica, y Dirección lo ve). Nada que construir.
- **El test del catálogo de buckets ya cubre el nuevo**, en los dos sentidos (sondas: un bucket creado
  sin catálogo da `sinDueno`; uno en el catálogo sin crear, `inexistentes`). No mide que la purga
  llegue a los ficheros: eso lo pide la fase.

### Diseño

- **`gastos_gestion_curso`**: el importe que fija el centro para un curso (uno por curso). Lo escribe
  Dirección, como Cuotas (`es_admin`). Sin fila, el centro no cobra gastos ese curso: ni paso ni ficha.
- **`gastos_gestion`**: una fila por niño y curso, con la forma (`transferencia` o `efectivo`), la ruta
  del justificante, el importe propio del niño (NULL = el del curso; Dirección puede poner otro o 0) y
  la marca de cobro (quién y cuándo). Se audita.
- **Qué debe cada niño:** el curso de su **alta**, el primero del niño (sin matrícula en un curso que
  empiece antes), si no está cerrado y tiene importe. ~~Cada matrícula viva en un curso no cerrado,
  también la propuesta de una renovación~~ (así se aplicó en `20270123120000`; sustituida el
  2026-11-16 y quitada en la B, `20270124120000`: una función que devolviera la renovación sería una
  puerta que alguien usaría creyéndola pensada). El alta exige contestarlo para cerrar, salvo con
  importe 0.
- **Quién escribe:** la familia (tutor legal) declara la forma y el justificante mientras el alta no
  está validada; después, por la cola. Dirección declara, cambia el importe y marca el cobro siempre.
- **El bucket `justificantes-gestion`**: PDF e imágenes, carpeta `{centro}/{niño}/`, lo recorre el
  olvido por prefijo (y con él `anular_alta`, que usa el mismo manifiesto).
- Sale en el export del art. 15 y se purga con el niño.

### 9b: el alta

- **El paso del alta** (`gastos`, entre `servicios` y `sepa`; `PasoGastos`): justificante de la
  transferencia o «pagaré en efectivo», obligatorio si el centro tiene importe para el curso del
  alta (`cursoDelAltaTieneGastos`). Sin importe, el paso no sale y el avance dice `no_pide`. Cerrar
  el alta sin contestar da el bloque `gastos` en la app y `gastos_por_contestar` en la base.
- **El justificante** sube por `/[locale]/alta/[ninoId]/justificante-gastos` con la sesión de quien
  lo sube: el bucket, después `declarar_gastos_gestion` con la ruta, y el fichero anterior se borra.
  Los tipos y el tope de la app (`TIPOS_JUSTIFICANTE`, `MAX_JUSTIFICANTE_BYTES`) los compara el test
  RLS contra el bucket.
- **Dirección lo ve al validar** (ficha del niño, `GastosGestionDireccion`) y decide sin bloqueo ni
  «exento» (D5): cambia el importe o lo pone a 0, vuelve al del curso, declara por la familia (el
  alta en papel) y marca o desmarca el cobro.
- **Cuotas → Gastos de gestión** (`GastosGestionCentro`): el importe de cada curso no cerrado y la
  lista de los que faltan por cobrar, con la marca de cobro.
- **La familia** lo ve en la ficha del niño (`GastosGestionFamilia`, solo el tutor legal).
- **Después de validar**, lo que declare la familia llega por la cola (entidad `gastos_gestion`;
  decisión del responsable del 2026-11-16; no la ha revocado la de Jose, que quita solo la
  renovación).
- **La migración B** (`20270124120000`, después del despliegue): `gastos_del_nino` solo con el curso
  del alta; `gastos_sin_contestar` sin pedir nada con importe 0; y `marcar_matricula_lista` con la
  puerta `gastos_por_contestar`, detrás de la de servicios. Ensayada en producción (terminada en
  RAISE, LF y CRLF): 8 de 8 con la B y su control sin ella; las tres guardas paran.
- D6 intacta: por esa transferencia no se crea ningún recibo.

## Fase 10: la firma de la ficha

### Decisiones (2026-11-16)

- **D11 · La ficha se firma** (2026-10-29): «Hoy el alta termina con «Finalizar» y no se firma nada.»
- **Qué lleva: todo lo que la familia ha declarado.** Jose, opción A: «niño, los dos tutores, datos
  pedagógicos, servicios pedidos, gastos de gestión, consentimiento de imagen Y LOS DATOS MÉDICOS,
  alergias incluidas». El motivo, que guía todo lo demás: «lo que de verdad hace falta tener firmado
  son las alergias, porque el día que haya un problema con un niño la diferencia entre «lo declaró»
  y «lo firmó» es toda la diferencia».
- **El mecanismo es el del mandato**, no uno nuevo: texto canónico versionado con los datos, sha256
  en el servidor, trazo y PDF para la familia. **El texto canónico no se guarda en claro: se guarda
  su hash.** El PDF va en un bucket privado, cerrado al menos como lo médico, y el autorizado no lo
  abre. Antes de escribir nada se mide cómo vive hoy el PDF del mandato (dónde, quién lo abre, con
  qué política) y si ese patrón sirve para un documento con datos de salud.
  _(**Sustituido** el 2026-11-17 en «PDF» y «bucket»: no se guarda ningún PDF; ver «Decisiones
  (2026-11-17)». El texto canónico versionado, el hash, el trazo y la tabla propia siguen.)_
- **Tabla propia, que nace cerrada por columnas** con el criterio de las firmas de autorización: se
  ve quién firmó y cuándo, no el trazo, la IP, el navegador ni el nombre tecleado. **No** en
  `firmas_autorizacion`, por lo mismo que se descartó en la fase 3: borra en cascada.
- **Basta un tutor**, y se guarda quién (como J3). Si hay dos no se espera al segundo: una familia no
  se queda con el alta a medias porque un tutor no entre en la app.
- **Firmar es finalizar**: la firma es el último paso del alta y al firmar se cierra. No hay un
  «Finalizar» después.
- **La firma es la foto** de lo que se firmó, con su hash. Los cambios posteriores siguen por la cola
  con su rastro y la ficha no se refirma sola: Dirección puede **pedir** que se vuelva a firmar
  cuando quiera, con el mecanismo de `pide_refirma`. Nada automático.
- **Alta en papel**: Dirección registra la firma presencial, teclea el nombre, sin trazo, y el papel
  es la prueba. Igual que en los documentos.
- **Las tres altas ya validadas no firman nada hacia atrás.** _Matizada el 2026-11-19 («Pedir la
  firma de cualquier alta sin ficha firmada»): no se les obliga, pero Dirección puede pedírselo._
- **No se vuelve a firmar cada curso**: la renovación quedó fuera de la serie y sigue fuera.
- **Lo de siempre**: exportación del art. 15, purga con el niño, el autorizado no ve nada de esto, y
  el test de la purga llega a los ficheros del bucket nuevo, no solo a su nombre.
  _(Con la (C) del 2026-11-17 no hay bucket nuevo: ver «Sin decidir», punto 3.)_
- **El consentimiento de imagen, también en la base** (decisión del responsable del 2026-11-16).
  Hoy solo lo exige la app (bloque `imagen` de `finalizarAlta`): una llamada directa a
  `marcar_matricula_lista` cierra el alta sin él, el mismo hueco que el 4b-2 cerró para las normas.
  La fase 10 reescribe `marcar_matricula_lista` para exigir la firma, y en el mismo sitio y el mismo
  PR exige el consentimiento de imagen. Viene del «punto 3» del 2026-11-12 («3 · El cierre del alta
  en la base») y del 2026-11-13 («Los documentos y el consentimiento de imagen se quedan en el punto
  3»): los documentos los cerró el 4b-2; la imagen, no.
- **Orden**: después del PR de las cuatro tablas de gravedad media y baja.

### Decisiones (2026-11-17)

- **No se guarda PDF: la (C).** El responsable, 2026-11-17, literal: «La (C): no se guarda PDF. Se
  guarda la FOTO de lo firmado, cifrada como info_medica_emergencia, con su hash, el trazo, quién
  firmó y cuándo. El PDF se compone cuando la familia o Dirección lo piden.» Por qué: «Es la que
  menos copias de datos de salud crea. Un PDF guardado con las alergias dentro es una copia más que
  proteger, que purgar y que explicar, y que se salta el cifrado, el registro de lecturas y el
  bloqueo tras la baja.» «La (A) nos obliga a inventar cifrado de ficheros, que la casa no tiene,
  con una clave nueva en Vault. Y una clave perdida destruye la prueba que estamos creando.» «La
  prueba jurídica no es el PDF: es el contenido firmado, su hash, el trazo, la identidad y el
  momento.»
- **La condición: la plantilla del PDF, versionada.** Literal: «VERSIONA LA PLANTILLA DEL PDF y
  guarda en la firma qué versión se usó, igual que versionas el texto canónico. Si no, dentro de un
  año alguien toca el generador y el PDF que se descargue una familia ya no será el que firmó. Con
  la versión guardada se puede componer el mismo.»
- **Los otros cinco puntos, tal cual** (de la medición del mandato del mismo día): el servidor
  compone el PDF desde la foto; leer pasa por una función abierta al tutor legal y a Dirección —el
  autorizado y la profe no—, deja su fila en `lecturas_ficha_medica` con un origen nuevo y respeta
  el bloqueo tras la baja; nada de URL pública de una hora; la tabla nace cerrada por columnas y se
  purga con el niño.
- **El PDF del mandato, anotado con prioridad y sin tocar**: «Eso se cierra en cuanto acabe la fase
  10» (`docs/follow-ups.md`, «El PDF del mandato SEPA»).

### El mapa, medido (2026-11-16 y 2026-11-17)

Medido en producción en solo lectura (`~/nido-logs/10/mapa2/`) y en el código de `main` (011e60d1).

**1. Cómo se firma hoy.** La casa tiene tres mecanismos de firma, y uno histórico:

| Qué                                                      | Dónde                               | Qué se firma                                                                                                                        | Qué guarda                                                                                                                                                                                                                                                         | En producción |
| -------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| Documentos del centro, también el presupuesto (de curso) | `firmas_documentos_centro` (3b, 4a) | el PDF que sube la admin: su `sha256` lo calcula el servidor, el fichero se llama por él y no cambia nunca                          | quién y su rol, cómo (`digital` con trazo / `presencial` sin él), nombre tecleado, IP, navegador, y la copia de lo firmado (título, número, curso, `sha256`); una por versión y niño; inmutable; `pide_refirma` en la versión; por columnas desde `20270125130000` | 0 firmas      |
| Mandato SEPA                                             | `mandatos_sepa`                     | un texto canónico versionado (`version_canonico` 1 o 2) con los datos, cuyo `texto_hash` calcula el servidor; el texto no se guarda | quién, cómo, trazo, nombre tecleado, IP, navegador, IBAN cifrado y sus 4 últimos, `documento_path` del PDF que genera el navegador                                                                                                                                 | 3 mandatos    |
| Autorizaciones                                           | `firmas_autorizacion` (F8)          | el texto versionado y `datos`, con `texto_hash` compuesto                                                                           | append-only: revocar o volver a firmar es una fila nueva; por columnas desde `20270115130000`                                                                                                                                                                      | 0 firmas      |
| Acuses del alta                                          | `acuses_alta`                       | una casilla, sin documento                                                                                                          | histórico desde el 4b-2                                                                                                                                                                                                                                            | 4 filas       |

El de la ficha es el del mandato (decisión del 16) sin su PDF (del 17), y de los documentos toma lo
inmutable, `pide_refirma` y el presencial.

**2. Qué contiene «la ficha».** Todo lo que la familia declara en el alta (Jose, opción A), que hoy
vive en seis sitios:

- el niño: `ninos` (identidad y gestión: nombre, apellidos, fecha y lugar de nacimiento, sexo,
  nacionalidad, idioma, DNI, tarjeta sanitaria, dirección, hermanos, estado civil de la familia,
  observaciones, «cómo nos conoció»);
- los dos tutores: `familia_tutores` (nombre, email, teléfono, fecha de nacimiento, DNI, dirección,
  estudios, empresa);
- los datos pedagógicos: `datos_pedagogicos_nino`;
- los servicios pedidos: `peticion_servicio`; los gastos de gestión: `gastos_gestion`;
- la imagen: `consentimientos` (`tipo = 'imagen'`);
- lo médico: `info_medica_emergencia`, sus seis campos cifrados.

**Si después cambia un dato firmado**: con el alta validada (matrícula `activa`,
`alta_validada_de_nino`), el tutor pasa por la cola (`cambios_pendientes`) y Dirección lo aprueba; la
firma no se toca (decisión del 16). **Con el alta en `lista`** (firmada y sin validar), la cola
todavía no rige: las funciones del tutor escriben directamente. Ver «Sin decidir», punto 1.

**3. Quién firma.** En producción, 4 niños vivos: 2 con dos tutores legales, 2 con uno. Ninguno con
`requiere_ambos_firmantes`. Basta uno, y se guarda quién (decisión del 16). Matrículas: 3 activas
(las tres altas validadas, que no firman hacia atrás; matizado el 2026-11-19: Dirección puede pedírselo)
y 1 pendiente.

**4. El cierre hoy** (`marcar_matricula_lista`, md5 normalizado `d8d7de95…`): exige el acuse médico,
los documentos obligatorios, los datos del niño, los de los tutores, los servicios y los gastos. **No
exige la imagen**: la exige solo la app (`finalizarAlta`, bloque `imagen`, con
`existe_consentimiento_imagen`).

### Las tres listas (2026-11-17)

**Decidido y hecho**

- La medición del PDF del mandato (2026-11-17), y su decisión: (C).
- Las cuatro tablas de gravedad media y baja, cerradas (#533 y #534, aplicadas y verificadas).

**Decidido y no hecho** (todo lo de las decisiones del 16 y del 17)

- La tabla propia, cerrada por columnas, con la foto cifrada como `info_medica_emergencia`, su hash,
  la versión del texto canónico, **la versión de la plantilla del PDF**, el trazo, quién y cuándo.
- Firmar (el tutor legal, con trazo) y registrar la firma presencial (Dirección), que cierran el alta.
- `marcar_matricula_lista`: exige la firma, y en el mismo PR, el consentimiento de imagen.
- Leer la ficha firmada por una función (tutor legal y Dirección), con su fila en
  `lecturas_ficha_medica` y el bloqueo tras la baja; el PDF lo compone el servidor al pedirlo.
- `pide_refirma` para Dirección.
- La exportación del art. 15 y la purga con el niño.

**Sin decidir**: ninguna. Las cinco preguntas, con su respuesta debajo («Las cinco, resueltas»).

**Las preguntas que hubo** (2026-11-17)

1. **Entre firmar y validar.** Con el alta en `lista` la cola no rige y el tutor puede cambiar datos
   que acaba de firmar. ¿La cola empieza al firmar (en `lista`), o un cambio en `lista` deja la firma
   sin valor y obliga a firmar otra vez?
2. **La imagen: ¿«contestada» o «aceptada»?** Hoy un consentimiento de imagen solo dice «sí»: la tabla
   no guarda un «no», la casilla solo otorga, y el cierre exige que exista uno. Una familia que no
   quiere fotos acepta para terminar y revoca después. Llevar eso a la base lo endurece. ¿La base
   exige un «sí», o una respuesta (sí o no), lo que pide guardar el «no»?
3. **«El test de la purga llega a los ficheros».** Con la (C) no hay ficheros de la ficha. ¿Basta con
   que el test de la purga afirme que la fila se va y que no queda ningún objeto de la ficha en
   ningún bucket?
4. **Qué entra en la foto de lo médico.** `info_medica_emergencia` tiene seis campos: alergias
   graves y leves, medicación habitual, médico de familia, teléfono de emergencia y notas. ¿Los seis,
   o solo lo que la familia declara como salud (alergias y medicación)?
5. **La profe y la ficha firmada.** La decisión deja fuera a la profe. Hoy la profe del aula lee las
   alertas médicas y la ficha médica (`get_info_medica_emergencia`). ¿Confirmas que la ficha firmada
   no la ve aunque lea la médica viva?

### Las cinco, resueltas (el responsable, 2026-11-17)

«Spec aprobada con esas cinco dentro. Adelante con el código.»

1. **Entre firmar y validar: el cambio INVALIDA LA FIRMA y hay que volver a firmar.** Literal: «Nada
   de meter la cola antes de validar: eso obligaría a Dirección a aprobar cambios de un alta que
   todavía no ha validado, que es trabajo sin sentido. Y es coherente con lo demás: la firma es la
   foto de lo que se firmó, así que si cambias la foto, firmas otra vez. Que la pantalla lo diga
   antes de dejar cambiar nada, no después.»
2. **La imagen: la base exige una RESPUESTA, no un «sí», y se guarda el «no».** Literal: «esto es lo
   más importante de las cinco y no es un detalle técnico: hoy una familia que no quiere fotos de su
   hijo tiene que aceptar para poder matricularlo, y eso es exactamente lo que el art. 7.4 prohíbe,
   condicionar el servicio a un consentimiento que por definición es libre. D3 ya invocaba ese
   artículo en junio para decir que la imagen era opcional, así que esto no es una decisión nueva:
   es que la app se desvió.» «Guarda el «no» como respuesta de primera clase, con su fecha y quién
   la dio, revocable y reversible como el «sí». Y mide antes qué hace hoy la app cuando no hay
   consentimiento, porque si alguna pantalla trata «no hay fila» como «no quiere», eso cambia de
   significado en cuanto el «no» exista.»
3. **El test de la purga: basta con eso.** Literal: «Que afirme que la fila se va y que no queda
   ningún objeto de la ficha en ningún bucket. Con la (C) no hay fichero que perseguir, y comprobar
   que no aparece ninguno es precisamente lo que impide que alguien vuelva a meter uno sin darse
   cuenta.»
4. **Lo médico: los seis campos.** Literal: «Jose dijo «todo lo que ha declarado, incluido lo médico,
   alergias incluidas», y el teléfono de emergencia o el médico de familia son tan declarados como
   las alergias. No recortes por tu cuenta lo que él dijo entero.»
5. **La profe no ve la ficha firmada, confirmado.** Literal: «Sigue viendo la ficha médica VIVA de su
   aula, que es lo que necesita para trabajar: el documento firmado es una prueba jurídica, no una
   herramienta del día a día, y para cuidar a un niño hace falta el dato de hoy, no el de la firma.»

### La imagen como respuesta: lo medido y el diseño (2026-11-17)

Lo pidió el responsable en el punto 2: «mide antes qué hace hoy la app cuando no hay
consentimiento». Medido en producción en solo lectura (`~/nido-logs/10/imagen/`) y en el código de
la rama.

**Los datos.** 2 filas `consentimientos` de `tipo = 'imagen'`, de 2 niños, ninguna revocada. De las
3 matrículas `activa`, 2 tienen el «sí» y 1 no; la `pendiente`, no. `ninos.puede_aparecer_en_fotos`
coincide con el «sí» en las dos (2 y 0): es el control cruzado.

**Los lectores del «sí», en la base.** Hoy deciden «autorizado» con una fila `tipo = 'imagen'` sin
`revocado_en`: `existe_consentimiento_imagen`, `tiene_consentimiento_imagen` (y con él
`consentimiento_imagen_sync` y `ninos_flag_imagen_derivado`, que mantienen
`ninos.puede_aparecer_en_fotos`), y lo que bebe de ese indicador: `privado.nino_puede_aparecer`
(etiquetar fotos, `media_etiquetas_insert`; subir la foto del niño, `ninos_fotos_insert`,
`ninos_fotos_insert_tutor` y `actualizar_foto_nino_tutor`) y `publicacion_tiene_nino_sin_permiso`
(ocultar a la familia una publicación). Escriben un «sí»: `otorgar_consentimiento_imagen` y
`firma_imagen_sync`; lo retira `revocar_consentimiento_imagen`. **Por eso el «no» no puede ser una
fila `tipo = 'imagen'`** (ni con una columna `respuesta`): todos lo leerían como «sí».
_Corregido el 2026-11-17: la primera versión de este párrafo decía «siete» y contaba
`export_datos_sujeto` y `marcar_matricula_lista`, que no leen el «sí» (la palabra «imagen» les sale
por `firma_imagen` del mandato y por un comentario). El censo había contado la palabra, no la
lectura. El comentario de `20270126120000` repite «siete»; está aplicada y no se edita._

**Medido ABIERTO con el «no» ya en la base** (2026-11-17, producción, ensayo terminado en RAISE,
`~/nido-logs/10/abierto/`; lo pidió el responsable antes de cerrarlo): un niño con dos tutores
legales y sin consentimientos; el tutor B dice «no» (`imagen_denegada`) y después el tutor A otorga
el «sí» con su sesión. Predicho y medido igual:

| Punto                                                                    | Con solo el «no» de B | Con el «no» de B y el «sí» de A |
| ------------------------------------------------------------------------ | --------------------- | ------------------------------- |
| `otorgar_consentimiento_imagen` de A                                     | —                     | **acepta** (no mira el «no»)    |
| `existe_consentimiento_imagen` (sesión de A y de B)                      | false                 | **true** para los dos           |
| `tiene_consentimiento_imagen`                                            | false                 | **true**                        |
| `ninos.puede_aparecer_en_fotos`                                          | false                 | **true**                        |
| `privado.nino_puede_aparecer`                                            | false                 | **true**                        |
| `publicacion_tiene_nino_sin_permiso` (una publicación con él etiquetado) | —                     | **false**: no se oculta         |

**El agujero: 6 de 6 puntos medidos dan al niño por autorizado contra el «no» vigente de B.** Los
controles: sin «sí», todo false (el «no» solo no abre nada); revocado el «sí» de A, la misma
publicación sí se oculta (`true`), y el «no» de B sigue vigente al final. **La séptima, medida abierta también** (2026-11-17, `~/nido-logs/10/septima/`; el responsable:
«móntala dentro del ensayo»). Producción no tiene ninguna autorización de imagen: se montaron dentro
la plantilla y su instancia de ámbito niño, publicadas (premisa: firmable y aplica al niño). Con el
«no» de B vigente, A firma la autorización con su sesión y `firma_imagen_sync` le deja el «sí»: las
cinco lecturas de arriba pasan a `true` y el «no» de B sigue vigente. **7 de 7 puertas abiertas.**

**`registrar_consentimiento` sin sesión, medido** (mismo ensayo): con `service_role` y
`p_tipo = 'imagen_denegada'` **inserta**, y B queda con **dos** «no» vigentes (nada impide
duplicarlos). Controles: con `p_tipo = 'imagen'`, 22023 HINT `imagen`; con la sesión de B y
`imagen_denegada`, 20000 «case not found» (`privado.puede_consentir` sin rama).

**La condición del responsable para cerrarlas** (2026-11-17, literal): «una función que mire «hay sí»
y luego «hay no» en dos sentencias separadas puede dar autorizado en el hueco entre las dos. Que la
decisión salga de una sola consulta.»

**Los lectores genéricos de `consentimientos`.** `privado.contenido_bloqueado`,
`privado.datos_bloqueados`, `privado.queda_conservado_nino`, `privado.quedan_firmas_usuario`,
`destruir_firmas_nino`, `destruir_consentimientos_cuenta`, `purgar_sujeto_db`, `anular_alta`,
`estado_retencion_nino`, la política `bloqueo_retencion` y el trigger `consentimientos_solo_revocar`.
Tratan igual toda fila de la tabla: es prueba del sujeto, que se conserva, se bloquea tras la baja,
se redacta (IP y navegador a NULL) y se purga. Un «no» es eso mismo.

**Las pantallas que leen la ausencia** (`existe_consentimiento_imagen` o el indicador de fotos):

- `finalizarAlta` (bloque `imagen`) y `get-avance-alta` (línea `imagen`): la ausencia es «falta».
  **Cambian**: con el «no», lo que falta es la respuesta.
- La casilla del paso `menor` (`AcuseAltaCheckbox`): solo otorga y no se desmarca. **Cambia**: dos
  respuestas, sí o no.
- `ImagenAutorizacionTutor` (ficha del niño, familia): sin «sí» pinta «No autorizada: no aparece en
  las fotos del centro.», que sigue siendo verdad con un «no» y sin respuesta. Es de fotos, no de
  voluntad: no cambia de significado.
- La subida de la foto del niño, el etiquetado de las fotos, el botón de revocar de la ficha de
  Dirección, «Fotos revocadas» y el roster de la autorización de imagen leen el indicador o los «sí»
  de cada firmante. Un «no» no es un «sí»: no cambian.

**El diseño.**

- **El «no» es un tipo propio en `consentimientos`: `imagen_denegada`.** Hereda sin tocarla toda la
  maquinaria genérica de arriba, y los siete lectores del «sí» no lo ven porque filtran
  `tipo = 'imagen'`. Lleva quién, cuándo, la versión del texto, cómo (digital o presencial), IP y
  navegador, como el «sí». Una tabla aparte habría que cablearla en las once piezas genéricas, y la
  que se olvide falla en silencio.
- ~~**Una respuesta vigente por niño, la última.**~~ **Sustituida el 2026-11-17 por «Cada tutor
  responde por sí» (abajo), decisión del responsable.** Era: dar el «no» retiraba los «sí» de todos
  y dar el «sí» retiraba el «no», así que mandaba el último que contestaba.
- **Cada tutor responde por sí, y un «no» vigente de cualquiera es «no hay consentimiento»** (el
  responsable, 2026-11-17, literal): «Para publicar la imagen de un menor hace falta el
  consentimiento de quienes tienen la patria potestad, y si uno se opone no hay consentimiento
  válido. Con tu regla, un tutor podría anular el «no» del otro contestando después, y el niño
  saldría en las fotos contra la voluntad expresa de su madre o de su padre.» «La regla es: CADA
  TUTOR RESPONDE POR SÍ, Y SI HAY ALGÚN «NO» VIGENTE, NO HAY CONSENTIMIENTO. Un «no» solo lo retira
  quien lo puso, o Dirección con su rastro; el «sí» del otro tutor no lo tumba. Y para cerrar el
  alta basta que haya respuesta de quien firma, como el resto.»
  - **Revocar, como está**: «Lo de revocar, que hoy retira los «sí» de todos, déjalo como está:
    revocar es retirar, no imponer.»
  - **Las siete funciones del «sí» cambian**: hoy les basta una fila `imagen` sin revocar; a partir
    de la 10a-2 miran además que no haya un «no» vigente de nadie. **Antes se mide abierto** (lo pide
    el responsable): un «sí» de un tutor y un «no» del otro, y en cuáles de las siete sale el niño
    como autorizado.
- **El cierre exige la respuesta de quien firma** (un «sí» o un «no» vigente suyo para ese niño):
  `privado.respuesta_imagen`. Entra en `marcar_matricula_lista` en el PR de la firma, como decidió
  el responsable el 2026-11-16.
- **Dos migraciones, y la primera sola.** Postgres no deja usar un valor de enum en la transacción
  que lo añade: la primera solo añade `imagen_denegada`, y la segunda, con la primera aplicada, trae
  las funciones.

### 10a-2: el diseño (2026-11-17)

- **Una sola consulta decide** (condición del responsable): `tiene_consentimiento_imagen` (SQL, una
  sentencia) y `existe_consentimiento_imagen` (un `RETURN` de un `SELECT`) preguntan «hay un «sí»
  que vale» y «no hay ningún «no» vigente» en la misma consulta, sobre la misma foto de la base.
- **El indicador** (`ninos.puede_aparecer_en_fotos`) se recalcula también cuando entra o se retira un
  «no» (`consentimiento_imagen_sync` deja de ignorar `imagen_denegada`); de él beben
  `nino_puede_aparecer` y `publicacion_tiene_nino_sin_permiso`, que no se tocan.
- **`denegar_consentimiento_imagen`**: la puerta de `otorgar` (tutor legal del niño, o Dirección en
  persona sin el superusuario, que lo atribuye a un tutor legal del niño). Retira **el propio** «sí»
  de ese tutor para ese niño, nunca el de otro, y deja su «no»; uno vigente por tutor y niño (índice
  único parcial), y repetirlo devuelve el mismo.
- **El «sí» de un tutor** (`otorgar` y `firma_imagen_sync` al firmar) retira solo **su propio** «no».
- **`retirar_denegacion_imagen`**: el tutor, el suyo; Dirección (sin el superusuario), el de
  cualquiera, y deja su rastro en `audit_log` (evento directo `imagen_no_retirado`: quién, cuándo y
  qué fila, sin datos de la familia). También deja el rastro `otorgar` cuando Dirección registra en
  persona el «sí» de un tutor que tenía un «no».
- **`registrar_consentimiento`** rechaza `imagen_denegada` como ya rechaza `imagen` (22023, HINT
  `imagen`).
- **Revocar no cambia** (decisión del 2026-11-17).
- **Una migración, aplicar antes de mergear**: solo endurece (sin un «no» en la base, todo contesta
  como hoy) y añade dos funciones que la app de antes no llama.
- `privado.respuesta_imagen` pasa a la 10b, con el cierre que la usa.

**Sin decidir (del responsable):** la firma `rechazado` de una autorización de imagen. Hoy retira el
«sí» de quien rechaza y nada más, así que con el «sí» del otro tutor el niño sale en las fotos. ¿Un
rechazo firmado cuenta como un «no» (que el «sí» del otro no tumba)? La 10a-2 la deja como está.

### Adelante con la 10b (el responsable, 2026-11-18)

«Adelante con el 10b, la ficha firmada, con todo lo ya decidido». Lo que repite, literal, y que ya
estaba arriba (16 y 17 de noviembre):

- «La foto de lo firmado lleva TODO lo declarado, incluidos los SEIS campos médicos, cifrados como
  en info_medica_emergencia. No se guarda en claro: se guarda cifrada y su hash.»
- «Texto canónico VERSIONADO, sha256 en el servidor, trazo. Y la PLANTILLA DEL PDF también
  versionada, guardada en la firma: sin eso la (C) no se sostiene, porque el PDF que descargue una
  familia dentro de un año no sería el que firmó.»
- «Tabla propia, NACIDA CERRADA POR COLUMNAS con el criterio de firmas_autorizacion: se ve quién
  firmó y cuándo, no el trazo, la IP, el navegador ni el nombre tecleado.»
- «Basta que firme UN tutor y se guarda quién. Con dos tutores no se espera al segundo.»
- «FIRMAR ES FINALIZAR. Y un cambio entre firmar y validar INVALIDA la firma: hay que volver a
  firmar, y la pantalla lo dice antes de dejar cambiar nada.»
- «La firma es inmutable. Dirección puede pedir refirma con pide_refirma, nada automático.»
- «Alta en papel: Dirección registra la firma presencial, teclea el nombre, sin trazo, y el papel
  es la prueba.»
- «Las tres altas ya validadas no firman hacia atrás.» _(Matizada el 2026-11-19: es una regla de
  no obligar, no un muro; ver «Pedir la firma de cualquier alta sin ficha firmada».)_
- «Y EL CONSENTIMIENTO DE IMAGEN ENTRA EN marcar_matricula_lista, que es el hueco que hoy solo
  vigila la app: ahora que el «no» existe, la base exige una RESPUESTA, sí o no, no un «sí».»
- «Export del art. 15, purga con el niño, y el test que afirma que la fila se va y que no queda
  ningún objeto de la ficha en ningún bucket.»
- **La 10c** va después: «leerla y componer el PDF … función para el tutor legal y Dirección, con su
  fila en lecturas_ficha_medica, respetando el bloqueo tras la baja, sin URL pública».
- El método: «Mide abierto, controles negativos y positivo, predicciones antes, una sonda una
  mutación con su arrastre previsto, y el md5 cuando ensayes.»

**La 10a-2, verificada en producción el mismo día** (`~/nido-logs/10/b/verif/`): el registro tiene
`20270127120000` como la última; las seis funciones reescritas llevan su marcador (los de la guarda
posterior) y los tres controles no; las sondas del ensayo cerrado, repetidas sin la migración (ensayo
terminado en RAISE), dan C0–C13 iguales, con el control positivo C8; producción sin tocar después.

### 10b: lo medido abierto (2026-11-18)

Producción, ensayo terminado en RAISE (`~/nido-logs/10/b/abierto/`), predicciones escritas antes, sobre
el alta pendiente real (un niño con un tutor legal). Montaje: los datos del niño y del titular, como
`postgres` (contexto: el tutor los escribe en la app, y las tres altas activas llegaron a `lista` por
esa vía); los servicios y el acuse médico, con la sesión del tutor; ninguna respuesta de imagen.

- **Sin el acuse** (control negativo), `marcar_matricula_lista` con la sesión del tutor: 42501 «falta
  el acuse…». La llamada pasa por las puertas.
- **Con el acuse y sin respuesta de imagen**: el tutor **cierra el alta** (devuelve la matrícula, que
  queda en `lista`). Es el hueco que la decisión manda cerrar.
- **En `lista`**, el tutor cambia el lugar de nacimiento por `actualizar_identidad_nino_tutor`: pasa
  directo, sin cola, y nada lo ata a nada firmado.
- Ninguna tabla ni función de la firma de la ficha.
- Producción, igual que antes.

### 10b: el diseño (propuesta, 2026-11-18)

- **La foto la compone la base**, no el cliente («si la base puede derivar un valor, no lo acepta del
  cliente»): `privado.ficha_canonica(niño, versión)` arma un `jsonb` con lo declarado en los seis
  sitios (el niño, los dos tutores, lo pedagógico, los servicios pedidos, los gastos de gestión, la
  respuesta de imagen de cada tutor y los seis campos médicos descifrados). Versión 1. El hash es el
  sha256 de su texto, calculado en la base. Se guarda cifrada con la clave médica
  (`pgp_sym_encrypt`, como `info_medica_emergencia`) y su hash; en claro, nada.
- **La plantilla del PDF, versionada**: `plantilla_pdf_version` en cada firma (hoy la 1; la compone
  la 10c, que conserva las anteriores).
- **Ver antes de firmar**: `ficha_para_firmar(niño)` devuelve la foto y su hash a quien puede firmar,
  y deja su fila en `lecturas_ficha_medica` (origen `alta`): enseña lo médico descifrado.
- **Firmar es finalizar, en una transacción**: `firmar_ficha(niño, hash_visto, nombre, trazo, ip,
navegador)` (tutor legal) y `registrar_firma_ficha_presencial(niño, hash_visto, nombre, ip,
navegador)` (Dirección en persona, sin el superusuario, sin trazo, rol `admin`). Con un cerrojo por
  niño, recomponen la foto: si su hash no es el que se vio, `ficha_cambiada` (algo cambió entre ver y
  firmar). Guardan la firma y, con la matrícula pendiente, cierran con las puertas de
  `marcar_matricula_lista`; si una falla, no queda ni la firma.
- **Un cambio invalida la firma, sin triggers en las seis tablas**: la firma vale mientras la foto
  recompuesta tenga su hash. Un cambio en cualquier dato de la foto la deja sin valor sin que nadie
  tenga que acordarse de marcarla; un dato que no esté en la foto no la invalida, que es lo mismo
  que no estar firmado. _(**Precisado** el 2026-11-18: la respuesta de imagen está en la foto
  pero no en el hash, y cambiarla no invalida nada; ver «La imagen, fuera del hash».)_ Con la firma sin valor, `validar_alta` frena (`firma_invalidada`) y se vuelve
  a firmar (fila nueva). La pantalla lo avisa antes de dejar cambiar (la app de la 10b).
- **`marcar_matricula_lista`** exige, además de lo de hoy, una firma que valga y la respuesta de
  imagen de quien cierra (`privado.respuesta_imagen(usuario, niño)`: su «sí» o su «no» vigente).
- **La tabla, `firmas_ficha`**: niño, centro, quién firmó y en calidad de qué, cómo (`digital` con
  trazo / `presencial` sin él, CHECK), nombre tecleado, IP, navegador, cuándo, versión de la foto,
  versión de la plantilla, la foto cifrada y su hash. Inmutable (trigger). Nace cerrada por columnas:
  la sesión lee quién, en calidad de qué, cómo y cuándo; el trazo, la IP, el navegador y el nombre,
  por `contenido_firmas_ficha` (quien firmó, el tutor legal y la Dirección), y la foto, solo en la
  10c. La fila la ven el tutor legal y la Dirección del centro; la profe y el autorizado, no. Con la
  política `RESTRICTIVE` del bloqueo de la retención. Sin escritura con sesión: solo las funciones.
- **Pedir que se vuelva a firmar**: `pedir_refirma_ficha(niño)` (Dirección), una fila en su propia
  tabla, para que la firma siga sin cambiar nunca. Una firma anterior a la petición deja de valer.
  Nada automático.
- **No se audita por trigger**: es inmutable y es su propio histórico (como `consentimientos`), y así
  no entra la foto cifrada en `audit_log`. La petición de refirma deja un evento directo.
- **Purga con el niño** (`privado.purgar_nino` y `anular_alta`): la fila se va. El test lo afirma y
  afirma que no queda ningún objeto de la ficha en ningún bucket.
- **Las tres altas ya validadas no firman**: las puertas solo miran el alta pendiente y `validar_alta`
  solo la matrícula en `lista`; hoy no hay ninguna en `lista`.
- **En dos migraciones, como la 8a, la 8b y la 9**: la primera solo añade (la tabla, las funciones,
  la purga y la exportación; la app de antes no la llama) y se aplica antes del despliegue; la
  segunda, después, endurece `marcar_matricula_lista` y `validar_alta`. Si fueran juntas, el
  «Finalizar» de la app de antes dejaría de cerrar.

**Las dos preguntas que hubo** (2026-11-18): la exportación del art. 15 (¿los metadatos o la foto
entera?) y quién puede firmar (¿el tutor legal que puede leer la ficha médica, o cualquiera?).

### Las dos, resueltas (el responsable, 2026-11-18)

«El diseño me gusta, y una pieza en particular: que la firma valga solo mientras la foto
reconstruida siga dando su hash, sin triggers en las seis tablas. Eso convierte «invalidar la firma»
en una propiedad en vez de en seis sitios que alguien puede olvidar. Adelante con las migraciones.»

1. **La exportación: los metadatos sí, la foto no, y DICE que la copia existe.** Literal: «Quién
   firmó, cuándo, cómo, las dos versiones y el hash. La foto entera no: su contenido ya va en el
   mismo export en vivo, y duplicar los datos de salud en cada descarga es crear otra copia que
   proteger sin dar nada nuevo.» «el export tiene que DECIR que existe una copia firmada y cómo
   obtenerla. Si no, un titular que lea su export no sabe que ese documento existe, y el art. 15 es
   el derecho a saber qué se trata, no solo a recibir un volcado. Y es importante de verdad cuando
   los datos vivos ya no son los firmados: ahí la copia firmada contiene cosas que el export no
   muestra.»
   _(Precisado el 2026-11-18, «Los dos huecos»: en la 10b-1 el export dice que la copia existe y de
   qué fecha es; el «cómo obtenerla» entra en la 10c, con la forma de entregarla.)_
2. **Firma solo el tutor legal que puede ver la ficha médica.** Literal: «Nadie firma lo que no puede
   leer». Y: «MIDE CUÁNTOS TUTORES LEGALES HAY HOY SIN puede_ver_info_medica, y dime si el permiso le
   nace puesto a un tutor legal o se lo tiene que dar Dirección.» «cuando no pueda firmar, la
   pantalla lo dice claro —que no tiene acceso a la ficha médica y que se lo pida a Dirección—, no
   un error opaco. Y Dirección ve en su lista a los tutores legales sin ese permiso cuyo alta está
   esperando firma, igual que ve quién está sin SIP.»

**Medido el mismo día** (producción, solo lectura; `~/nido-logs/10/b/permiso/`):

- **Hoy, 0 tutores legales sin el permiso**: los 6 vínculos vivos de tutor legal (4 principales, 2
  secundarios) lo tienen a `true`.
- **Le nace puesto.** La columna `permisos` tiene `'{}'` por defecto, y el `true` lo pone quien crea
  el vínculo: los tres caminos de la app que lo crean (aceptar la invitación, `crear_vinculo` e
  invitar o completar el alta en `crear_o_anadir_a_familia`) pasan `permisosDefault`, que al tutor
  legal le da todos los permisos y al autorizado ninguno. `crear_o_anadir_a_familia` guarda `'{}'` si
  le llega NULL; ningún camino de la app se lo manda.
- **Dirección se lo puede quitar** (`vinculos_admin_all` y el privilegio de columna), pero ninguna
  pantalla lo hace hoy. Por eso el caso se atiende aunque hoy no haya ninguno: la pantalla y la
  lista de Dirección, en la app de la 10b.

### La imagen, fuera del hash (el responsable, 2026-11-18)

1. **La foto guarda las dos respuestas.** Literal: «Si solo guardara la del firmante, la foto
   mentiría: podría decir «sí» cuando el estado real del niño es «no» porque el otro tutor se opuso.
   Una foto que no refleja el estado no sirve como prueba de nada.»
2. **El consentimiento de imagen sale del hash que invalida la firma.** Literal: «el consentimiento
   es revocable en cualquier momento, por derecho, y si su cambio invalidara la ficha firmada, cada
   vez que una madre ejerciera ese derecho la familia tendría que volver a firmar la ficha entera. Eso
   castiga el ejercicio de un derecho y además llena a Dirección de refirmas que no significan nada.»
   «la foto lo REGISTRA —qué respondió cada tutor y cuándo, que es la verdad de aquel momento— pero
   el bloque de imagen no entra en el hash que sella la firma. Cambiar una respuesta de imagen no
   invalida nada.» Y: «revisa si hay algo más dentro del hash que sea revocable por derecho del
   titular. Si aparece otro, mismo tratamiento; si no hay ninguno, dilo y queda cerrado.»
3. **En la app (10b-2), cada tutor legal ve que el otro se ha opuesto.** Literal: «hoy un padre que
   dio el «sí» no entiende por qué su hijo no sale en las fotos, y la respuesta está escondida. No
   hace falta un detalle morboso, basta con que el estado del niño sea visible y se vea que hay una
   oposición.»

**El repaso de lo demás (2026-11-18): no hay otro.** Lo que lleva la foto, bloque a bloque: la
identidad y la gestión del niño, los datos de los tutores, lo pedagógico, lo médico, los servicios
pedidos y los gastos de gestión son datos declarados; su titular puede **rectificarlos** (art. 16),
y rectificar es justo el cambio que la decisión del 2026-11-17 manda volver a firmar. No dependen de
un consentimiento que se retire. La imagen es el único bloque que existe por un consentimiento
(art. 6.1.a y 7.3: retirable en cualquier momento). El acuse médico (`datos_medicos`) también es un
consentimiento, pero no está en la foto. Queda cerrado: solo la imagen sale del hash.

**Cómo queda**: el bloque `imagen` de la foto guarda, por tutor, su respuesta y cuándo la dio
(`aceptado_en`); `privado.ficha_hash` sella la foto sin ese bloque. La foto cifrada lo conserva
entero.

### Los dos huecos (el responsable, 2026-11-18)

Al terminar el export de la 10b-1 salieron dos huecos, y el responsable los resolvió así:

1. **La nota no promete lo que no se puede dar.** Literal: «Pártela: en el 10b-1 la nota dice que
   EXISTE una copia firmada de la ficha y de qué fecha es, que es cierto y es lo que el art. 15 pide
   saber. El «pídesela a la Dirección del centro» entra en el 10c, en el mismo PR que crea la forma
   de entregarla. Decirle hoy a una familia que se la pida a Dirección cuando Dirección no puede
   sacarla genera una solicitud que nadie puede atender, y una solicitud de acceso sin atender tiene
   plazo legal. No es un detalle de redacción.» Y: «compruébame una cosa: que no pueda existir
   ninguna firma antes de que lleguen las pantallas del 10b-2».
2. **`contenido_bloqueado` va en el 10b-3, no en un PR aparte.** Literal: «Esa tabla la estamos
   creando nosotros ahora, y nace sin aparecer en la vista de datos bloqueados que las demás firmas
   sí tienen: eso no es deuda heredada, es un hueco que abrimos hoy. El 10b-3 ya lleva migración,
   así que entra ahí y no se queda colgando de un PR que nadie priorizará.»

**El `EXECUTE` de firmar se queda** (el responsable, 2026-11-18). Medido: con la migración
aplicada, una sesión puede firmar llamando a la API a mano antes de las pantallas de la 10b-2 (el
alta pendiente de producción tiene un tutor legal con el permiso). Literal: «EL EXECUTE SE QUEDA COMO
ESTÁ. Firmar a mano por la API requiere que alguien se lo monte a propósito, y en producción las tres
familias son el buzón de Jose: el riesgo es nulo. Y un GRANT retenido es peor que el problema que
evita: el día del estreno alguien abre la pantalla de firmar, no funciona, y nadie se acuerda de que
hay un permiso esperando. Lo que sí quiero es que el 10b-2 y el 10c vayan pegados, que es lo que de
verdad cierra esto.»

### 10b-2: el diseño (propuesta, 2026-11-18)

Las pantallas, sin migración, sobre las funciones de la 10b-1. Leído en el código de `main`
(b6f8bb49). Hasta la 10b-3, «Finalizar» sigue cerrando sin firma por la base; la app deja de
ofrecerlo.

- **Firmar es el último paso del alta.** Un paso nuevo, `firma`, detrás de todos (también de `sepa`):
  el que hoy es el último deja de llamar a `finalizarAlta` y pasa a «Siguiente». El paso lee
  `ficha_para_firmar` (la foto y su sello; deja su fila en `lecturas_ficha_medica`, origen `alta`, y
  por eso se lee al entrar en el paso, no antes) y la enseña entera, lo médico incluido. Debajo, el
  nombre tecleado y el trazo (`FirmaPad`, como `DocumentosParaFirmar`), y «Firmar y terminar el
  alta». Antes de firmar, las comprobaciones de `finalizarAlta` (la misma lista de lo que falta);
  después, `firmar_ficha` con el sello visto, y sus HINT a la misma lista (`documentos_por_firmar`,
  `datos_nino_por_completar`…) o a su texto (`ficha_cambiada`: «algo ha cambiado desde que la
  abriste; vuelve a leerla»; `imagen_sin_respuesta`; `nada_que_firmar`).
- **El tutor que no puede leer la ficha médica** (`estado_firma_ficha.puede_firmar =
'sin_acceso_ficha_medica'`): el paso no lee nada y dice, en claro, que no tiene acceso a la ficha
  médica y que se lo pida a Dirección («Nadie firma lo que no puede leer»).
- **El alta en papel** (Dirección, `modoDireccion`): el mismo paso, sin trazo, con el aviso de la
  firma en papel, y `registrar_firma_ficha_presencial`. Y en la ficha del niño de Dirección, una
  tarjeta «Ficha firmada»: quién firmó, cuándo y cómo, si vale, y la petición de refirma;
  «Registrar la firma en papel» cuando no hay una que valga, y «Pedir que se vuelva a firmar» cuando
  hay firma (`pedir_refirma_ficha`).
- **El aviso, antes de dejar cambiar nada** («la pantalla lo dice antes de dejar cambiar nada, no
  después»). Con la matrícula en `lista` y la firma vigente, en todos los sitios desde los que se
  cambia un dato sellado: «Revisar o editar» de `AltaCompletadaScreen` pide confirmar antes de abrir
  el asistente («si cambias algo, la firma deja de valer y hay que volver a firmar»), y el asistente
  en `?editar=1` lo repite arriba; la ficha del niño de la familia (lo médico y los gastos) y la de
  Dirección (servicios, gastos, pedagógicos) lo dicen encima de su formulario. Hoy nada de eso mira
  `lista`: todo escribe directo.
- **La firma que dejó de valer**: `AltaCompletadaScreen` y la ficha del niño lo dicen y llevan al
  paso `firma`; en `lista`, `firmar_ficha` firma de nuevo. Con el alta validada, solo si Dirección
  pidió la refirma: la ficha del niño de la familia ofrece firmar.
- **La lista de Dirección** (`/admin/altas`, como «Sin tarjeta sanitaria»): los tutores legales sin
  `puede_ver_info_medica` cuya alta espera la firma (matrícula `pendiente`, o `lista` sin firma que
  valga). `null` si una lectura falla, nunca vacía.
- **Cada tutor legal ve que hay una oposición a las fotos.** La RLS solo le deja leer sus propias
  respuestas, pero con su «sí» vigente y `existe_consentimiento_imagen` en `false` hay un «no» vigente
  de otro (leído del cuerpo de la función: «hay un sí vigente Y ningún no vigente de nadie»). Hoy esa
  pantalla dice «falta la autorización del otro tutor **o** no la autoriza», sin decir cuál; pasa a
  decir que hay una oposición. **Para el tutor que no ha contestado no se puede deducir**: sin «sí»
  propio, `false` es tanto «nadie ha dicho que sí» como «alguien ha dicho que no». Ver la pregunta 1.

**Las preguntas** (2026-11-18):

1. **La oposición, al tutor que no ha contestado.** Para él hace falta leer la respuesta del otro, y
   eso es una función nueva en la base (sí o no: «hay un «no» vigente de otro tutor legal», a los
   tutores legales y a Dirección, sin decir de quién). ¿Va en la migración de la 10b-3, y la 10b-2
   enseña ya la del tutor que dijo que sí; o la 10b-2 lleva su propia migración pequeña?
2. **El alta en papel no puede guardar un «no» a las fotos.** `RespuestaImagenAlta` con `soloSi`
   (el comentario: «el «no» espera a decidir a qué tutor se atribuye») y `otorgar` con `p_tutor` =
   la persona de Dirección. Con la firma, el paso `firma` exige la respuesta de quien firma, y en
   papel la única respuesta que la pantalla deja dar es «sí»: **una familia que en papel no quiere
   fotos solo puede terminar el alta aceptándolas**, lo que la decisión del 2026-11-17 (art. 7.4)
   prohíbe. No está anotado en ningún sitio. ¿Se cierra en la 10b-2 (a qué tutor se atribuye el «no»
   del papel: al titular de la familia, que en el alta en papel puede no tener cuenta) o aparte?

### Las dos de la 10b-2, resueltas (el responsable, 2026-11-18)

1. **La oposición al tutor que no ha contestado va en la 10b-3.** Literal: «LA FUNCIÓN DEL TUTOR QUE
   NO HA CONTESTADO VA EN EL 10B-3. Ya lleva migración, y no vamos a abrir una tercera por una
   función. El 10b-2 cubre al que dijo «sí», que es lo que se puede hacer sin base, y el 10b-3
   completa al que no ha contestado. Van pegados, así que la ventana con el mensaje ambiguo dura lo
   que tarde el despliegue.»
2. **El «no» en papel se cierra en esta tanda.** Literal: «EL «NO» EN PAPEL SE CIERRA EN ESTA TANDA,
   no aparte. Es la misma puerta que cerramos ayer por la vía digital, y dejarla abierta en el papel
   significa que Dirección tendría que teclear un «sí» que la familia no ha dado para poder cerrar
   el alta. Eso es poner a la directora a falsificar un consentimiento por culpa de nuestra
   pantalla.» **A quién se atribuye**: «AL TUTOR LEGAL QUE FIRMÓ EL PAPEL, registrado por Dirección,
   con el papel como prueba y el mismo rol admin que ya usáis en la firma presencial. No es un «no»
   de la directora: es el de la familia, anotado por ella.» **El camino, medido, no inventado**:
   «MIDE CÓMO SE GUARDA HOY EL «SÍ» EN EL ALTA EN PAPEL —a qué tutor se atribuye, y qué pasa si ese
   tutor todavía no tiene cuenta— y el «no» va por ahí mismo. Si resulta que el «sí» en papel se
   atribuye a la directora, o que la tabla exige una cuenta que el tutor no tiene, para y dímelo
   antes de construir: eso cambia la respuesta.» «Si necesita migración, va en el 10b-3 con la otra.
   Si no, en el 10b-2.» Y el comentario de `RespuestaImagenAlta` («el «no» espera a decidir a qué
   tutor se atribuye») se borra: «Un comentario que pregunta algo ya contestado manda al siguiente a
   preguntarlo otra vez.»

**Medido el mismo día: el «sí» en papel se atribuye a Dirección, y la tabla exige una cuenta**
(código de `main` y producción en solo lectura, `~/nido-logs/10/b2/papel/`). Las dos condiciones de
parar se cumplen:

- **En el código**: `otorgarConsentimientoImagenAlta` llama a `otorgar_consentimiento_imagen` con
  `p_tutor` = quien tiene la sesión, y la función lo deja así cuando es Dirección (solo lo cambia por
  el propio uid cuando **no** lo es). En el alta en papel, el «sí» queda a nombre de la persona de
  Dirección. Y `firmar_ficha_comun` exige la respuesta de imagen de quien firma: en papel, la de
  Dirección.
- **En producción**: de los 2 «sí» de imagen (los dos vigentes, `checkbox`, del 2026-08-13), uno es
  de un tutor legal del niño; **el otro es de una cuenta que fue la admin del centro (el rol, hoy
  retirado) y es superusuario de la plataforma, sin vínculo con el niño**, que tiene dos tutores
  legales vivos. Es el único «sí» de ese niño: su indicador de fotos descansa en él.
- **La tabla**: `consentimientos.usuario_id` es `NOT NULL` con FK a `usuarios`: un tutor sin cuenta
  no puede tener una respuesta. Hoy, 0 de 4 tutores vivos sin cuenta.

**Lo que cambia (el responsable, 2026-11-18).** Literal: «el consentimiento en papel se atribuye AL
TUTOR LEGAL QUE FIRMÓ EL PAPEL, nunca a la persona de Dirección. Eso vale para el «sí» y para el
«no». Lo que está hoy en producción es un consentimiento sin titular válido.» Esa primera «no admite
debate». La segunda, el tutor sin cuenta, espera a una medida: «(a) que un consentimiento pueda
apuntar al tutor de la familia (familia_tutores) y no solo a una cuenta; (b) que el alta en papel no
se cierre hasta que el tutor tenga cuenta; (c) que Dirección registre la respuesta con la identidad
del tutor y el papel como prueba, y se vincule cuando acepte la invitación». «MÍDEME EL RADIO DE LA
(a) … Con el número decido.» **El niño concreto**: «no toques ese consentimiento. Lo que yo haría es
revocarlo, porque no lo dio quien tenía que darlo, pero el dato es suyo y la decisión también»: se
pregunta a Jose.

**El radio de la (a), medido** (2026-11-18; cuerpos vivos de producción en solo lectura y código de
`main`; `~/nido-logs/10/b2/radio/`):

- **En la base, 38 piezas nombran `consentimientos`**: 25 cuerpos de función (23 y las dos de sus
  triggers), 4 políticas, 4 índices, 5 restricciones y 2 triggers. **20 de los 25 cuerpos se apoyan
  en `usuario_id`** (filtran, cruzan o escriben por él); 5 solo por el niño o nada
  (`queda_conservado_nino`, `existe_consentimiento_imagen`, `revocar_consentimiento_imagen`,
  `consentimiento_imagen_sync`, y `estado_retencion_nino`, que solo la nombra en un comentario).
  También 3 de las 4 políticas (`bloqueo_retencion`, `consentimientos_self_select`,
  `consentimientos_insert`; la cuarta, `consentimientos_admin_select`, nombra el `usuario_id` de
  otra tabla) y el índice único `consentimientos_un_no_imagen_vigente` (`nino_id, usuario_id`).
- **De las once piezas genéricas, 9 se apoyan en `usuario_id`** (todas salvo `queda_conservado_nino` y
  `estado_retencion_nino`).
- **Qué se rompería con `usuario_id` nulo, leído del cuerpo (sin ensayar):** nada da error; todo
  contesta «nadie». Los ayudantes que reciben el titular (`retenido`, `usuario_olvidado_en`,
  `usuario_olvidado_desde`, `consentimiento_bloqueado`) comparan `= p_usuario_id`, y con NULL dan
  «no». Así:
  - la retención no lo frena (`destruir_firmas_nino` lo destruye con el tutor retenido);
  - la purga del tutor no lo redacta (`purgar_sujeto_db` borra la IP y el navegador por `usuario_id`);
  - el bloqueo tras el olvido del tutor no lo ve;
  - un «no» en papel no se puede retirar (`retirar_no_imagen`, `usuario_id = p_tutor`);
  - el índice único no impide dos «no» (un NULL no choca con otro), y `denegar` no lo encuentra
    después;
  - con «los dos firmantes», el «sí» no cuenta nunca (`tiene_consentimiento_imagen`);
  - la foto de la ficha no dice de quién es la respuesta (`privado.ficha_canonica`);
  - el export lo saca sin «otorgado por».
    Todos fallan en silencio, y casi todos **abiertos contra el tutor**: su olvido, su retención, su
    bloqueo.
- **En la app, 27 ficheros nombran `consentimientos`; 7 leen o filtran por su `usuario_id`**: la
  página del alta, `finalizar-alta`, `respuesta-imagen`, `get-autorizacion-detalle`, `recolectar`
  (el export), `otorgar-imagen-nino` y `get-alta-documentacion`.

**Lo que dice el dato sobre la (b)** (mismas fuentes):

- **El alta en papel ya crea la cuenta del tutor.** «Completar en Dirección» (`completarEnDireccion`
  → `crearTutorDirecto`) le crea la cuenta (`createUser`, sin correo ni contraseña) y la vincula. Sin
  cuenta enlazada queda solo una rama: un email que ya es de una cuenta que ha operado en otro sitio
  (otro centro, el personal, el superusuario), que se invita y no se enlaza hasta que acepta. Y el
  segundo tutor, hasta que acepta su invitación.
- **Hoy, 0 tutores sin cuenta**: 0 de 3 titulares y 0 de 1 segundo tutor.
- **Invitaciones de tutor legal**: 4, 3 aceptadas, todas en menos de 0,2 horas (la media, 0,1), y 1
  caducada sin aceptar. **No es representativo**: son las familias de prueba del buzón de Jose.

**Y una consecuencia para la firma, leída en `20270128120000`:** `firmar_ficha_comun` exige la
respuesta de imagen de `auth.uid()` (línea 527). En la firma en papel esa persona es la de Dirección,
y la firma no guarda qué tutor firmó el papel. Atribuida la respuesta al tutor, la firma en papel de
un alta pendiente se para en `imagen_sin_respuesta`. Para que mire la del tutor que firmó, la firma
presencial tiene que recibir quién es, y eso es la base: la 10b-3.

**La (b), decidida (el responsable, 2026-11-18).** Literal: «La (b). Y tu medida la convierte en la
única razonable … lo peor no es el tamaño sino la dirección en que falla … Todo eso falla CONTRA el
tutor y en silencio, que es la combinación que no aceptamos en 10a-2 y tampoco aquí.» «la (b) no es
una decisión aparte: es la consecuencia de lo que ya decidimos. Firmar exige ser tutor legal con
acceso a la ficha médica, y eso exige cuenta. Si quien firma necesita cuenta, su respuesta de imagen
la tiene también. El alta en papel ya crea esa cuenta en la rama normal, así que no estamos añadiendo
un requisito: estamos escribiendo el que ya existe.» **Las dos ramas raras** (el email de otra
cuenta y el tutor 2 sin aceptar) no cierran el alta, «y eso ESTÁ BIEN siempre que la pantalla lo
diga con nombre: «falta que acepte la invitación», no un error. Un alta que no se cierra con un
motivo legible es un trámite; un alta que se cierra con un consentimiento de la directora es un
documento inválido.» **La 10b-3**: «la firma presencial tiene que saber a qué tutor se atribuye. Hoy
comprueba la respuesta de quien la teclea, que es Dirección, y eso es la raíz de todo esto. Va en el
10b-3 y con su control negativo: una firma presencial sin decir de qué tutor es no debe poder
registrarse.» **Antes de construir**: «que en la rama normal el «sí» y el «no» en papel puedan ir a
la cuenta del tutor con las funciones de hoy. Si resulta que no, dímelo antes.»

**Medido: sí se puede** (2026-11-18, producción, ensayo terminado en RAISE sobre el alta pendiente
real, predicciones escritas antes; `~/nido-logs/10/b2/papel-ensayo/`). Con la sesión de una persona
de Dirección del centro (no superusuario), y el tutor legal con cuenta y vínculo (la rama normal):

|     | Llamada                                                                    | Resultado                                                                             |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| P1  | `otorgar_consentimiento_imagen(niño, p_tutor = el tutor, …, 'presencial')` | pasa; el «sí» vigente es del tutor (`presencial`); la respuesta de Dirección, ninguna |
| P2  | `denegar_consentimiento_imagen(niño, p_tutor = el tutor, …, 'presencial')` | pasa; el «sí» del tutor se retira y queda su «no»                                     |
| P3  | `retirar_denegacion_imagen(niño, el tutor)`                                | pasa, y deja su fila `imagen_no_retirado` en `audit_log`                              |
| N1  | `denegar` con `p_tutor` = la propia Dirección                              | 22023, HINT `no_es_tutor_legal`                                                       |
| N2  | `otorgar` con `p_tutor` = la propia Dirección                              | **pasa**: el «sí» queda a nombre de Dirección                                         |
| N3  | el tutor con su sesión, `otorgar` con `p_tutor` = Dirección                | pasa, y la fila es del tutor (la función le pone su uid)                              |

Producción, igual después (2 filas de imagen, 0 rastros nuevos). **N2 es la raíz en la base**:
`otorgar` no mira que `p_tutor` sea tutor legal del niño (`denegar` sí). La 10b-2 deja de pasarle a
Dirección; **la 10b-3 lo cierra en la base**, con N2 como control negativo, junto a la firma
presencial con el tutor.

**N2 es una puerta, no un detalle de atribución** (el responsable, 2026-11-18). Literal: «cualquiera
con rol de Dirección puede autorizar la imagen de un niño del que no es nada, y ese «sí» basta para
que el niño salga en las fotos. No es solo un dato mal atribuido, es una puerta. Que se cierre en el
10b-3 me vale porque va pegado, pero que en el cuerpo del PR quede escrito así, como puerta y no como
detalle de atribución.» Y el patrón: «el «no» comprueba que el titular sea tutor legal y el «sí» no.
Una mitad sabía hacerlo bien, como /export/me frente a /export/nino, o como la rama de Dirección que
no comprobaba el centro. Cuando encuentres una comprobación en un lado, mira siempre el otro.»

**La firma en papel de la ficha va con la 10b-3** (decisión de diseño, 2026-11-18, por la medida de
arriba). Hasta la 10b-3, `registrar_firma_ficha_presencial` mira la respuesta de imagen de quien la
teclea, y desde la 10b-2 esa persona ya no tiene ninguna: con la pantalla en la 10b-2, ninguna alta
en papel pendiente se podría firmar. Así que la 10b-2 no ofrece la firma en papel de la ficha: el
alta en papel termina con «Finalizar», como hoy (la base aún no exige la firma), con la respuesta de
imagen ya a nombre del tutor que firmó el papel. La pantalla de la firma en papel (el paso del alta y
«Registrar la firma en papel» en la ficha de Dirección) llega con la 10b-3, con la función que
recibe el tutor. «Pedir que se vuelva a firmar», en la 10b-2.

**La otra cara de N2, leída al construir la 10b-2** (2026-11-18, «cuando encuentres una comprobación
en un lado, mira siempre el otro»): `firma_imagen_sync`, el trigger que convierte la firma de una
autorización de imagen en el «sí», deja pasar a quien firma **en persona y es Dirección del centro**
(`metodo_firma = 'presencial'` y rol `admin`/`directora`), y el «sí» queda a nombre del firmante: de
Dirección, como el de N2. Leído del cuerpo de `20270127120000`, sin ensayar. Es base: va a la 10b-3
con N2, medido abierto antes.

**Las dos, confirmadas** (respuesta del responsable, 2026-11-18). Literal:

1. «La firma en papel al 10b-3, de acuerdo: no tiene sentido construir una pantalla que la base va a
   rechazar. Dos condiciones: que el 10b-3 vaya pegado, y que si en ese hueco Dirección cerrara un
   alta en papel sin firma, quede cubierta por «pedir que se vuelva a firmar», porque las altas ya
   validadas no firman hacia atrás y un alta cerrada en esa ventana se quedaría sin ficha firmada
   para siempre. Compruébalo y dilo en el PR.»
2. «firma_imagen_sync al 10b-3 con N2, y mídelo allí: lo tienes leído del cuerpo, no ensayado. Es
   la misma puerta por otra entrada, y conviene que las dos caigan con su control negativo en el
   mismo PR, para que quede claro que no era un caso suelto sino un patrón.»

**Comprobado: hoy NO queda cubierta** (ensayo en producción terminado en RAISE, 2026-11-18, guarda
de md5 sobre `pedir_refirma_ficha`, `firmar_ficha_comun`, `puerta_firma_tutor` y `firma_ficha`;
predicciones escritas antes; `~/nido-logs/10/b2/refirma-sin-firma/`). Sobre un niño con la matrícula
`activa` y 0 firmas, copiado del log:

```
N1 | tutor firma sin refirma | P0001 no hay nada que firmar HINT=nada_que_firmar
R1 | dir pide refirma | P0001 la ficha no estÃ¡ firmada HINT=sin_firma
C+ | cuentas tras meter la refirma | firmas=0 refirmas=1
C+ | tutor firma con refirma | PASA true
C+ | cuentas | firmas=1 refirmas=1
```

El lado de firmar ya contempla la ficha que nunca se firmó (con 0 firmas le basta cualquier
refirma); el de pedir no la deja pedir (`pedir_refirma_ficha` exige una firma previa, `sin_firma`).
Una mitad bien y la otra no. Mientras el alta está en `lista` el tutor aún puede firmar (la base lo
deja sin refirma); en cuanto pasa a `activa`, nadie. **No es solo la ventana**: en producción hay hoy
3 matrículas `activa`, las 3 sin ficha firmada, y 0 refirmas (lectura del mismo día): esas tres
están ya en ese caso. **Va en la 10b-3**: `pedir_refirma_ficha` acepta la ficha sin firma, con R1 de
control negativo (hoy `sin_firma`, después pasa) y C+ por la función (sin meter la fila a mano). Y la
tarjeta de Dirección ofrece «Pedir que se firme» también cuando no hay firma; en la 10b-2 no lo
ofrece, porque la base lo rechazaría.

**La 10b-3 cierra el punto 3 entero** (decisión del responsable, 2026-11-18, al ver el libro de
familia). Literal: «Lo del libro de familia es el hallazgo de esta vuelta y encaja donde ya íbamos:
el 10b-3 no exige solo la firma y la respuesta de imagen, exige en la BASE todo lo que la app exige
para cerrar el alta. Es el punto 3 que quedó pendiente desde el 12 de noviembre, y estamos tocando
esa función de todas formas. Lista: la firma válida, la respuesta de imagen, el libro de familia y
los DNI de los tutores. Mide CADA UNO abierto antes de cerrarlo, uno por uno, y dime cuáles resultan
estar ya exigidos: tú mismo me dijiste que «los documentos sí los exige la base (4b-2)», y el libro de
familia resulta que no, así que no me fío de la generalización ni para los DNI. El número que quiero
es cuántos de los cuatro están abiertos de verdad. Con eso el cierre del alta deja de depender de que
nadie llame a la API por fuera, que es lo que llevamos toda la serie cerrando.»

De dónde salió (CI, 2026-11-18, la sonda que quita el gate de `firmarFichaNino`): con el libro de
familia sin subir, la firma cerró el alta (`lista`). «Los documentos» del 4b-2 eran los **del centro**
(`documentos_centro`, las normas), no los del alta (libro de familia y DNI): la frase generalizaba un
nombre. La medida, una por una:

**Medido: 3 de los 4 están abiertos** (2026-11-18; producción, ensayo terminado en RAISE, guarda de
md5 sobre `marcar_matricula_lista` y `privado.tutor_completo`, predicciones escritas antes, las
siete acertadas; `~/nido-logs/10/b2/punto3/`). Sobre el único alta `pendiente`, completada dentro de
la transacción (niño, titular, acuse médico, servicios, respuesta de imagen, libro); cada caso quita
UNA cosa en su subtransacción y el tutor llama a `marcar_matricula_lista`. Copiado del log:

```
C0 | sin completar | 42501 falta el acuse de confidencialidad de datos medicos HINT= | estado=pendiente
C+ | todo puesto, 0 firmas (A1: la firma) | PASA 75a531aa-8486-446e-85ca-66aaa583747b | estado=lista
A2 | sin la respuesta de imagen | PASA 75a531aa-8486-446e-85ca-66aaa583747b | estado=lista
A3 | sin libro de familia | PASA 75a531aa-8486-446e-85ca-66aaa583747b | estado=lista
A4a | sin el PDF del DNI del titular | P0001 faltan datos de los tutores por completar HINT=datos_tutor_por_completar | estado=pendiente
A4b | sin el nÃºmero del DNI del titular | P0001 faltan datos de los tutores por completar HINT=datos_tutor_por_completar | estado=pendiente
A5+ | segundo tutor completo, con DNI | PASA 75a531aa-8486-446e-85ca-66aaa583747b | estado=lista
A5 | segundo tutor sin el PDF del DNI | P0001 faltan datos de los tutores por completar HINT=datos_tutor_por_completar | estado=pendiente
```

- **Abiertos de verdad: la firma, la respuesta de imagen y el libro de familia.** La 10b-3 los
  cierra en `marcar_matricula_lista`, cada uno con su caso de este ensayo como control negativo.
- **Ya exigido: el DNI de los tutores**, número y PDF, del titular y del segundo si lo hay
  (`privado.tutor_completo`, fase 6). La 10b-3 no lo toca; su control se queda como está.
- Una primera pasada leyó `estado` en la misma expresión que la llamada y salió `pendiente` donde
  había pasado (Postgres evaluó la subconsulta antes); repetido con las dos lecturas en sentencias
  separadas, lo de arriba. La primera, en `ensayo-1-estado-leido-antes.log`.

**El estado transitorio entre la 10b-2 y la 10b-3, escrito a propósito** (confirmado por el
responsable el 2026-11-19). Literal: «entre este PR y el 10b-3 la base todavía no exige la firma, así
que un alta puede cerrarse sin ficha firmada por la API. Es el estado transitorio que ya decidimos,
pero quiero que esté escrito, porque es exactamente la clase de hueco que dentro de un mes alguien
encuentra y no sabe si era a propósito.» Lo que dice el ensayo de arriba: el tutor llama a
`marcar_matricula_lista` con todo puesto y 0 firmas, y el alta pasa a `lista` (caso `C+`). La app no
lo ofrece (la 10b-2 cambia «Finalizar» por firmar), pero una llamada directa a la API cierra el alta
sin ficha firmada, y lo mismo sin la respuesta de imagen o sin el libro de familia. **Es a propósito
y dura hasta la 10b-3**, que lo cierra en `marcar_matricula_lista` con esos casos como control
negativo. Mientras tanto, a un alta cerrada así no se le puede pedir que vuelva a firmar
(`pedir_refirma_ficha` → `sin_firma`); también lo abre la 10b-3.

**Pedir la firma de cualquier alta sin ficha firmada** (decisión del responsable, 2026-11-19; corrige
el alcance de «Las tres altas ya validadas no firman hacia atrás», del 2026-11-17). Literal: «EN EL
10B-3: Dirección puede pedir la firma de CUALQUIER alta que no tenga ficha firmada, no solo refirmar
una que ya la tenía. Hoy la refirma exige una firma previa y eso deja fuera dos casos que importan:
las altas cerradas en esta ventana; las tres altas ya validadas. Y fíjate en lo que eso cambia de lo
que decidí el 17: «las ya validadas no firman hacia atrás» seguía siendo correcto como regla —no se
les obliga—, pero no tenía que significar que Dirección no PUEDA pedírselo si quiere. Con esto, el
«no retroactivo» pasa a ser una decisión de la directora en vez de un muro del sistema, que es como
debería haber estado desde el principio. Déjalo escrito así, con la corrección fechada. Mídelo
abierto antes, como todo: hoy pedir firma a un alta sin firma da sin_firma, y eso es el control
negativo del arreglo.»

- **La regla, corregida el 2026-11-19:** ninguna alta validada está obligada a firmar la ficha hacia
  atrás (eso sigue igual), y **Dirección puede pedir la firma de cualquier alta sin ficha firmada**,
  cuando quiera. El «no retroactivo» es una decisión de la directora, no un muro del sistema.
- **Por qué importa:** sin esto, el estado transitorio no es transitorio para el alta que cae dentro:
  cerrada sin firma, se queda sin ficha firmada para siempre. Y las 3 `activa` de hoy están ya ahí.
- **Medido abierto** (2026-11-18, `~/nido-logs/10/b2/refirma-sin-firma/`, el bloque de «Las dos,
  confirmadas»): `R1 | dir pide refirma | P0001 la ficha no está firmada HINT=sin_firma`. Ese R1 es el
  control negativo del arreglo: la 10b-3 lo repite en su ensayo antes de la migración (`sin_firma`) y
  después (pasa), y el tutor firma por la función, sin meter la fila a mano.
- **En la 10b-3:** `pedir_refirma_ficha` acepta el alta sin firma previa; la tarjeta de Dirección
  ofrece «Pedir que se firme» también sin firma; el test que hoy afirma `sin_firma` (nombrado como el
  hueco) se pone rojo y se reescribe al estado bueno.

**Los dos tutores con cuenta no podían cerrar el alta desde la app** (hallazgo del 2026-11-18 al
construir el test de la 10b-2; existe en `main` desde la fase 6, #526, 2026-11-13). El gate de la
app daba «no se pudo leer» (`{ ok: false }` → `alta.errors.finalizar_fallo`) si no veía los datos
personales de algún tutor. Pero la regla de la fase 6 oculta los del otro tutor en cuanto tiene
cuenta («en cuanto tiene cuenta, el tutor 1 deja de ver sus datos personales»): no es un fallo de
lectura, es la regla. Así que en toda familia con los dos tutores con cuenta, «Finalizar» fallaba, y
desde la 10b-2 también la firma. Medido en producción (solo lectura, `~/nido-logs/10/b2/dos-cuentas/`):
el alta `pendiente` de hoy no tiene segundo tutor (no la afecta); 2 de las 3 `activa` tienen dos
tutores con cuenta: la próxima así no habría podido cerrar.
**Arreglo en la 10b-2 (decisión de diseño mía, 2026-11-18, a revisar por el responsable):** el tutor
con cuenta PROPIA que no es quien cierra no lo juzga la app; lo juzga la base (`tutor_completo`,
SECURITY DEFINER, medido arriba: A4a, A4b y A5 frenan), que frena con `datos_tutor_por_completar` y la
pantalla lo nombra (`faltanDeHint` → `tutor1`, `tutor2`). La regla del 2026-11-12 («Una lectura que
falla no se lee como «no hay»») sigue: si la que no se lee es la fila de quien cierra, no se cierra.

**Aprobado, y censo** (responsable, 2026-11-18). Literal: «El arreglo es el correcto: dejar al otro
tutor a la base, que lo ve con permisos de dueño y ya lo comprueba con tutor_completo, y seguir sin
cerrar cuando la fila ilegible es la del que cierra. Apruébalo como está. PERO ESTO NO ES UN BUG
SUELTO, ES UNA CONSECUENCIA DE MI DECISIÓN DE LA FASE 6, y lo que me preocupa es lo que no hemos
visto. La regla única cerró los datos del otro tutor, y al menos un sitio de la app leyó ese «no tengo
permiso» como «no se pudo leer» y se rindió. Eso es el patrón de los 454 por la puerta de atrás: no un
fallo de red, sino un permiso que ahora dice no. CÉNSALO, acotado: todos los sitios de la app que leen
datos de OTRO tutor, y qué hacen cuando la lectura no devuelve lo que esperaban. Dime el número y
cuántos de ellos se rinden, se quedan en blanco o lo cuentan como «falta». El radio de 17 ficheros
que mediste en la fase 6 era de quién LEE esas columnas; esto es otra cosa: qué hacen con el no. Si
aparece más de uno, lo arreglamos todo en este PR, porque lleva cinco días en producción y es el
mismo defecto.»

**El censo: qué hace la app con el «no» de la fase 6** (2026-11-19, leyendo cada sitio). Primero las
formas de leer los datos de otro tutor, para no contar con un solo patrón: la función
`tutores_de_familia` (`ve_personales`), la función `telefonos_familia_de_nino` (el teléfono lo ve
siempre la familia: no dice «no» por la regla), el bucket `dni-tutores` (`puede_ver_dni_tutor`), por
su nombre y por la constante `BUCKET_DNI_TUTORES` (la primera búsqueda, por el texto del bucket, se
dejaba cinco ficheros que usan la constante), y el lector común `leerTutoresDeNino`. Las columnas
abiertas de `familia_tutores` no dependen de qué tutor lee. **20 ficheros de la app** (sin tests):

- **Se rendía ante el «no» de la regla: 1.** El gate (`comprobarAlta`), por dos entradas:
  «Finalizar» y, desde la 10b-2, la firma. Arreglado (arriba).
- **Se quedaba en blanco: 0. Lo contaba como «falta»: 0.** (El gate lo habría contado como «falta»
  —`tutorCompleto` sobre los campos ocultos— si no se hubiera rendido antes.)
- **La confusión al revés, un fallo leído como la regla: 1.** El lector `leerTutoresDeNino` ignoraba
  el error de `tutores_de_familia`: todo `ve_personales` en falso y `leidos: true`. Con el arreglo del
  gate eso habría pasado a «lo juzga la base». Arreglado: `personalesLeidos`, que miran el gate (sin
  él, no se cierra) y la pantalla del alta (solo dice «lo gestiona el otro» si la lectura funcionó).
- **Lo distinguen bien: 3.** La pantalla del alta (`legibles` y `gestionaElOtro`; `PasoTutor` no
  pinta formulario ni el DNI de quien no se lee), `guardarDatosTutor` (no escribe una fila que no
  gestiona: correcto) y la subida del DNI (la base y Storage lo rechazan, 403).
- **No les llega nunca el «no»: 15.** Leen como Dirección (`gestiona_tutor` le da sí siempre: el
  avance de las altas, la documentación del alta, la cola, el detalle de la familia y su página),
  con el servicio (las dos invitaciones del tutor 2, el export, la cola al aplicar, las altas sin
  terminar, el olvido y lo fiscal), solo columnas abiertas (los nombres en la ficha que se firma) o
  el teléfono (`telefonos-familia`).

Controles negativos, en unit, con las predicciones escritas antes: sin el arreglo del gate, 2 rojos
de 4 (los predichos); sin el del lector, 2 rojos. La primera vez salió 1 de los 2 predichos: el test
del gate con la función fallida pasaba igual porque la fila propia ilegible ya frenaba sola; rehecho
con todas las filas ajenas (como Dirección en papel), da los 2.

**La variante nueva, y una mutación que repetir** (responsable, 2026-11-19). Literal: «PERO EL SEGUNDO
ES UNA VARIANTE QUE NO TENÍAMOS ESCRITA, y es más peligrosa que la original. Un fallo leído como
AUSENCIA deja un hueco visible: «no hay nadie autorizado», «sin libro de familia». Un fallo leído como
REGLA —«lo gestiona el otro tutor»— no deja hueco: deja una explicación plausible que nadie va a
cuestionar. Si yo veo «sin libro de familia» sospecho; si veo «lo gestiona el otro tutor» me lo creo.
Apúntalo como variante del patrón de los 454, con este caso, y que quede claro para cuando ataquemos
el censo: hay que buscar las dos formas, y la segunda no se encuentra mirando valores vacíos. Y REPITE
UNA MUTACIÓN, no las doce: la que cubre el lector común, porque personalesLeidos cambió DESPUÉS de la
ronda 3.» Y, sobre el test: «que corra solo contra la base efímera del CI. Si ese test pudiera
ejecutarse alguna vez apuntando a producción, un runner que muera entre el revoke y el finally deja la
función sin permisos en producción. Compruébalo antes de subirlo».

**Comprobado: no lo impedía la construcción.** La guarda de la suite (`comprobarBdLocal`) mira la URL
de la API (`NEXT_PUBLIC_SUPABASE_URL`), no `DB_URL`, que es con lo que `comoPostgres` entra como
`postgres`; y se salta a mano con `RLS_ALLOW_REMOTE=1`. Hoy ningún `.env.local` define `DB_URL` (en
la CI sale de `supabase status`), pero eso es una circunstancia, no una garantía. Cerrado en
`comoPostgres`: solo `127.0.0.1` o `localhost`, sin salida de emergencia. Vale para todo lo que los
tests hacen como `postgres`, no solo para este REVOKE.

### 10b-3: el encargo, lo medido abierto y el orden (2026-11-19)

**El encargo** (el responsable, 2026-11-19). Literal, resumido en sus seis puntos: «1 · EL CIERRE DEL
ALTA, en la base: firma válida, respuesta de imagen y libro de familia [...] Cada uno con su control
negativo. 2 · N2 Y SU OTRA CARA [...] cualquiera con rol de Dirección autoriza la imagen de un niño
del que no es nada. Y firma_imagen_sync hace lo mismo por otra entrada [...] mídelo. Las dos caen con
su control negativo en este PR, y en el cuerpo escritas como puerta, no como detalle de atribución.
3 · LA FIRMA PRESENCIAL DICE DE QUÉ TUTOR ES [...] Control negativo: una firma presencial sin decir de
qué tutor es no debe poder registrarse. 4 · PEDIR LA FIRMA DE CUALQUIER ALTA SIN FICHA FIRMADA [...]
el test de la 10b-2 que afirma ese hueco se reescribe aquí al estado bueno. 5 · firmas_ficha EN
privado.contenido_bloqueado. 6 · LA FUNCIÓN PARA EL TUTOR QUE NO HA CONTESTADO.» Y: «Mide abierto cada
una antes de cerrarla [...] Y dime el orden de aplicación: con seis cosas dentro quiero saber qué va
antes del despliegue y qué después, y por qué.»

**Medido abierto** (producción, 2026-11-19; ensayo terminado en RAISE, nacido de la plantilla, guarda
de md5 sobre las 12 funciones vivas, predicciones escritas antes; `~/nido-logs/10/b3/abierto/`, 34 de
34 como se predijo en la tanda 2; la 1.ª no llegó a medir S1 por un CHECK de la preparación). N es el
alta `pendiente`, T su tutor legal, D la admin del centro, X una profe sin vínculo, O un niño `activa`
con dos tutores legales, A y B. Copiado del log (los uuid, abreviados):

```
C+ | T firma la ficha | PASA … | estado=lista | firmas=1 | presenciales=0 | refirmas=0
A1 | marcar con todo y 0 firmas | PASA … | estado=lista | firmas=0
A2 | marcar sin la respuesta de imagen de T | PASA … | estado=lista | firmas=0
A3 | marcar sin libro de familia | PASA … | estado=lista | firmas=0
A4 | marcar sin el número del DNI del titular | P0001 … HINT=datos_tutor_por_completar | estado=pendiente
V1 | validar_alta de una lista sin firma | PASA … | estado=activa | firmas=0
N2a | D otorga a su propio nombre | PASA … | respuesta(D)=si
N2b | D otorga a nombre de X (profe) | PASA … | respuesta(X)=si
N2c | D deniega a nombre de X (profe) | 22023 … HINT=no_es_tutor_legal | respuesta(X)=NULL
S1 | D firma presencial la autorización de imagen | PASA … | «sí» vigentes de D=1
S1+ | T firma digital la autorización de imagen | PASA … | «sí» vigentes de T=1
P1 | D registra la presencial sin respuesta propia | P0001 … HINT=imagen_sin_respuesta
P1+ | D con un «sí» propio registra la presencial | PASA … | estado=lista | firmas=1 | presenciales=1
R1 | D pide la firma de N sin firma | P0001 la ficha no está firmada HINT=sin_firma
R1+ | D pide la firma de N firmada | PASA … | refirmas=1
B1 | nino: clave firmas_ficha | id de la firma | … | false | false | firmas=1 | true
B2 | usuario T: clave firmas_ficha | id de la firma | … | false | false
O0 | B con «sí», A con «no»: existe | respuesta(B) | PASA false | respuesta(B)=si
O1 | nadie ha contestado: B pregunta | PASA false | respuesta(B)=NULL
O2 | A dijo «no», B no ha contestado: B pregunta | PASA false | respuesta(B)=NULL
```

- **N2 tiene dos caras, las dos abiertas:** a su propio nombre (N2a) y **a nombre de cualquiera** (N2b,
  una profe sin vínculo con el niño). El «no» del mismo par ya lo frena (N2c).
- **`firma_imagen_sync` es la misma puerta por otra entrada (S1):** la firma presencial de Dirección
  sobre una autorización de imagen escribe un «sí» a nombre de Dirección. `firmas_autorizacion` no
  tiene dónde decir de qué tutor es esa firma.
- **La firma presencial de la ficha mira a quien la teclea (P1) y no dice de quién es (P1+):** con un
  «sí» propio de Dirección, se registra y cierra el alta.
- **El punto 5 tiene un matiz:** la purga del niño **borra** `firmas_ficha` (`privado.purgar_nino`,
  10b-1), así que la rama «niño» de la vista de bloqueados no tendría nunca filas. El hueco con filas
  es el del **tutor olvidado con el niño vivo**: `firma_bloqueada` le oculta su firma por
  `bloqueo_retencion` y ni `contenido_bloqueado` ni `datos_bloqueados` la enseñan (B2). Entran las
  dos ramas, por simetría con las demás firmas, y el test mide la del tutor.
- **Producción hoy** (solo lectura, `~/nido-logs/10/b3/vivas/estado.log`): 1 `pendiente` (sin libro),
  3 `activa`, 0 en `lista`, 0 firmas de ficha, 0 refirmas, 0 autorizaciones de imagen por niño, y 1 «sí»
  de imagen vigente de alguien sin vínculo de tutor legal (el de la antigua admin). _(Decidido el
  2026-11-19, abajo: «El «sí» de la antigua admin».)_

**La precisión de N2: quién registra y quién es titular** (el responsable, 2026-11-19, recordando una
premisa de Jose). Literal: «UNA MADRE PUEDE TRAER LA DOCUMENTACIÓN EN PAPEL Y LA DIRECTORA SUBIRLA EN SU
NOMBRE, indicando que tiene el consentimiento escrito. Eso es legítimo y tiene que seguir funcionando.
[...] QUIEN REGISTRA puede ser Dirección. Eso no se toca. QUIEN ES TITULAR del consentimiento tiene que
ser un TUTOR LEGAL DEL NIÑO. Eso es lo que hoy no se comprueba. [...] quiero verlo como CONTROL
POSITIVO de este cierre, no solo como un caso más. Lo que se rechaza es el titular que no es tutor
legal del niño: la propia Dirección (tu caso D) y la profe sin vínculo (tu caso X). Esos dos son los
controles negativos. Si lo implementas como «el llamante tiene que ser el titular», rompes la premisa
de Jose y el alta en papel deja de funcionar. [...] Es la misma distinción que ya hiciste en la fase 6
entre quién escribe y de quién son los datos.»

- **La regla:** la comprobación es sobre el **titular** (`p_tutor` después de resolverlo), nunca sobre
  quien llama. Dirección sigue registrando el «sí» y el «no» del tutor, presencial y a su nombre.
- **El control positivo, medido el mismo día** (tanda 3 del mismo ensayo; el camino bueno no estaba
  en las dos primeras: P1 es la firma presencial de la ficha, no esto). Copiado del log:

```
N2+ | D registra el «sí» de T, presencial, a su nombre | PASA … | respuesta(T)=si | presencial a nombre de T=1 | a nombre de D=0
N2- | D registra el «no» de T, presencial, a su nombre | PASA … | respuesta(T)=no
```

Los dos tienen que seguir pasando con N2 cerrada; N2a (Dirección) y N2b (la profe) son los
controles negativos.

- **`firma_imagen_sync`, con la misma regla:** la firma presencial de una autorización de imagen la
  registra Dirección y **no dice de qué tutor es**, así que su titular sería Dirección (S1). Se
  rechaza por eso, no por quién la registra; el papel sigue entrando por `otorgar` con el tutor como
  titular (N2+).

**Cómo se cierra cada una** (propuesta, 2026-11-19):

1. `marcar_matricula_lista`, con la matrícula `pendiente`, exige: una firma de la ficha que valga
   (`privado.firma_ficha_vigente`; HINT `ficha_sin_firmar`), la respuesta de imagen **del tutor de esa
   firma** (el firmante en la digital, el tutor nombrado en la presencial; HINT `imagen_sin_respuesta`)
   y el libro de familia (HINT `libro_familia_por_subir`). `firmar_ficha` ya inserta la firma antes
   de llamarla, así que firmar sigue cerrando. `validar_alta` exige una firma que valga
   (`ficha_sin_firmar`). Controles negativos: A1, A2, A3 y V1; A4 se queda como control positivo.
2. `otorgar_consentimiento_imagen` exige que el **titular** sea tutor legal del niño (no quien llama),
   con la misma comprobación y el mismo 22023 `no_es_tutor_legal` que `denegar`. Control positivo:
   N2+ (y N2-); controles negativos: N2a y N2b. `firma_imagen_sync`
   rechaza la firma presencial de una autorización de imagen (22023 `no_es_tutor_legal`): la firma no
   dice de qué tutor es, y el «sí» en papel ya tiene su camino a nombre del tutor (`otorgar` con
   `p_tutor`). La app deja de ofrecerla para ese tipo. Control negativo: S1. En producción no hay
   ninguna autorización de imagen por niño, así que no corta nada en uso.
3. `registrar_firma_ficha_presencial(niño, tutor, …)`: el tutor es obligatorio, tiene que ser tutor
   legal del niño con cuenta, y su respuesta de imagen es la que se mira. `firmas_ficha.tutor_id`
   (nueva, FK `RESTRICT` a `usuarios`; CHECK: la presencial la lleva, la digital no) guarda de quién
   es. Sin tutor no se registra (control negativo: P1+ con la firma de antes, y sin tutor).
4. `pedir_refirma_ficha` deja de exigir una firma previa (control negativo: R1); el tutor firma por
   la función, sin meter la fila a mano. La tarjeta de Dirección ofrece «Pedir que se firme» también
   sin firma.
5. `privado.contenido_bloqueado` y `privado.datos_bloqueados` con `firmas_ficha`, en las dos ramas,
   sin la foto cifrada (la foto es de la 10c). Control negativo: B2.
6. `oposicion_imagen(niño)`: sí o no, «hay un «no» vigente de un tutor legal del niño que no es quien
   pregunta», a los tutores legales del niño y a Dirección, sin decir de quién. Control: O1 contra O2.

**El orden de aplicación** (propuesta, 2026-11-19): **dos migraciones, una antes y otra después del
despliegue de la app de la 10b-3.**

- **Antes del despliegue** (`…_feat_ficha_puertas`): 2, 3, 4, 5 y 6. Ninguna rompe la app de la 10b-2
  que está en producción: el «sí» en papel ya va a nombre de un tutor legal (`titularRespuestaImagen`)
  y el «sí» del tutor, a su nombre; la app de la 10b-2 no llama a `registrar_firma_ficha_presencial`;
  `pedir_refirma_ficha` solo se abre; lo 5 y lo 6 solo añaden. N2 se cierra así lo antes posible.
- **Después del despliegue** (`…_feat_alta_exige_ficha_firmada`): 1. La app de la 10b-2 termina el
  alta en papel con «Finalizar» (`marcar_matricula_lista` sin firma): con el cierre aplicado antes de
  que llegue la pantalla de la firma presencial, Dirección no podría cerrar ninguna alta en papel.
  Y un alta que quedó en `lista` sin firma no se podría validar hasta que la app enseñe por qué y
  ofrezca pedir la firma. En producción hoy no la frena nada: 0 altas en `lista` y la `pendiente`
  está incompleta.
- La segunda se ensaya con la primera aplicada (en serie), con su guarda previa sobre el md5 de lo que
  deja la primera.

**El «sí» de la antigua admin** (el responsable, 2026-11-19; Jose le dejó la decisión). Literal: «va
revocado DENTRO de la primera migración, como operación de datos, con el comentario de por qué y la
medición antes y después en el cuerpo del PR». Y: «que al revocarlo no quede nada colgando —ninguna
publicación con ese niño etiquetado y el indicador en false—».

- **Por qué:** N2 cierra la puerta para lo que entre desde ahora y no toca lo ya escrito; ese «sí» es
  justo lo que N2 impide, y era el único del niño: lo daba por autorizado para fotos sin que ninguno de
  sus dos tutores legales lo hubiera dicho.
- **Cómo:** en `20270129120000`, antes de su guarda posterior. Se revoca (`revocado_en`), no se borra, y
  el indicador lo recalcula su trigger. La fila se elige por su condición (un «sí» vigente cuyo titular
  no es tutor legal del niño), no por su id: el repo es público. Su guarda: tiene que ser exactamente
  una, con su titular sin rol vivo y con el de admin del centro borrado, y sin fotos del niño
  etiquetadas; después, ninguna fuera de un tutor legal y el indicador en false. Si no, la migración
  entera para. En la base del CI no hay ninguna: avisa y sigue.
- **Medido** (producción, 2026-11-19): antes, 1 fila, indicador true, único «sí» del niño, 0 «no», 0
  etiquetas; en el ensayo, después, 0 fuera de un tutor legal, la fila revocada, indicador false, 0
  etiquetas. Cada defensa de su guarda, rota por separado, para la migración.

**R4 del export por el esquema, no por el nombre** (el responsable, 2026-11-19, en este PR). Las dos
`firmas_ficha.tutor_id` pusieron rojo el recuento de reglas de `columnas-recolectar.test.ts`
(`expected 183 to be 181`): la lista escrita a mano que decía qué columna es de persona
(`autor|firmante|usuario…_id`) no las conocía, y entraban como un id corriente, en verde. Las palabras
del responsable: «Añadir "tutor" a la lista desbloquea hoy y deja el mismo fallo esperando al
siguiente nombre». Lo decidido:

- **La clase la decide la base:** una columna es de persona si tiene clave ajena a `usuarios`,
  `familia_tutores` o `auth.users` (`src/test/rls/columnas-de-persona.ts`), en
  `export-columnas.rls.test.ts`. Las listas por nombre de los dos tests unit (`columnas-recolectar` y
  `columnas-export`, que tenía el mismo defecto) se quitan.
- **La pieza que lo hace correcto** (en palabras del responsable, «la pieza buena es la tercera»):
  cada uuid sin clave ajena que no sea la clave primaria TIENE QUE ESTAR DECIDIDO, con su porqué, y
  uno nuevo sin decidir pone el test rojo. «Sin eso, cambiar el nombre por el esquema solo habría
  movido el punto ciego». Los cinco de hoy, con su motivo escrito **donde se declaran**
  (`UUID_SIN_CLAVE`), no aquí: «quien añada la sexta leerá eso y no la documentación».
- **`consultaBase` hereda la condición de `comoPostgres`:** solo `127.0.0.1` o `localhost`, sin
  variable de entorno que lo desactive. «Negarse sin DB_URL no basta, porque DB_URL puede apuntar a
  cualquier sitio».
- **Control negativo:** una tabla nueva, creada y deshecha en una transacción como `postgres`, con una
  columna de persona de nombre que ninguna lista conoce: la base la reconoce.
- Medido antes (2026-11-19, producción en solo lectura): en `recolectar`, 25 por el nombre y 26 por
  la clave ajena (la de más, `usuarios.id`), ninguna perdida; en `export_datos_sujeto`, 39 y 37: las
  2 de menos son `olvido_solicitudes.tutores_legales` (un `uuid[]`, sin clave ajena posible), que
  entra decidida. Uuid sin clave ajena fuera de la clave primaria: 5.

### 10b-3, verificada en producción (2026-11-19)

Aplicadas y registradas por Jose (`20270129120000` y `20270130120000`; en el registro, las dos
versiones, sin nombre ni sentencias, como la `20270128120000`). Medido en solo lectura y en un
ensayo terminado en RAISE (`~/nido-logs/10/c/verifica-b3/`, predicciones antes):

- **Las 13 funciones que crean las dos migraciones son las del fichero commiteado**: el cuerpo vivo,
  sin los CR que mete el SQL Editor, da el mismo md5 que el cuerpo del fichero en `origin/main` (13
  de 13; el comparador dice DISTINTO con un cuerpo mutado). Las md5 de los ficheros, `b570933b…` y
  `a6359ccc…`.
- **Las seis puertas, cerradas**, con los casos de los dos ensayos cerrados (52 de 52 líneas como se
  predijo): A1-A5, V1 y V- (el cierre y validar); N2a, N2b y S1 (N2 por las dos entradas); Pn, Pd y
  Px (la presencial sin tutor legal); R1 (pedir la firma sin firma) pasa; B1-B4 (el bloqueo); O1-O5
  (la oposición). Los controles positivos pasan: N2+, N2-, N2t, S1+, P+, C+, V+, RA.
- **El «sí» de la antigua admin, revocado y sin nada colgando**: revocado el 2026-11-19 a las
  16:29 UTC; «sí» fuera de tutor legal = 0; el indicador del niño `false`, igual a
  `tiene_consentimiento_imagen`; 0 «sí» vigentes, 0 etiquetas, 0 publicaciones con el niño. Y 0 niños
  cuyo indicador no sea el de la regla.
- Después del ensayo, producción sin tocar (1 alta pendiente, 0 firmas, 0 refirmas).

### 10c: el encargo, lo medido abierto y la condición de la (C) (2026-11-19)

**El encargo** (el responsable, 2026-11-19), literal: «Leer la ficha firmada va por una FUNCIÓN,
abierta al tutor legal y a Dirección. El autorizado no, la profe tampoco. Cada lectura deja su fila
en lecturas_ficha_medica con un origen nuevo, y respeta el bloqueo tras el curso de la baja. NADA DE
URL PÚBLICA. El PDF se sirve desde el servidor, o con un enlace de segundos, no el de una hora del
mandato. Ese fue uno de los motivos por los que descartamos guardar el fichero. El PDF se compone
desde la foto descifrada y la PLANTILLA VERSIONADA que guarda la firma. Comprueba que con la versión
guardada se compone el mismo documento: esa es la condición que sostiene la opción (C), y si no se
cumple, la (C) no vale y hay que hablarlo. Y ahora sí, el export añade cómo obtenerla: el «existe una
copia firmada» que ya pusiste se completa con el «pídesela a la Dirección del centro», porque ya
habrá forma de dársela. El test de la purga: que la fila se va con el niño y que no queda ningún
objeto de la ficha en ningún bucket.» Y el método: «Mide abierto, controles negativos y positivo, una
sonda una defensa con su arrastre previsto, y el md5 cuando ensayes.»

**Medido abierto** (producción, 2026-11-19; ensayo terminado en RAISE, nacido de la plantilla, guarda
de md5 sobre las 5 funciones de las que dependerá la lectura; `~/nido-logs/10/c/abierto/`, 13 de 13
como se predijo). Con una firma real de T dentro del ensayo (C+): T y Dirección leen
`contenido_cifrado` → 42501 (A1, A2); `contenido_firmas_ficha` trae el trazo y no la foto (A3); el
CHECK de `lecturas_ficha_medica` no admite un origen nuevo (A4); firmar no deja ningún fichero en
storage (15 objetos antes y después, A5). En el catálogo, solo dos funciones nombran la foto: la que
la escribe y `contenido_bloqueado`, que la deja fuera. **La copia existe y nadie puede sacarla**:
hoy el «pídesela» del export generaría una solicitud que nadie puede atender.

**La condición de la (C), medida antes de escribir la plantilla** (pdf-lib 1.17.1, el mismo
documento con texto, tildes y un PNG; `scratchpad/det/compone.cjs`): con las opciones por defecto,
dos composiciones seguidas dan **bytes distintos** (el control negativo: pdf-lib escribe la fecha de
creación en los metadatos); con `updateMetadata: false`, **el mismo sha256** en procesos separados,
otra hora, otro huso (`Pacific/Auckland`, `America/New_York`) y otro idioma. Se cumple con cuatro
condiciones, y cada una la sostiene algo:

1. **La plantilla no lee nada vivo**: ni las traducciones (`messages/`), ni `Intl` ni `toLocale*`
   (dependen de la versión de ICU de Node), ni el logo ni el nombre del centro, ni los helpers
   compartidos de `src/shared/lib/pdf` (cambian por otros documentos). Sus textos van dentro, en
   castellano; las fechas, a mano y en UTC. Lo sostiene un test que lee el fichero.
2. **La entrada es la de la firma**: la foto descifrada, y la función comprueba que da el sello
   guardado (`ficha_hash` = `contenido_sha256`) antes de devolverla; si no, no hay copia.
3. **Cada versión se conserva**: la plantilla de la firma se elige por `plantilla_pdf_version`; la
   versión que pone la base (`privado.ficha_plantilla_pdf_version`) tiene que existir en el registro
   de plantillas. Lo sostiene un test.
4. **El generador fijado**: un test dorado compone la v1 desde una foto fija y compara su sha256
   con el escrito. Si alguien toca la v1 o actualiza pdf-lib y cambia un byte, se pone rojo: entonces
   se decide (una v2, o comprobar que es el mismo documento), no se reescribe el número.

**Lo que no cubre**: el trazo es el PNG que se guardó; un texto con caracteres fuera de Latin-1
(WinAnsi, la fuente estándar) sale con «?», como en los demás PDF de la casa.

**Los textos del registro de lecturas, preguntados a la base** (el responsable, 2026-11-19). Al añadir
el origen `ficha_firmada` salió que `datos_bloqueados` (20261211120000) no tenía texto en ningún idioma
y el test de los textos seguía en verde: leía los valores del CHECK solo de la migración que creó la
tabla. Literal: «Si has hecho que el test pregunte a la BASE por todos los orígenes vivos y exija texto
en los tres idiomas para cada uno, entonces está cerrado de verdad. [...] es el mismo cambio que
acabamos de hacer con R4 por el esquema en vez de por una lista. Su control negativo: un origen nuevo
sin texto tiene que poner el test rojo sin tocar nada más.» Mi primer arreglo había sido a medias (el
texto, y el test leyendo la última migración que escribe el CHECK: otra lista, que depende de cómo
está escrito). Ahora `src/test/rls/lecturas-textos-del-check.rls.test.ts` lee del catálogo de la base
del CI los CHECK de `rol_lector`, `origen` y `campos`, exige que la app conozca exactamente esos
valores y que cada uno tenga texto en es, en y va, con su control negativo dentro (un origen nuevo en
el CHECK, en una transacción que se deshace, sale sin texto en los tres). El test unit se queda con
los textos de lo que la app conoce.

### Fase 10, por PRs

1. **10a-1**: el valor `imagen_denegada` en `consentimiento_tipo`, solo.
2. **10a-2**: el «no» de la imagen. `denegar_consentimiento_imagen` (cada tutor el suyo); el «sí»
   de un tutor retira solo su propio «no»; el «no» de otro lo retira solo Dirección, con su rastro;
   las siete funciones del «sí» miran que no haya un «no» vigente de nadie; `registrar_consentimiento`
   lo rechaza. La app:
   la pregunta de la imagen con sus dos respuestas en el paso del niño, el avance y el aviso de
   `finalizarAlta` piden respuesta, y la ficha del niño ofrece cambiarla.
3. **10b**: la ficha firmada. Tabla propia cerrada por columnas, la foto cifrada de los seis
   sitios (los seis campos médicos incluidos), el hash, la versión del texto canónico y la de la
   plantilla del PDF, firmar y firmar presencial, `marcar_matricula_lista` exige la firma y la
   respuesta de la imagen, un cambio en `lista` invalida la firma (la pantalla lo avisa antes),
   `pide_refirma`, exportación y purga. **En tres PR** (2026-11-18, por tamaño; el orden de
   aplicación es el de la 8a, la 8b y la 9):
   - **10b-1**: la migración `20270128120000` (solo añade: las dos tablas, la foto, las funciones
     y la purga), la exportación desde la app (`recolectar.ts`, que lee con la sesión de quien
     exporta), los tipos, los tests y la documentación. Se aplica antes de mergear. La nota del
     export dice que la copia firmada existe y de qué fecha es, sin «pídesela» («Los dos huecos»).
   - **10b-2**: las pantallas: firmar en el último paso del alta, el aviso antes de cambiar un dato
     firmado, pedir refirma, el aviso al tutor sin acceso a la ficha médica, la lista de Dirección y
     que el tutor legal que dijo «sí» vea que otro se ha opuesto a la imagen. Y la respuesta de
     imagen del alta en papel, a nombre del tutor legal que firmó el papel (2026-11-18). _La firma en
     papel de la ficha pasa a la 10b-3_ («La firma en papel de la ficha va con la 10b-3»).
   - **10b-3**: la segunda migración, después del despliegue de la 10b-2: `marcar_matricula_lista`
     exige la firma que vale y la respuesta de imagen de quien cierra, y `validar_alta`, la firma.
     Y `firmas_ficha` en la vista de datos bloqueados (`privado.contenido_bloqueado` y lo que la
     acompaña), como las demás firmas («Los dos huecos», 2026-11-18). Y lo del 2026-11-18: la firma
     presencial dice de qué tutor legal es y mira su respuesta de imagen (control negativo: sin
     tutor, no se registra), con su pantalla; `otorgar_consentimiento_imagen` exige que el titular
     sea tutor legal del niño (la puerta de N2, con N2 de control negativo) y lo mismo
     `firma_imagen_sync` con la firma presencial; y la función que le dice al tutor que no ha
     contestado que hay una oposición («Las dos de la 10b-2, resueltas», 1) Y `pedir_refirma_ficha` sin firma previa: Dirección pide la firma de **cualquier** alta sin ficha
     firmada (las 3 `activa` de hoy y la que se cierre antes de la 10b-3), con R1 de control
     negativo («Las dos, confirmadas», 2026-11-18; «Pedir la firma de cualquier alta sin ficha
     firmada», 2026-11-19). `firma_imagen_sync` se mide abierto **en la
     10b-3** y cae con N2 en el mismo PR, cada una con su control negativo. La 10b-3 va pegada.
     Y **el punto 3 entero** en `marcar_matricula_lista`: todo lo que exige el gate de la app, en la
     base (la firma que vale, la respuesta de imagen, el libro de familia y los DNI de los tutores),
     cada uno medido abierto antes («La 10b-3 cierra el punto 3 entero», 2026-11-18).
4. **10c** (pegada a la 10b-2, decisión del 2026-11-18): leer la ficha firmada (tutor legal y Dirección, con su fila en `lecturas_ficha_medica` y
   el bloqueo tras la baja) y el PDF que compone el servidor. Y en el mismo PR, el «cómo
   obtenerla» de la nota del export («Los dos huecos», 2026-11-18).

## Orden de la serie

Diez fases, en este orden. De la 5 en adelante todas tocan `purgar_sujeto_db`, `privado.purgar_nino`
y la exportación del art. 15 (las funciones de la serie de retención, ADR-0064). Cada PR parte de la
**definición viva** de esas funciones, no de la que haya en esta spec.

| Fase | Pieza                             | Qué hace                                                                        | Estado |
| ---- | --------------------------------- | ------------------------------------------------------------------------------- | ------ |
| 1    | SEPA                              | En varios PRs (abajo)                                                           | ✅     |
| 2    | Pantalla de altas en proceso      | Ver «Fase 2: la pantalla de altas en proceso»                                   | ✅     |
| 3    | Documentos del centro versionados | Base: tabla de versiones con hash, firmas con `RESTRICT`, bucket propio         | ✅     |
| 4    | Presupuesto y normas, para firmar | El gate exige la firma de la versión vigente de cada documento obligatorio; P-6 | ✅     |
| 5    | Campos del niño                   | Campos fijos; la configuración por centro, con el segundo centro (P5-7)         | ✅     |
| 6    | Campos de tutores                 | Con el test de la purga contra el catálogo de columnas                          | ✅     |
| 7    | SIP                               | Número en `ninos`, imagen en su bucket                                          | ✅     |
| 8    | Servicios en el alta              | La fecha de incorporación (8a) y la petición de media pensión (8b)              | ✅     |
| 9    | Gastos de gestión                 | Paso del alta y el cobro que marca Dirección (la renovación, fuera: 2026-11-16) | ✅     |
| 10   | Firma de la ficha                 | Resumen de los datos, hash y firma                                              |        |

Los documentos obligatorios (DNI de los tutores, SEPA, libro de familia) entran dentro de la serie.

### Fase 1, por PRs

| Pieza                                  | Alcance                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Migración                                                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Esta spec                              | La primera fuente escrita de la serie                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | No                                                                                                               |
| «Omitir» de verdad (#459)              | El gate de `finalizarAlta` deja de exigir `sepa`, se corrige el texto de la pantalla y se añade el primer test de `finalizarAlta`, con control negativo                                                                                                                                                                                                                                                                                                                                                                                                        | No (`marcar_matricula_lista` no exige mandato)                                                                   |
| El fichero del banco (#461)            | `MndtId` y `EndToEndId` ≤ 35, concepto `centro · niño · mes` sin tildes, el generador rechaza los largos, fixtures con la forma real                                                                                                                                                                                                                                                                                                                                                                                                                           | No                                                                                                               |
| El `MsgId` (#462)                      | Sale de la marca del fichero, no de la hora de la descarga                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | No                                                                                                               |
| La fecha de cobro (#464, #465, #466)   | Ver «La fecha de cobro»                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Sí                                                                                                               |
| Reabrir remesas (#475–#478, #484–#486) | Ver «Reabrir una remesa» y su «Diseño»: recibos enviados a pendiente, remesa a borrador sin la marca, solo la admin, el aviso con familias e importe, su fila en `audit_log`; el fichero de cada versión guardado en privado con su registro y plazo fiscal en el barrido; marcar enviada por función y con el fichero                                                                                                                                                                                                                                         | Sí: la función, el marcador en `remesas_proteger`, las dos tablas, el bucket, el barrido y la clave de la pasada |
| El mandato v2 (#487, #488, #489)       | CID en el PDF y en el texto canónico v2, columna con la versión del canónico (los existentes en v1), NIF y dirección del titular, los tres caminos que crean mandatos (alta, `/family/domiciliacion`, presencial de Dirección) y el aviso en los datos bancarios del centro. Sin CID del centro no se firma ningún mandato (2026-11-04). En tres PRs: la base (#487: las columnas, registrar y sustituir con los datos del v2 y sin CID cerradas, fuera de `audit_log`, en el export, y el CID de prueba de CEI Ejemplo), la app (#488) y sin v1 nuevos (#489) | Sí: `20261229120000` (con la operación del CID de prueba) y `20261230120000`                                     |
| ~~FRST~~                               | **Cancelado el 2026-11-01.** Era FRST en el primer cobro de cada mandato y RCUR en los siguientes. El Rulebook procesa FRST como RCUR (AT-M006): marcarlo no cambia nada en el banco. Se emite RCUR siempre                                                                                                                                                                                                                                                                                                                                                    | No                                                                                                               |

### Fase 2, por PRs

La pantalla (#491), reenviar y cancelar la invitación del segundo tutor (#492), la cola que lo invita
(#493) y la invitación del segundo tutor es de la familia (#494).

### Fase 3, por PRs

3a, documentos y versiones (#496, #497) · 3b, las firmas (#499) · 3c, la pantalla de la admin (#501).

### Fase 4, por PRs

4a, la base (#502) · 4b, la familia firma en el alta (4b-1 #510, 4b-2 #511, 4b-3 #513) · 4c, firmar
fuera del alta y lo pendiente en el inicio de Dirección (#514) · 4d, la refirma (#515).

### Fase 5, por PRs

5a, la base (`20270112120000`, #516) · la puerta de identidad (`20270113120000`, #518) · 5b, las
pantallas y lo obligatorio al cerrar el alta (`20270114120000`, #519 y #520) · el autorizado lee solo
lo suyo (`20270115130000`).

### Entre la 5 y la 6, por PRs

Las lecturas por función del autorizado, primera de dos (`20270115120000`, #522) · el autorizado lee
solo lo suyo (`20270115130000`, #521) · las cuatro de gravedad media y baja (`20270125120000` y la
segunda, después del despliegue).

### Fase 6, por PRs

Los datos del tutor y su puerta (`20270117120000` y `20270118120000`, #526).

### Fase 7, por PRs

La tarjeta sanitaria (`20270119120000` antes del despliegue y `20270119130000` después, #527).

### Fase 8, por PRs

8a, la fecha de incorporación (`20270120120000` antes del despliegue y `20270120130000` después,
#528) · el prorrateo del mes de incorporación (`20270121120000`, #529) · 8b, la petición de
servicios (`20270122120000` antes del despliegue y `20270122130000` después, #530).

### Fase 9, por PRs

9a, la base (`20270123120000`, antes del despliegue, #531) · 9b, el alta (`20270124120000`, después
del despliegue, #532).

## Estado

- [x] Fase 1 · [x] Fase 2 · [x] Fase 3
- [x] Fase 4: [x] 4a (#502) · 4b: [x] 4b-1 (#510) · [x] 4b-2 (#511) · [x] 4b-3 (#513) · [x] 4c (#514) · [x] 4d (#515)
- [x] Fase 5: [x] 5a (#516) · [x] la puerta de identidad (#518) · [x] 5b (#519, #520) · [x] el autorizado lee solo lo suyo (#522, #521)
- [x] Fase 6 (#526) · [x] Fase 7 (#527)
- [x] Fase 8: [x] 8a, la fecha de incorporación (#528) · [x] el prorrateo del mes de incorporación (#529) · [x] 8b, la petición de servicios (#530)
- [x] Fase 9: [x] 9a, la base de los gastos de gestión (#531) · [x] 9b, el alta (#532)
- [ ] Fase 10

## Referencias

- ADR-0049 (F11-G, documentos del alta), ADR-0050 (cuotas, recibos y remesas; acreedor en
  `centros`), ADR-0063 (plan de recibos; FRST fuera, línea 121, que ya decía que RCUR vale en el primer cobro), ADR-0064 (plazos de conservación).
- `docs/follow-ups.md` — «Secuencia SEPA FRST / primera-vez», cancelada el 2026-11-01.
- Código: `src/features/alta/actions/finalizar-alta.ts`, `src/features/alta/components/PasoSepa.tsx`,
  `src/features/alta/lib/mandato-sepa.ts`, `src/features/alta/lib/mandato-pdf.ts`,
  `src/features/remesas/lib/generar-pain008.ts`, `src/features/remesas/lib/preparar-remesa.ts`.
