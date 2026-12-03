import { describe, expect, it } from 'vitest'

import { comoPostgres } from './documentos-centro-fixture'

/**
 * La forma (d) en la columna (decisiones de Jose del 2026-12-03, `docs/specs/fallos-leidos-c/decisiones/`): un
 * DEFAULT de columna que guarda un valor como si alguien lo hubiera elegido, cuando nadie lo eligió. El censo C quitó
 * catorce (`20270226120000`): los siete del censo y los siete que salieron al escribir este guard. Los que quedan
 * están aquí, cada uno con por qué NO es la forma (d):
 *  · ESTADO_INICIAL: el primer estado de un ciclo, que nadie elige (borrador, pendiente…);
 *  · VACIO: un contenedor vacío o un cero de contador;
 *  · MARCA_DE_SISTEMA: una marca que pone el sistema, no una elección de nadie;
 *  · SIEMPRE_SE_MANDA: todos sus escritores la mandan (se nombran), así que el DEFAULT no decide nada;
 *  · SIN_ESCRITOR: nadie inserta en la tabla hoy;
 *  · DUDOSA: medida, y con la duda escrita; la decide el responsable (informe del PR 2, 2026-12-03).
 *
 * Un DEFAULT nuevo, uno que cambia de valor o uno que desaparece pone esto rojo: quien lo toca escribe aquí su motivo,
 * o lo quita. Los técnicos (ids, `now()`, `created_at`/`updated_at`, secuencias) no entran: mismo filtro que la
 * medida de producción del 2026-12-03 (79 filas, 65 tras la migración). Mide la base efímera (`comoPostgres`).
 */
type Categoria =
  | 'ESTADO_INICIAL'
  | 'VACIO'
  | 'MARCA_DE_SISTEMA'
  | 'SIEMPRE_SE_MANDA'
  | 'SIN_ESCRITOR'
  | 'DUDOSA'

