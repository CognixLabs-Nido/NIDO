'use client'

import { useState } from 'react'

import { useTranslations } from 'next-intl'

import { Button } from '@/components/ui/button'

import {
  DocumentosParaFirmar,
  type DocumentoParaFirmarFila,
} from '@/features/documentos-centro/components/DocumentosParaFirmar'

import { frenaElAlta } from '../lib/regla-documentos-alta'
import { AvisoGuardado, useAvisoGuardado } from './AvisoGuardado'

interface Props {
  locale: string
  ninoId: string
  /** Los documentos del centro que le tocan al niño (fase 4): las normas, entre ellos. */
  documentosCentro: DocumentoParaFirmarFila[]
  /** Modo Dirección del alta: la firma se registra en persona (papel), sin trazo. */
  modoDireccion?: boolean
  onNext: () => void
  onBack: () => void
}

/**
 * Paso 2 del alta — **Documentos del centro** (fase 4): las normas, el presupuesto y los que la admin
 * defina, cada uno con su estado; se firman aquí, y uno que el centro todavía no ha subido no frena el
 * alta (P-6). Desde el 4b-2 (decisiones del 2026-11-06) es el único camino de las normas: ni la
 * autorización de normas ni la casilla.
 *
 * Decisión del 2026-12-21 (el orden de las pantallas): el paso se llamaba «Acuses» y llevaba además una
 * nota de que la privacidad ya se aceptó al crear la cuenta; la nota se quita (estaba repetida) y el
 * paso no sale si el niño no tiene documentos del centro (`pasosAlta`).
 *
 * Decisión del 2026-12-21: «Siguiente» no avanza con un documento obligatorio por firmar (la regla del
 * cierre, `frenaElAlta`), y lo señala en el propio documento. Hasta entonces avanzaba siempre.
 */
export function PasoDocumentos({
  locale,
  ninoId,
  documentosCentro,
  modoDireccion = false,
  onNext,
  onBack,
}: Props) {
  const t = useTranslations('alta')
  const aviso = useAvisoGuardado('documentos')
  const [intentado, setIntentado] = useState(false)
  // La lista llega nueva tras cada firma (la refresca `DocumentosParaFirmar`): se mira la de ahora.
  const porFirmar = documentosCentro.some(frenaElAlta)

  function siguiente() {
    aviso.limpiar()
    if (porFirmar) {
      setIntentado(true)
      aviso.falta()
      return
    }
    onNext()
  }

  return (
    <div className="space-y-6">
      <DocumentosParaFirmar
        locale={locale}
        ninoId={ninoId}
        documentos={documentosCentro}
        modoDireccion={modoDireccion}
        avisoPorFirmar={intentado ? t('obligatorios.documento_por_firmar') : null}
        onFallo={(clave) => aviso.fallo('documento_centro', clave)}
      />

      <AvisoGuardado aviso={aviso.aviso?.tipo === 'falta' && !porFirmar ? null : aviso.aviso} />
      <div className="flex justify-between border-t pt-4">
        <Button type="button" variant="outline" onClick={onBack}>
          {t('wizard.atras')}
        </Button>
        <Button type="button" onClick={siguiente}>
          {t('wizard.siguiente')}
        </Button>
      </div>
    </div>
  )
}
