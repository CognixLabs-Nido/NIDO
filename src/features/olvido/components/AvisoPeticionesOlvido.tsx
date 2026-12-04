import { ShieldOffIcon } from 'lucide-react'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'

import { Card, CardContent } from '@/components/ui/card'

import { getPeticionesCentro, resumenPorRevisar } from '../queries/get-peticiones'

/**
 * Aviso del Inicio de la titular: cuántas peticiones de borrado esperan su revisión y cuántos días
 * lleva la más antigua (el plazo legal de respuesta es un mes). Sin pendientes, no sale. Sin poder leerlas,
 * SÍ sale, diciéndolo y con el enlace (2026-12-03, forma 6 de la regla): no salir sería «no hay ninguna», y es
 * el sitio donde la titular se entera de una petición si su push no salió.
 */
export async function AvisoPeticionesOlvido({
  centroId,
  locale,
}: {
  centroId: string
  locale: string
}) {
  const peticiones = await getPeticionesCentro(centroId)
  const t = await getTranslations('olvido.admin')
  if (peticiones === null)
    return <Tarjeta href={`/${locale}/admin/olvido`} texto={t('error_lectura')} />
  const { pendientes, diasMasAntigua } = resumenPorRevisar(peticiones)
  if (pendientes === 0) return null
  return (
    <Tarjeta
      href={`/${locale}/admin/olvido`}
      texto={t('aviso_inicio', { n: pendientes, dias: diasMasAntigua })}
    />
  )
}

function Tarjeta({ href, texto }: { href: string; texto: string }) {
  return (
    <Link href={href} className="block" data-testid="aviso-peticiones-olvido">
      <Card className="hover:bg-muted/50 transition-colors">
        <CardContent className="flex items-center gap-3 text-sm">
          <ShieldOffIcon className="text-muted-foreground size-5 shrink-0" />
          <span>{texto}</span>
        </CardContent>
      </Card>
    </Link>
  )
}
