import { NextResponse } from 'next/server'

import { createServiceRoleClient } from '@/lib/supabase/admin'

import { purgarVencidos } from '@/features/olvido/actions/purgar-vencidos'
import { barrerRetencion } from '@/features/retencion/actions/barrer-retencion'
import { barrerAdjuntosHuerfanos } from '@/features/retencion/lib/adjuntos-huerfanos'
import { purgarAuditLog } from '@/features/retencion/lib/audit-log'
import { borrarCuentasOlvidadas, purgarCuentas } from '@/features/retencion/lib/cuentas'
import { purgarExpedientes } from '@/features/retencion/lib/expediente'
import { purgarExportLog } from '@/features/retencion/lib/export-log'
import { destruirFicherosRemesa } from '@/features/retencion/lib/ficheros-remesa'
import { barrerFotosBlogHuerfanas } from '@/features/retencion/lib/fotos-blog-huerfanas'
import { barrerMandatosHuerfanos } from '@/features/retencion/lib/mandatos-huerfanos'
import { destruirFirmas } from '@/features/retencion/lib/firmas'
import { destruirFiscal } from '@/features/retencion/lib/fiscal'
import { purgarLecturasFichaMedica } from '@/features/retencion/lib/lecturas-ficha-medica'
import { purgarListaEspera } from '@/features/retencion/lib/lista-espera'
import { purgarOperativa } from '@/features/retencion/lib/operativa'
import { avisarPlataforma } from '@/features/plataforma/lib/avisos'
import {
  barridosConFallos,
  recuentoDe,
  registrarPasada,
  type RecuentosPasada,
} from '@/features/retencion/lib/pasadas'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Cron de RGPD (F11-A6). Lo dispara **Vercel Cron** (ver `vercel.json`, diario),
 * que añade `Authorization: Bearer ${CRON_SECRET}` a la petición. Ejecuta los
 * barridos service-role:
 *   1. `purgarVencidos()` — olvido a demanda cuya gracia (30 d) ha vencido (A4).
 *   2. `barrerRetencion()` — retención POR TIEMPO (A6): DNIs de recogida y fotos.
 *   3. `purgarLecturasFichaMedica()` — el registro de lecturas de la ficha médica, al vencer su
 *      plazo provisional (20261128120000).
 *   4. `purgarAuditLog()` — audit_log, al vencer su plazo provisional (20261129120000).
 *   5. `purgarExportLog()` — export_log, al vencer su plazo provisional (20261210120000). Las
 *      peticiones de olvido no tienen plazo.
 *   6. `purgarListaEspera()` — los prospectos que no llegaron a alta, al vencer su plazo
 *      provisional (20261130120000).
 *   7. `purgarOperativa()` — la operativa del día a día, al vencer su plazo provisional desde el
 *      final del curso en que se escribió, con sus copias en audit_log (20261203120000).
 *   8. `purgarExpedientes()` — el expediente de los niños de baja, al vencer su plazo provisional
 *      desde la baja: la purga del olvido, con sus ficheros de Storage (20261204120000).
 *   9. `destruirFirmas()` — lo que se conserva por obligación de los niños ya purgados (firmas,
 *      acuses, consentimientos, medicación, autorizaciones, eventos de ámbito niño), al vencer su
 *      plazo provisional desde la baja, sin copia en audit_log (20261207120000). Después del 8:
 *      solo destruye con el niño purgado.
 *  10. `purgarCuentas()` — la cuenta de los tutores y autorizados a los años de la baja de su
 *      último hijo en el centro: la purga del olvido, por una petición «por plazo», sin correo
 *      (20261207120000).
 *  11a. `destruirFicherosRemesa()` — el fichero de cada versión de una remesa, a los años fiscales
 *      de su marca, y los objetos del bucket sin registro (20261220120000). Antes del 11: lo fiscal
 *      de la familia espera a que no quede ningún fichero vivo con un recibo suyo.
 *  11b. `barrerMandatosHuerfanos()` — los ficheros del bucket del mandato que ninguna fila nombra
 *      (una firma cuyo registro no entró), de más de un día: se cuentan y se borran
 *      (20270203120000).
 *  11c. `barrerFotosBlogHuerfanas()` — las fotos del blog que ninguna fila de `media` nombra, de más
 *      de un día: se cuentan y se borran (20270207120000; censo C, la red de «primero el fichero»).
 *  11d. `barrerAdjuntosHuerfanos()` — los ficheros de los 8 buckets de adjuntos que ninguna fila nombra,
 *      de más de un día: se cuentan y se borran; avisan por Sentry los de los buckets con datos
 *      personales o prueba, y siempre un borrado que falla (20270211120000; censo C, #549).
 *  11. `destruirFiscal()` — lo fiscal de las familias a los años de su último recibo pagado (o del
 *      final del curso de la baja, si no pagaron ninguno): recibos, remesas, mandatos y su
 *      documento, becas, tutores, la familia y las fichas anónimas de sus niños, sin copia en
 *      audit_log (20261208120000). Después del 10: espera a que sus tutores estén purgados.
 *  12. `borrarCuentasOlvidadas()` — la cuenta de quien ya no tiene nada en ningún centro, en la BD
 *      y en Auth (20261208120000). Después del 11: espera a que lo fiscal se lleve su perfil, y
 *      del 5: un export que pidió la nombra hasta que vence.
 *
 * `RETENCION_DRY_RUN` (D4): por defecto (sin la var o != 'false') corre en
 * dry-run → registra lo que purgaría SIN borrar. Se pasa a borrado autónomo con
 * `RETENCION_DRY_RUN=false` tras verificar el predicado en producción.
 *
 * El 1 (`purgarVencidos`) NO simula nunca, a propósito: no recibe `dryRun`. El olvido a demanda lo
 * pidió la familia (o la titular en su nombre), la titular lo confirmó y ya pasaron los días de
 * gracia; la simulación es para los plazos que el centro aplica solo. Decisión del responsable
 * (ADR-0064).
 *
 * Cada pasada deja su fila en `retencion_pasadas` (20261213120000), encuentre algo o no: cuándo, en
 * qué modo y el recuento de cada barrido. Es lo que dice desde la base si el cron corre y si borra.
 * El mismo resultado sale en los logs de Vercel. Si la fila no entra, la ruta contesta 500.
 *
 * No está bajo el proxy de locale/auth (matcher excluye `/api`); el único control
 * de acceso es el secreto. Si falta `CRON_SECRET`, responde 401 (fail-closed).
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  const auth = request.headers.get('authorization')
  if (!secret || auth !== `Bearer ${secret}`) {
    return new NextResponse('No autorizado', { status: 401 })
  }

  const dryRun = process.env.RETENCION_DRY_RUN !== 'false'

  const olvido = await purgarVencidos()
  const retencion = await barrerRetencion({ dryRun })
  const lecturasFichaMedica = await purgarLecturasFichaMedica({ dryRun })
  const auditLog = await purgarAuditLog({ dryRun })
  const exportLog = await purgarExportLog({ dryRun })
  const listaEspera = await purgarListaEspera({ dryRun })
  const operativa = await purgarOperativa({ dryRun })
  const expediente = await purgarExpedientes({ dryRun })
  const firmas = await destruirFirmas({ dryRun })
  const cuentas = await purgarCuentas({ dryRun })
  const ficherosRemesa = await destruirFicherosRemesa({ dryRun })
  const mandatosHuerfanos = await barrerMandatosHuerfanos({ dryRun })
  const fotosBlogHuerfanas = await barrerFotosBlogHuerfanas({ dryRun })
  const adjuntosHuerfanos = await barrerAdjuntosHuerfanos({ dryRun })
  const fiscal = await destruirFiscal({ dryRun })
  const cuentasOlvidadas = await borrarCuentasOlvidadas({ dryRun })

  const recuentosPasada: RecuentosPasada = {
    olvido: recuentoDe(olvido),
    retencion: recuentoDe(retencion),
    lecturasFichaMedica,
    auditLog,
    exportLog,
    listaEspera,
    operativa,
    expediente,
    firmas,
    cuentas,
    fiscal,
    cuentasOlvidadas,
    ficherosRemesa,
    mandatosHuerfanos,
    fotosBlogHuerfanas,
    adjuntosHuerfanos,
  }
  const registrada = await registrarPasada(createServiceRoleClient(), dryRun, recuentosPasada)

  // aviso: el panel de plataforma (`retencion_con_fallos`): la pasada no se registró o algún barrido falló.
  // Lo resuelve quien opera (la pasada de mañana lo vuelve a intentar; lo que no, a mano). Una clave: si se
  // repite, suma.
  const conFallos = barridosConFallos(recuentosPasada)
  if (!registrada || conFallos.length > 0) {
    await avisarPlataforma(
      'retencion_con_fallos',
      'pasada',
      `registrada=${registrada ? 'sí' : 'no'} modo=${dryRun ? 'simulado' : 'purgado'} barridos=${conFallos.join(',') || '—'}`
    )
  }

  return NextResponse.json(
    {
      ok: registrada,
      dryRun,
      olvido,
      retencion,
      lecturasFichaMedica,
      auditLog,
      exportLog,
      listaEspera,
      operativa,
      expediente,
      firmas,
      cuentas,
      fiscal,
      cuentasOlvidadas,
      ficherosRemesa,
      mandatosHuerfanos,
      fotosBlogHuerfanas,
      adjuntosHuerfanos,
    },
    { status: registrada ? 200 : 500 }
  )
}