const DECLARADOS: Record<string, { defecto: string; categoria: Categoria; motivo: string }> = {
  'acuses_alta.metodo': {
    defecto: "'checkbox'::text",
    categoria: 'SIN_ESCRITOR',
    motivo:
      'Nadie inserta: no hay ninguna función ni ningún .insert, y el INSERT se le quitó a authenticated en 20270109120000:133-134',
  },
  'anuncios.erroneo': {
    defecto: 'false',
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'publicar-anuncio.ts:69 la omite; es una marca de corrección, no una elección',
  },
  'aulas_curso.capacidad': {
    defecto: '12',
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'create-aula.ts:47 (zod obligatorio, aula.ts:10) y copiar-config-curso.ts:106 la copia del origen',
  },
  'autorizaciones.datos': {
    defecto: "'{}'::jsonb",
    categoria: 'VACIO',
    motivo: 'Ninguna de las 7 inserciones la manda; jsonb vacío de partida',
  },
  'autorizaciones.es_plantilla': {
    defecto: 'false',
    categoria: 'MARCA_DE_SISTEMA',
    motivo:
      'gestionar-autorizacion.ts:71 y :156 la omiten (son instancias de salida); la pone el flujo, no una persona',
  },
  'autorizaciones.estado': {
    defecto: "'borrador'::autorizacion_estado",
    categoria: 'ESTADO_INICIAL',
    motivo: "'borrador' es el primer estado; además las 7 inserciones lo mandan explícito",
  },
  'autorizaciones.firmantes_requeridos': {
    defecto: "'uno_principal'::politica_firmantes",
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'Lo mandan las 7 inserciones de la app (crear-imagen.ts:107, crear-medicacion.ts:126, crear-recogida.ts:125, gestionar-autorizacion.ts:71/156/220/308); en crear-imagen, crear-medicacion y gestionar-autorizacion:304 se deriva de ninos.requiere_ambos_firmantes',
  },
  'autorizaciones.texto_definitivo': {
    defecto: 'false',
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'Lo fija el flujo (true al publicar, false en borrador); las 7 inserciones lo mandan',
  },
  'autorizaciones.texto_version': {
    defecto: "'v0-pendiente'::text",
    categoria: 'ESTADO_INICIAL',
    motivo:
      "'v0-pendiente' es el texto aún sin definir; las 7 inserciones lo mandan (gestionar-autorizacion.ts:71/156/220)",
  },
  'beca_comedor_desborde.estado': {
    defecto: "'pendiente'::beca_desborde_estado",
    categoria: 'ESTADO_INICIAL',
    motivo:
      "generar_recibos_mes (20270218:810) y cobrar_recibo_con_cheque (20261119:406) lo omiten; 'pendiente' es el primer estado",
  },
  'beca_comedor_desborde.origen': {
    defecto: "'beca'::text",
    categoria: 'MARCA_DE_SISTEMA',
    motivo:
      "generar_recibos_mes:810 lo omite ('beca') y cobrar_recibo_con_cheque:406 manda 'cheque'; es la procedencia",
  },
  'beca_comedor_elegibilidad.activa': {
    defecto: 'true',
    categoria: 'SIEMPRE_SE_MANDA',
    motivo: 'Upsert en elegibilidad.ts:56 con activa: z.boolean() obligatorio (beca-comedor.ts:33)',
  },
  'beca_comedor_elegibilidad.fecha_alta': {
    defecto: "((now() AT TIME ZONE 'Europe/Madrid'::text))::date",
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'Fecha de Madrid del sistema; el upsert de elegibilidad.ts:56 la omite',
  },
  'beca_comedor_tramo.estado': {
    defecto: "'pendiente'::beca_tramo_estado",
    categoria: 'ESTADO_INICIAL',
    motivo: "cargas-beca.ts:135 y el restoRows de resolver-desborde.ts:197 mandan 'pendiente'",
  },
  'beca_comedor_tramo.origen': {
    defecto: "'normal'::beca_tramo_origen",
    categoria: 'MARCA_DE_SISTEMA',
    motivo:
      "La procedencia la manda cada flujo: 'normal' (cargas-beca.ts:135), 'resto' (resolver-desborde.ts:196)",
  },
  'beca_comedor_transferencia.estado': {
    defecto: "'pendiente'::beca_transferencia_estado",
    categoria: 'ESTADO_INICIAL',
    motivo: "resolver-desborde.ts:285 y resolver_sobrante_cheque (20261119:517) mandan 'pendiente'",
  },
  'beca_comedor_transferencia.origen': {
    defecto: "'beca'::text",
    categoria: 'MARCA_DE_SISTEMA',
    motivo:
      "resolver-desborde.ts:285 lo omite ('beca'); resolver_sobrante_cheque:517 manda 'cheque'; es la procedencia",
  },
  'cambios_pendientes.estado': {
    defecto: "'pendiente'::estado_cambio_pendiente",
    categoria: 'ESTADO_INICIAL',
    motivo:
      "gate.ts:59 y proponer_mandato_sepa (20270203:441) lo omiten; 'pendiente' es el primer estado",
  },
  'campanas_informe.estado': {
    defecto: "'abierta'::estado_campana_informe",
    categoria: 'ESTADO_INICIAL',
    motivo: "gestionar-campana-informe.ts:89 manda 'abierta', el primer estado",
  },
  'centros.idioma_default': {
    defecto: "'es'::text",
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'Único escritor platform_crear_centro (20261104:167) con p_idioma; crear-centro.ts:37 lo pasa del formulario',
  },
  'cita_invitados.estado': {
    defecto: "'pendiente'::rsvp_estado",
    categoria: 'ESTADO_INICIAL',
    motivo:
      "agregar-invitados.ts:100 y crear-cita.ts:125 lo omiten; RSVP 'pendiente' es el primer estado",
  },
  'citas.estado': {
    defecto: "'programada'::cita_estado",
    categoria: 'ESTADO_INICIAL',
    motivo: "crear-cita.ts:89 lo omite; 'programada' es el primer estado",
  },
  'conceptos_cobro.activo': {
    defecto: 'true',
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'crear-concepto.ts:27 vía build-concepto-row.ts:32, con z.boolean() obligatorio (concepto-cobro.ts:81)',
  },
  'conceptos_cobro.tarifa_por_anio_nacimiento': {
    defecto: 'false',
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'crear-concepto.ts:27 vía build-concepto-row.ts:35-36, que la manda siempre; zod obligatorio (concepto-cobro.ts:85)',
  },
  'conversaciones.tipo_conversacion': {
    defecto: "'profe_familia'::tipo_conversacion",
    categoria: 'MARCA_DE_SISTEMA',
    motivo:
      "enviar-mensaje.ts:146 lo omite ('profe_familia'); el tipo lo fija el flujo; abrir-conversacion-admin-familia.ts:154 lo manda",
  },
  'cursos_academicos.estado': {
    defecto: "'planificado'::curso_estado",
    categoria: 'ESTADO_INICIAL',
    motivo: "create-curso.ts:22 manda 'planificado'; platform_crear_centro:174 manda 'activo'",
  },
  'datos_pedagogicos_nino.tiene_hermanos_en_centro': {
    defecto: 'false',
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'Upsert en upsert-datos-pedagogicos.ts:50 con z.boolean() obligatorio (datos-pedagogicos.ts:56)',
  },
  'documentos_centro.obligatorio': {
    defecto: 'true',
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'crear_documento_centro (20270101:266) desde documentos.ts:40 (zod obligatorio, documento.ts:12)',
  },
  'documentos_centro.orden': {
    defecto: '0',
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'crear_documento_centro (20270101:266) desde documentos.ts:41 (zod obligatorio, documento.ts:13)',
  },
  'documentos_centro_versiones.pide_refirma': {
    defecto: 'false',
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'registrar_version_documento (20270111:120) con p_pide_refirma, que versiones.ts:120 manda siempre',
  },
  'eventos.estado': {
    defecto: "'programado'::evento_estado",
    categoria: 'ESTADO_INICIAL',
    motivo: "crear-evento.ts:63 lo omite; 'programado' es el primer estado",
  },
  'eventos.requiere_confirmacion': {
    defecto: 'false',
    categoria: 'SIEMPRE_SE_MANDA',
    motivo: 'crear-evento.ts:63 lo manda desde la casilla de EventoFormDialog.tsx:233',
  },
  'familias.metodo_pago_manual': {
    defecto: 'false',
    categoria: 'MARCA_DE_SISTEMA',
    motivo:
      'false = la directora no lo eligió; solo fijar-metodo-pago-familia.ts:105 la pone a true',
  },
  'firmas_autorizacion.datos': {
    defecto: "'{}'::jsonb",
    categoria: 'VACIO',
    motivo:
      'Las 3 inserciones (crear-medicacion.ts:162, crear-recogida.ts:170, firmar-autorizacion.ts:167) mandan datos',
  },
  'firmas_documentos_centro.metodo_firma': {
    defecto: "'digital'::firma_metodo",
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      "firmar_documento_centro (20270103:268) manda 'digital' y registrar_firma_documento_presencial (:300) 'presencial'",
  },
  'firmas_ficha.firmado_at': {
    defecto: 'clock_timestamp()',
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'privado.firmar_ficha_comun (20270129:299) lo omite; es el reloj',
  },
  'informes_evolucion.estado': {
    defecto: "'borrador'::estado_informe",
    categoria: 'ESTADO_INICIAL',
    motivo: "gestionar-informe.ts:105 manda 'borrador', el primer estado",
  },
  'informes_evolucion.respuestas': {
    defecto: "'{}'::jsonb",
    categoria: 'VACIO',
    motivo: 'gestionar-informe.ts:105 lo omite; el informe nace sin respuestas',
  },
  'lecturas_ficha_medica.campos': {
    defecto: "'{}'::text[]",
    categoria: 'VACIO',
    motivo:
      'Las 4 funciones lo mandan (ficha_para_firmar, get_info_medica_emergencia, leer_ficha_firmada, ver_datos_bloqueados)',
  },
  'lineas_recibo.origen': {
    defecto: "'automatico'::text",
    categoria: 'DUDOSA',
    motivo:
      "generar_recibos_mes, crear_recibo_esporadico (20261223:352) y resolver_devolucion (20261118:149/154) lo omiten; crear_recibo_esporadico guarda 'automatico' en líneas que teclea Dirección",
  },
  'lista_espera.estado': {
    defecto: "'en_espera'::estado_lista_espera",
    categoria: 'ESTADO_INICIAL',
    motivo: "crear-prospecto.ts:56 lo omite; 'en_espera' es el primer estado",
  },
  'mandatos_sepa.estado': {
    defecto: "'activo'::estado_mandato_sepa",
    categoria: 'ESTADO_INICIAL',
    motivo:
      "registrar/sustituir/proponer_mandato_sepa (20270203:273/353/424) mandan 'activo'/'propuesto'",
  },
  'mandatos_sepa.metodo_firma': {
    defecto: "'digital'::firma_metodo",
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'registrar/sustituir/proponer_mandato_sepa mandan p_metodo y los 3 que llaman lo pasan: route.ts:152, mandato-v3-servidor.ts:164, gestionar-domiciliacion-familia.ts:113',
  },
  'mandatos_sepa.version_canonico': {
    defecto: '2',
    categoria: 'MARCA_DE_SISTEMA',
    motivo:
      'La calcula privado.version_y_sello_mandato (v_version, 20270203:244/341/402) y se manda',
  },
  'matriculas.estado': {
    defecto: "'activa'::matricula_estado",
    categoria: 'DUDOSA',
    motivo:
      "Solo cambiar-aula.ts:56 lo omite ('activa', que ahí es lo correcto); el default no es el primer estado del ciclo (el alta usa 'pendiente')",
  },
  'matriculas.fecha_alta': {
    defecto: 'CURRENT_DATE',
    categoria: 'MARCA_DE_SISTEMA',
    motivo:
      'Fecha del registro; la omiten crear_o_anadir_a_familia:468, proponer-matriculas.ts:57 y mutaciones-rollover.ts:141',
  },
  'mensajes.erroneo': {
    defecto: 'false',
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'enviar-mensaje.ts:167/267 la omiten; es una marca de corrección',
  },
  'ninos.puede_aparecer_en_fotos': {
    defecto: 'false',
    categoria: 'MARCA_DE_SISTEMA',
    motivo:
      'Caché derivada de consentimientos (trigger en 20270127:244); false = aún sin consentimiento',
  },
  'olvido_solicitudes.estado': {
    defecto: "'pendiente'::olvido_estado",
    categoria: 'ESTADO_INICIAL',
    motivo:
      "pedir_olvido_nino/pedir_olvido_usuario (20261126:261/313) lo omiten; 'pendiente' es el primer estado",
  },
  'olvido_solicitudes.inmediato': {
    defecto: 'false',
    categoria: 'SIEMPRE_SE_MANDA',
    motivo:
      'Las 5 funciones lo mandan (pedir_/solicitar_olvido_nino/usuario, abrir_purga_cuenta); peticiones.ts:81/103 pasan la casilla del usuario',
  },
  'olvido_solicitudes.pedida_por_centro': {
    defecto: 'false',
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'Derivada del rol (NOT v_tutor / NOT v_propio, 20261126:263/315); la mandan todas',
  },
  'olvido_solicitudes.por_plazo': {
    defecto: 'false',
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'Solo abrir_purga_cuenta (20261207:494) la manda (true); las peticiones la omiten',
  },
  'plantillas_informe.estado': {
    defecto: "'activa'::estado_plantilla_informe",
    categoria: 'ESTADO_INICIAL',
    motivo: "gestionar-plantilla-informe.ts:71 lo omite; 'activa' es el primer estado",
  },
  'plantillas_informe.estructura': {
    defecto: "'[]'::jsonb",
    categoria: 'VACIO',
    motivo: "gestionar-plantilla-informe.ts:71 la manda siempre; '[]' es el contenedor vacío",
  },
  'plantillas_menu_mensual.estado': {
    defecto: "'borrador'::estado_plantilla_menu",
    categoria: 'ESTADO_INICIAL',
    motivo: "crear-plantilla-mensual.ts:48 manda 'borrador', el primer estado",
  },
  'recibos.es_esporadico': {
    defecto: 'false',
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'La mandan las 6 funciones y la app (lineas-recibo.ts:225)',
  },
  'recibos.estado': {
    defecto: "'borrador'::estado_recibo",
    categoria: 'ESTADO_INICIAL',
    motivo: "Todos lo mandan ('borrador' o 'pendiente_procesar')",
  },
  'recibos.total_centimos': {
    defecto: '0',
    categoria: 'VACIO',
    motivo: 'Acumulador que todos mandan a 0 o con su total',
  },
  'recordatorios.erroneo': {
    defecto: 'false',
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'crear-recordatorio.ts:86 la omite; es una marca de corrección',
  },
  'refirmas_ficha.pedida_at': {
    defecto: 'clock_timestamp()',
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'pedir_refirma_ficha (20270129:392) lo omite; es el reloj',
  },
  'remesas.estado': {
    defecto: "'borrador'::estado_remesa",
    categoria: 'ESTADO_INICIAL',
    motivo: "crear-remesa.ts:34 manda 'borrador', el primer estado",
  },
  'retencion_ejecuciones.objetos': {
    defecto: '0',
    categoria: 'VACIO',
    motivo: 'Recuento; barrer-retencion.ts:58 manda u.paths.length',
  },
  'rollover_finaliza.created_by': {
    defecto: 'auth.uid()',
    categoria: 'MARCA_DE_SISTEMA',
    motivo: 'auth.uid(); el upsert de mutaciones-rollover.ts:68 lo omite',
  },
  'usuarios.idioma_preferido': {
    defecto: "'es'::text",
    categoria: 'DUDOSA',
    motivo:
      "handle_new_user (20260513114319:105) lo manda siempre, pero con COALESCE(metadata,'es'); idioma-invitacion.ts:41 pone 'es' de reserva a la cuenta provisional hasta que la persona elige",
  },
  'vinculos_familiares.permisos': {
    defecto: "'{}'::jsonb",
    categoria: 'VACIO',
    motivo:
      "privado.dar_vinculo (20261102:240) la manda; quien llama hace COALESCE(p_permisos,'{}')",
  },
}

