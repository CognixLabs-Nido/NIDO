import { ChevronLeftIcon, PhoneIcon } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'

import { Card, CardContent } from '@/components/ui/card'
import { getDatosPedagogicos } from '@/features/datos-pedagogicos/queries/get-datos-pedagogicos'
import { FichaMedicaBloqueada } from '@/features/ninos/components/FichaMedicaBloqueada'
import { TarjetaSanitariaCard } from '@/features/ninos/components/TarjetaSanitariaCard'
import { leerTarjetaSanitariaDe } from '@/features/ninos/lib/tarjeta-sanitaria'
import { firmarFotoNino } from '@/features/ninos/queries/get-foto-nino'
import { getInfoMedica, getNinoById } from '@/features/ninos/queries/get-ninos'
import { getFichaNinoProfe } from '@/features/profe-centro/queries/get-ficha-nino-profe'
import { createClient } from '@/lib/supabase/server'
import { etiquetaIdiomaPrincipal, idiomasVisibles } from '@/shared/lib/idioma-centinela'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

interface PageProps {
  params: Promise<{ locale: string; id: string }>
}

/**
 * La ficha del niño para su profesora (2026-12-16, spec `profesora-ve-su-centro.md`). Solo lectura.
 *
 * La puerta es `ficha_nino_de_mi_aula`: si contesta 42501 (no es un niño de sus aulas, exista o no), la
 * página no existe. Cada bloque sale por su camino, que es la pata legal:
 * - identidad: `ninos` con su RLS; la foto, con la RLS del bucket;
 * - domicilio, estado civil y hermanos: `ficha_nino_de_mi_aula`;
 * - salud: `get_info_medica_emergencia(niño, 'ficha')`, que deja su lectura registrada;
 * - tarjeta sanitaria: el número por `sip_de_ninos` (la imagen no: a la profesora no le llega la ruta);
 * - pedagógico: `datos_pedagogicos_nino` con su RLS;
 * - tutores y autorizados: `tutores_de_nino_de_mi_aula` (teléfono y dirección, solo de los tutores legales);
 * - aula: la matrícula activa, con su RLS.
 *
 * Lo que NO sale, por decisión (DNI, notas de Dirección, dinero, firmas, otros cursos, correo y fecha de
 * nacimiento de los tutores, el registro de lecturas, la conservación, estudios y empresa, el escaneo de la
 * tarjeta), no se lee: ninguna de estas lecturas lo trae.
 */
