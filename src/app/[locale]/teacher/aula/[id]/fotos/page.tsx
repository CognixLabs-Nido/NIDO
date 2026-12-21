import { ChevronLeftIcon } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { createClient } from '@/lib/supabase/server'
import {
  puedePublicarEnElAula,
  rolDelPersonalDelAula,
} from '@/features/aulas/lib/tarjetas-del-aula'
import { getAulaById } from '@/features/aulas/queries/get-aulas'
import { AvisoCentroDistinto } from '@/features/centros/components/AvisoCentroDistinto'
import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { BlogAulaCliente } from '@/features/fotos/components/BlogAulaCliente'
import { getNinosAulaParaFotos } from '@/features/fotos/queries/get-ninos-etiquetables'
import { getPublicacionesAula } from '@/features/fotos/queries/get-publicaciones-aula'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

interface PageProps {
  params: Promise<{ id: string; locale: string }>
}

/**
 * Blog del aula — vista de **staff** (F10-1). La profe (coordinadora/profesora)
 * y el admin del centro crean/editan/borran publicaciones con fotos y etiquetan
 * a los niños con permiso. Técnico/apoyo solo leen (no ven el botón de publicar;
 * la RLS es la barrera real). La vista de familia es F10-2.
 */
export default async function FotosAulaPage({ params }: PageProps) {
  const { id, locale } = await params
  const t = await getTranslations('fotos')

  const aula = await getAulaById(id)
  if (!aula) notFound()
  // Sin rol de personal en el centro del aula, la página no se sirve (decisiones del 2026-12-18).
  // Rol en el CENTRO DEL AULA, no en el activo (la cabecera avisa si son distintos).
  const rol = rolDelPersonalDelAula(await contextoEnCentro(aula.centro_id))
  if (!rol) redirect(`/${locale}/forbidden`)

  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'app/teacher/aula/[id]/fotos/page')
  if (!user) notFound()

  // ¿Puede publicar? Lo que dice la base (`publicaciones_insert`), no una regla repetida aquí.
  const puedePublicar = await puedePublicarEnElAula(supabase, rol, id)

  const [publicaciones, ninos] = await Promise.all([
    getPublicacionesAula(id, aula.centro_id),
    getNinosAulaParaFotos(id),
  ])

  return (
    <div className="space-y-6">
      <AvisoCentroDistinto centroRegistroId={aula.centro_id} />
      <Link
        href={`/${locale}/teacher/aula/${id}`}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium"
      >
        <ChevronLeftIcon className="size-4" />
        {aula.nombre}
      </Link>
      <header className="space-y-1">
        <h1 className="text-h1 text-foreground">{t('title')}</h1>
        <p className="text-muted-foreground text-sm">{t('subtitulo')}</p>
      </header>

      <BlogAulaCliente
        locale={locale}
        aulaId={id}
        ninos={ninos}
        puedePublicar={puedePublicar}
        publicaciones={publicaciones}
      />
    </div>
  )
}