/** Los catorce que quitó `20270226120000`: ninguno vuelve a tener DEFAULT. */
const QUITADOS = [
  'biberones.tomado_completo',
  'profes_aulas.tipo_personal_aula',
  'lineas_recibo.cantidad',
  'conceptos_cobro.signo',
  'conceptos_cobro.ambito',
  'conceptos_cobro.aplicacion',
  'conceptos_cobro.tipo_valor',
  'ninos.requiere_ambos_firmantes',
  'ninos.idioma_principal',
  'familias.metodo_pago',
  'asignacion_concepto.cantidad_default',
  'profes_aulas.fecha_inicio',
  'firmas_autorizacion.metodo_firma',
  'consentimientos.metodo_firma',
]

const FILTRO = `
  FROM information_schema.columns c
  JOIN information_schema.tables t
    ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
 WHERE c.table_schema = 'public' AND c.column_default IS NOT NULL
   AND c.column_default !~* '^(gen_random_uuid\\(\\)|now\\(\\)|CURRENT_TIMESTAMP|nextval\\(|timezone\\(|NULL::)'
   AND c.column_name NOT IN ('created_at', 'updated_at', 'id')`

function leer(): Map<string, string> {
  const filas = comoPostgres(
    `SELECT c.table_name || '.' || c.column_name || E'\\t' || c.column_default ${FILTRO} ORDER BY 1;`
  )
    .split('\n')
    .filter(Boolean)
  return new Map(filas.map((f) => f.split('\t') as [string, string]))
}

