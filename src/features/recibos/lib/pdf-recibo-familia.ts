import 'server-only'

import { getTranslations } from 'next-intl/server'

import type { AmbitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { formatPeriodo } from '@/features/recibos/lib/formato'
import { generarReciboPdf, type LineaReciboPdf } from '@/features/recibos/lib/recibo-pdf'
import { getReciboParaPdf } from '@/features/recibos/queries/get-recibo-pdf-data'

/**
 * El PDF de un recibo FAMILIAR (B4), el de la web (`/[locale]/family/recibos/[id]/pdf`) y el de la app
 * (`/api/app/v1/familia/recibos/[id]/pdf`). La autorización es la de la pantalla: `getReciboParaPdf` lee con la RLS
 * (`es_tutor_de_familia`), sin borradores y solo del centro del ámbito. `null` si no se entrega (quien llama contesta
 * 404); una lectura que falla lanza (`LecturaFallida`): un recibo sin sus líneas o sin el nombre del centro no se
 * entrega. Los textos, en el idioma que se pide.
 */
export async function pdfReciboFamilia(
  ambito: AmbitoFamiliar,
  id: string,
  locale: string
): Promise<{ bytes: Uint8Array; nombre: string } | null> {
  const recibo = await getReciboParaPdf(ambito, id)
  if (!recibo) return null

  const t = await getTranslations({ locale, namespace: 'recibos' })

  const titulo =
    recibo.esEsporadico && recibo.conceptoEsporadico
      ? recibo.conceptoEsporadico
      : formatPeriodo(recibo.anio, recibo.mes, locale)

  const metodoLabel = recibo.metodo
    ? `${t('metodo_label')}: ${t(`metodos.${recibo.metodo}`)}`
    : null

  const fechaPartes = [
    recibo.fechaEnvioBanco ? t('enviado_el', { fecha: recibo.fechaEnvioBanco }) : null,
    recibo.fechaDevolucion ? t('devuelto_el', { fecha: recibo.fechaDevolucion }) : null,
  ].filter(Boolean)

  const aLinea = (l: {
    descripcion: string
    cantidad: number
    precioUnitarioCentimos: number
    importeCentimos: number
  }): LineaReciboPdf => ({
    etiqueta: l.descripcion,
    cantidad: l.cantidad,
    precioUnitarioCentimos: l.precioUnitarioCentimos,
    importeCentimos: l.importeCentimos,
  })

  const bytes = await generarReciboPdf({
    centroNombre: recibo.centroNombre,
    logoUrl: recibo.centroLogoUrl,
    titulo,
    estadoLabel: t(`estado_recibo.${recibo.estado}`),
    metodoLabel,
    fechaLinea: fechaPartes.length > 0 ? fechaPartes.join('   ·   ') : null,
    labels: {
      documento: t('pdf_titulo'),
      concepto: t('concepto'),
      cantidad: t('cantidad'),
      precioUnitario: t('precio_unitario'),
      importe: t('importe'),
      subtotal: t('subtotal'),
      total: t('total'),
      lineasFamiliares: t('lineas_familiares'),
    },
    gruposHijo: recibo.gruposHijo.map((g) => ({
      ninoNombre: g.ninoNombre,
      lineas: g.lineas.map(aLinea),
      subtotalCentimos: g.subtotalCentimos,
    })),
    lineasFamiliares: recibo.lineasFamiliares.map(aLinea),
    subtotalFamiliarCentimos: recibo.subtotalFamiliarCentimos,
    totalCentimos: recibo.totalCentimos,
    locale,
  })

  const mes2 = String(recibo.mes).padStart(2, '0')
  return { bytes, nombre: `recibo-${recibo.anio}-${mes2}.pdf` }
}