export default async function TeacherFichaNinoPage({ params }: PageProps) {
  const { locale, id } = await params
  const t = await getTranslations('teacher.ficha_nino')
  const tCampos = await getTranslations('admin.ninos.fields')
  const tPed = await getTranslations('pedagogico')
  const tParentesco = await getTranslations('vinculo.parentesco')
  const tEstadoCivil = await getTranslations('alta.tutor.estado_civil_opciones')
  const tVinculo = await getTranslations('export.doc.valores')

  // La puerta primero: sin ella no se lee nada más (ni queda registrada una lectura de la ficha médica).
  const ficha = await getFichaNinoProfe(id)
  if (!ficha) notFound()

  // Pasada la puerta, el niño es de sus aulas y está vivo: si `ninos` no lo devuelve, la lectura falló.
  const nino = await getNinoById(id)
  if (!nino) throw new LecturaFallida('TeacherFichaNinoPage: identidad', null)

  const supabase = await createClient()
  const [foto, info, tarjeta, pedagogicos, matriculas] = await Promise.all([
    firmarFotoNino(nino.foto_url),
    getInfoMedica(id, 'ficha'),
    leerTarjetaSanitariaDe(supabase, id),
    getDatosPedagogicos(id),
    supabase
      .from('matriculas')
      .select('aula:aulas(nombre)')
      .eq('nino_id', id)
      .eq('estado', 'activa')
      .is('fecha_baja', null)
      .is('deleted_at', null),
  ])
  if (matriculas.error) throw new LecturaFallida('TeacherFichaNinoPage: aula', matriculas.error)
  const aulas = (
    (matriculas.data ?? []) as unknown as Array<{ aula: { nombre: string } | null }>
  ).flatMap((m) => (m.aula ? [m.aula.nombre] : []))

  const nombreCompleto = `${nino.nombre} ${nino.apellidos ?? ''}`.trim()
  const d = ficha.domicilio
  const direccion = [
    [d.direccion_calle, d.direccion_numero].filter(Boolean).join(' '),
    [d.direccion_cp, d.direccion_ciudad].filter(Boolean).join(' '),
    d.direccion_provincia,
  ]
    .filter(Boolean)
    .join(', ')
  const ped = pedagogicos.leidos ? pedagogicos.datos : null

  return (
    <div className="space-y-6">
      <Link
        href={`/${locale}/teacher/familias`}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm font-medium"
      >
        <ChevronLeftIcon className="size-4" />
        {t('volver')}
      </Link>

      <header className="bg-card border-border/60 flex flex-wrap items-center gap-4 rounded-2xl border p-5 shadow-md">
        {foto.urlMiniatura || foto.url ? (
          <Image
            src={(foto.urlMiniatura ?? foto.url) as string}
            alt={nombreCompleto}
            width={64}
            height={64}
            unoptimized
            className="h-16 w-16 shrink-0 rounded-full object-cover"
          />
        ) : (
          <div className="bg-primary-100 text-primary-700 flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-xl font-bold">
            {(nino.nombre.charAt(0) + (nino.apellidos ?? '').charAt(0)).toUpperCase() || '?'}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-h2 text-foreground truncate">{nombreCompleto}</h1>
          <p className="text-muted-foreground text-sm" data-testid="ficha-profe-aula">
            {t('aula')}: {aulas.length > 0 ? aulas.join(', ') : t('sin_aula')}
          </p>
        </div>
      </header>

      <Bloque titulo={t('identidad')}>
        <Fila k={tCampos('nombre')} v={nino.nombre} />
        <Fila k={tCampos('apellidos')} v={nino.apellidos} />
        <Fila k={tCampos('fecha_nacimiento')} v={nino.fecha_nacimiento} />
        <Fila k={tCampos('lugar_nacimiento')} v={nino.lugar_nacimiento} />
        <Fila k={tCampos('sexo')} v={nino.sexo} />
        <Fila k={tCampos('nacionalidad')} v={nino.nacionalidad} />
        <Fila k={tCampos('idioma_principal')} v={etiquetaIdiomaPrincipal(nino.idioma_principal)} />
      </Bloque>

      <Bloque titulo={t('domicilio')}>
        <Fila k={t('direccion')} v={direccion || null} />
        <Fila
          k={t('estado_civil')}
          v={d.estado_civil_familia ? tEstadoCivil(d.estado_civil_familia) : null}
        />
        <Fila
          k={tCampos('hermanos')}
          v={
            d.hermanos_total != null && d.hermanos_lugar != null
              ? tCampos('hermanos_valor', { lugar: d.hermanos_lugar, total: d.hermanos_total })
              : null
          }
        />
      </Bloque>

      <Bloque titulo={t('salud')}>
        {info && 'noLeida' in info ? (
          <p
            className="text-destructive text-sm"
            role="alert"
            data-testid="ficha-profe-medica-no-leida"
          >
            {t('medica_no_leida')}
          </p>
        ) : info && 'bloqueadaDesde' in info ? (
          <FichaMedicaBloqueada desde={info.bloqueadaDesde} />
        ) : info ? (
          <>
            <Fila k={tCampos('alergias_graves')} v={info.alergias_graves} />
            <Fila k={tCampos('alergias_leves')} v={info.alergias_leves} />
            <Fila k={tCampos('medicacion_habitual')} v={info.medicacion_habitual} />
            <Fila k={tCampos('notas_emergencia')} v={info.notas_emergencia} />
            <Fila k={tCampos('medico_familia')} v={info.medico_familia} />
            <Fila k={tCampos('telefono_emergencia')} v={info.telefono_emergencia} />
          </>
        ) : (
          <p className="text-muted-foreground text-sm">{t('medica_vacia')}</p>
        )}
      </Bloque>

      {/* `undefined` (no le toca) no debería llegar a la profesora del niño: se dice como no leída. */}
      <TarjetaSanitariaCard
        locale={locale}
        ninoId={id}
        tarjeta={tarjeta ?? null}
        urlImagen={null}
      />

      <Bloque titulo={t('pedagogico')}>
        {!pedagogicos.leidos ? (
          <p className="text-destructive text-sm" role="alert">
            {t('pedagogico_no_leidos')}
          </p>
        ) : !ped ? (
          <p className="text-muted-foreground text-sm">{tPed('vacio_title')}</p>
        ) : (
          <>
            <Fila
              k={tPed('fields.lactancia_estado')}
              v={ped.lactancia_estado ? tPed(`lactancia_opciones.${ped.lactancia_estado}`) : null}
            />
            <Fila
              k={tPed('fields.control_esfinteres')}
              v={
                ped.control_esfinteres
                  ? tPed(`control_esfinteres_opciones.${ped.control_esfinteres}`)
                  : null
              }
            />
            <Fila k={tPed('fields.siesta_horario_habitual')} v={ped.siesta_horario_habitual} />
            <Fila
              k={tPed('fields.tipo_alimentacion')}
              v={
                ped.tipo_alimentacion
                  ? tPed(`alimentacion_opciones.${ped.tipo_alimentacion}`)
                  : null
              }
            />
            <Fila
              k={tPed('fields.idiomas_casa')}
              v={idiomasVisibles(ped.idiomas_casa).join(', ') || null}
            />
            <Fila
              k={tPed('fields.tiene_hermanos_en_centro')}
              v={ped.tiene_hermanos_en_centro ? tPed('si') : tPed('no')}
            />
          </>
        )}
      </Bloque>

      <Bloque titulo={t('vinculos')}>
        {ficha.vinculos.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('sin_vinculos')}</p>
        ) : (
          <ul className="space-y-3" data-testid="ficha-profe-vinculos">
            {ficha.vinculos.map((v, i) => {
              const dir = [
                [v.direccion_calle, v.direccion_numero].filter(Boolean).join(' '),
                [v.direccion_cp, v.direccion_ciudad].filter(Boolean).join(' '),
              ]
                .filter(Boolean)
                .join(', ')
              const parentesco =
                v.parentesco === 'otro' && v.descripcion_parentesco
                  ? v.descripcion_parentesco
                  : v.parentesco
                    ? tParentesco(v.parentesco)
                    : null
              return (
                <li key={`${v.nombre}-${i}`} className="space-y-1 text-sm">
                  <p className="text-foreground font-medium">
                    {v.nombre ?? '—'}
                    {parentesco && (
                      <span className="text-muted-foreground font-normal"> · {parentesco}</span>
                    )}
                    {v.tipo_vinculo && (
                      <span className="text-muted-foreground font-normal">
                        {' '}
                        · {tVinculo(v.tipo_vinculo)}
                      </span>
                    )}
                  </p>
                  {v.telefono && (
                    <a
                      href={`tel:${v.telefono}`}
                      className="text-primary-700 inline-flex items-center gap-1 hover:underline"
                    >
                      <PhoneIcon className="size-3.5" />
                      {v.telefono}
                    </a>
                  )}
                  {dir && (
                    <p className="text-muted-foreground">
                      {t('direccion')}: {dir}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Bloque>
    </div>
  )
}

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-h3 text-foreground">{titulo}</h2>
      <Card>
        <CardContent className="space-y-2 text-sm">{children}</CardContent>
      </Card>
    </section>
  )
}

function Fila({ k, v }: { k: string; v: string | null | undefined }) {
  return (
    <div className="flex flex-col gap-1 border-b border-dashed border-neutral-200 pb-2 last:border-b-0 last:pb-0 sm:flex-row sm:items-baseline sm:gap-4">
      <span className="text-muted-foreground w-48 shrink-0 text-xs font-medium tracking-wide uppercase">
        {k}
      </span>
      <span className="text-foreground break-words">{v || '—'}</span>
    </div>
  )
}