describe('la forma (d) en la columna', () => {
  it('premisa: el filtro ve DEFAULT de negocio (los declarados existen en la base efímera)', () => {
    const vistos = leer()
    expect(vistos.size, 'premisa: hay DEFAULT de negocio').toBeGreaterThan(50)
    expect(vistos.get('autorizaciones.estado')).toBe("'borrador'::autorizacion_estado")
  })

  it('cada DEFAULT que queda está declarado, con su valor exacto y su motivo', () => {
    const vistos = leer()
    const reales = Object.fromEntries([...vistos.entries()].sort())
    const declarados = Object.fromEntries(
      Object.entries(DECLARADOS)
        .map(([k, v]) => [k, v.defecto] as const)
        .sort()
    )
    expect(reales).toEqual(declarados)
    expect(Object.values(DECLARADOS).every((v) => v.motivo.length >= 20)).toBe(true)
  })

  it('los catorce quitados no vuelven a tener DEFAULT', () => {
    const vistos = leer()
    expect(QUITADOS.filter((k) => vistos.has(k))).toEqual([])
    // Y siguen existiendo (si una columna se renombra, este guard no la daría por quitada en silencio).
    const existen = comoPostgres(
      `SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
         AND table_name || '.' || column_name IN (${QUITADOS.map((k) => `'${k}'`).join(', ')});`
    ).trim()
    expect(existen).toBe(String(QUITADOS.length))
  })
})
