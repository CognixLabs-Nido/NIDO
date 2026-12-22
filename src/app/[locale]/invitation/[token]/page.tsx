import { useTranslations } from 'next-intl'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AltaTutorWizard } from '@/features/alta/components/AltaTutorWizard'
import { AcceptInvitationForm } from '@/features/auth/components/AcceptInvitationForm'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { debeMostrarB8 } from '@/features/auth/lib/clasificar-cuenta'
import { detectarCuentaPorEmail } from '@/features/auth/lib/detectar-cuenta-email'
import { leerUsuario } from '@/features/auth/lib/leer-usuario'
import { createClient } from '@/lib/supabase/server'
import { AuthShell } from '@/shared/components/AuthShell'
import { centroOfreceServicios } from '@/features/peticion-servicios/queries/leer-peticion-servicios'
import { cursoDelAltaTieneGastos } from '@/features/gastos-gestion/queries/leer-gastos-gestion'

interface PageProps {
  params: Promise<{ locale: string; token: string }>
}

export default async function InvitationPage({ params }: PageProps) {
  const { locale, token } = await params

  // Validar formato UUID antes de pegar DB.
  if (!/^[0-9a-f-]{36}$/i.test(token)) {
    redirect(`/${locale}/invitation/expired`)
  }

  const service = createServiceRoleClient()
  // entre-centros: por token; la invitación es de un solo centro y se abre antes de ser de él.
  const { data: invitation, error: errInvitacion } = await service
    .from('invitaciones')
    .select(
      'email, rol_objetivo, nombre_completo, nino_id, centro_id, expires_at, accepted_at, rejected_at'
    )
    .eq('token', token)
    .maybeSingle()
  // Una lectura caída no es «enlace caducado»: la dice `error.tsx`.
  if (errInvitacion) throw new LecturaFallida('invitación', errInvitacion)

  if (!invitation) redirect(`/${locale}/invitation/expired`)

  const caducada = new Date(invitation.expires_at) < new Date()
  const yaUsada = Boolean(invitation.accepted_at || invitation.rejected_at)

  if (yaUsada || caducada) {
    // Aceptada: lo que pasa es que YA SE ACEPTÓ, no que haya caducado (2026-12-17). Antes, quien la
    // re-abría sin sesión, con otra cuenta o con Auth caído leía «ya no es válido… pide una nueva
    // invitación», y la pedía sin necesitarla. Ahora lo dice tal cual y la manda a entrar con su cuenta.
    // Defensivo (C): si quien la re-pulsa es el PROPIO invitado con sesión (email de sesión == email de
    // la invitación), a su panel. Si Auth no contesta no se sabe quién es, pero «ya se aceptó» sigue
    // siendo verdad: esa página, no «no se ha podido leer».
    if (invitation.accepted_at) {
      if (!caducada) {
        const lectura = await leerUsuario(await createClient())
        const email = lectura.estado === 'ok' ? lectura.user.email : undefined
        if (email && email.toLowerCase() === invitation.email.toLowerCase()) {
          redirect(dashboardPorRol(locale, invitation.rol_objetivo))
        }
      }
      redirect(`/${locale}/invitation/expired?motivo=aceptada`)
    }
    // Caducada o rechazada: el enlace ya no vale.
    redirect(`/${locale}/invitation/expired`)
  }

  // ¿Email ya en auth.users? Hay que distinguir una cuenta REAL (con roles) de un
  // STUB de `inviteUserByEmail` (fila pre-creada al enviar el correo, aún sin roles):
  // el stub debe ver el FORMULARIO de alta; solo la cuenta real va a B8. Sin esto, el
  // alta tutor-driven (y cualquier invitación) caía SIEMPRE en B8 → onboarding roto.
  // La decisión es por roles, NO por sesión: la posible sesión-de-verify de GoTrue es
  // irrelevante (la page la ignora), así que stub→form funciona con o sin ella.
  // La búsqueda va por la RPC exacta (`detectarCuentaPorEmail`), no por `listUsers()`, que
  // solo veía las 50 primeras cuentas. Si el servicio falla no se supone «sin cuenta»: se
  // muestra el aviso de reintentar en vez de un formulario de alta que quizá no toca.
  const cuenta = await detectarCuentaPorEmail(service, invitation.email)
  if (!cuenta) return <ServicioCuentasNoDisponible locale={locale} />

  // Una cuenta que ya operó (rol retirado, superusuario) tampoco es un alta a medias: va por B8
  // y entra con su contraseña. El formulario solo completa cuentas que nunca operaron.
  if (debeMostrarB8(cuenta.authUserExiste, cuenta.tieneRoles || cuenta.haOperado)) {
    // Cuenta real existente: flujo B8. El aviso por correo ya salió al invitar (`sendInvitation`).
    return <ExistingAccountNotice locale={locale} email={invitation.email} />
  }

  const requiereParentesco =
    invitation.rol_objetivo === 'tutor_legal' || invitation.rol_objetivo === 'autorizado'

  // Alta con documentos (F11-G): el tutor legal con niño entra al wizard de 8 pasos en su
  // paso `cuenta` (pre-login). Al crear la cuenta, el MISMO wizard reanuda en `/alta`. El
  // resto de invitaciones (autorizado, profe, admin) siguen el alta de cuenta clásica.
  if (invitation.rol_objetivo === 'tutor_legal' && invitation.nino_id) {
    // El número de pasos se fija al empezar (0c, 2026-11-04): sin CID del centro el alta tiene 7
    // desde el principio, sin el de domiciliación. Antes de entrar no hay sesión que lea el
    // centro; se lee aquí con el servicio y al wizard solo llega si lo tiene, nunca el CID.
    const { data: centro, error: errCentro } = await service
      .from('centros')
      .select('identificador_acreedor')
      .eq('id', invitation.centro_id)
      .maybeSingle()
    // Sin el centro leído, sin CID: el alta se montaría sin el paso de domiciliación.
    if (errCentro) throw new LecturaFallida('invitación: centro', errCentro)
    // Fase 8b: el paso de servicios, igual, solo si el centro ofrece alguno en Cuotas.
    const centroTieneServicios = await centroOfreceServicios(service, invitation.centro_id)
    // Fase 9: el paso de los gastos de gestión, solo si el curso del alta tiene importe.
    const cursoTieneGastos = await cursoDelAltaTieneGastos(service, invitation.nino_id)
    return (
      <AltaInvitacionFlow
        centroTieneCid={Boolean(centro?.identificador_acreedor?.trim())}
        centroTieneServicios={centroTieneServicios}
        cursoTieneGastos={cursoTieneGastos}
        locale={locale}
        token={token}
        email={invitation.email}
        ninoId={invitation.nino_id}
        nombreInicial={invitation.nombre_completo ?? ''}
      />
    )
  }

  return (
    <NewAccountFlow
      locale={locale}
      token={token}
      email={invitation.email}
      nombreInicial={invitation.nombre_completo ?? ''}
      requiereParentesco={requiereParentesco}
    />
  )
}

/**
 * Entrada al wizard de alta (F11-G) por el paso `cuenta`. Pre-login: solo se renderiza ese
 * paso (los preloads autenticados van vacíos; el wizard no los usa en modo invitación). Al
 * crear la cuenta, `PasoCuenta` navega a `/alta/[ninoId]`, donde el MISMO wizard reanuda.
 */
function AltaInvitacionFlow({
  locale,
  token,
  email,
  ninoId,
  nombreInicial,
  centroTieneCid,
  centroTieneServicios,
  cursoTieneGastos,
}: {
  locale: string
  token: string
  email: string
  ninoId: string
  nombreInicial: string
  centroTieneCid: boolean
  centroTieneServicios: boolean
  cursoTieneGastos: boolean
}) {
  return (
    <AuthShell locale={locale}>
      <AltaTutorWizard
        locale={locale}
        ninoId={ninoId}
        ninoNombre=""
        pasoInicial={0}
        modoInvitacion={{ token, email, nombreInicial, requiereParentesco: true }}
        identidadInicial={{
          primer_apellido: null,
          segundo_apellido: null,
          fecha_nacimiento: null,
          sexo: null,
          nacionalidad: null,
          // Sin contestar: «Pedagógicos e idiomas» propone el castellano, no el idioma de la pantalla (2026-12-03).
          idioma_principal: null,
          lugar_nacimiento: null,
          dni: null,
          sip: null,
          hermanos_total: null,
          hermanos_lugar: null,
          direccion_provincia: null,
          observaciones_familia: null,
          como_nos_conocio: null,
          como_nos_conocio_otro: null,
        }}
        mostrarComoNosConocio={false}
        direccionInicial={{
          direccion_calle: null,
          direccion_numero: null,
          direccion_cp: null,
          direccion_ciudad: null,
        }}
        datosPedagogicosInicial={null}
        datosPedagogicosLeidos
        libroFamiliaUrl={null}
        consintioDatosMedicos={false}
        medicaInicial={null}
        // Aquí no se ha leído la ficha médica (no hay sesión todavía): si el paso médico llegara a
        // pintarse en este modo, no guardaría sobre lo que no vio.
        medicaLeida={false}
        fotoInicialUrl={null}
        imagenPanel={null}
        imagenSinPlantilla={false}
        imagenAceptado={false}
        miRespuestaImagen={null}
        familiaEstadoCivil={null}
        datosTutor1={null}
        datosTutor2={null}
        centroNombre=""
        centroDireccion=""
        // Pre-login el CID no viaja al cliente: solo si el centro lo tiene, para contar los pasos.
        centroCid={null}
        centroTieneCid={centroTieneCid}
        // Sin CID en el cliente no se monta el paso SEPA: aquí no se firma ningún mandato.
        mandatoEnCastellano={false}
        centroTieneServicios={centroTieneServicios}
        cursoTieneGastos={cursoTieneGastos}
        // Antes de entrar no se puede saber si el niño tiene documentos del centro: sus tablas y sus
        // funciones no se abren a nadie sin sesión, tampoco al servicio. Se cuenta el paso; si el niño
        // no tiene ninguno, en `/alta` el total baja en uno (2026-12-21).
        centroTieneDocumentos
        mandatoSepaInicial={null}
        mandatoFamilia={null}
        currentUserId=""
        currentUserNombre=""
      />
    </AuthShell>
  )
}

function NewAccountFlow({
  locale,
  token,
  email,
  nombreInicial,
  requiereParentesco,
}: {
  locale: string
  token: string
  email: string
  nombreInicial: string
  requiereParentesco: boolean
}) {
  const t = useTranslations('auth.invitation')
  return (
    <AuthShell locale={locale}>
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('subtitle_new')}</CardDescription>
        </CardHeader>
        <CardContent>
          <AcceptInvitationForm
            locale={locale}
            token={token}
            email={email}
            nombreInicial={nombreInicial}
            requiereParentesco={requiereParentesco}
          />
        </CardContent>
      </Card>
    </AuthShell>
  )
}

function ExistingAccountNotice({ locale, email }: { locale: string; email: string }) {
  const t = useTranslations('auth.invitation')
  const obfuscated = obfuscateEmail(email)
  return (
    <AuthShell locale={locale}>
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('subtitle_existing')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-muted-foreground text-sm">
            {t('existing_email_notice', { email: obfuscated })}
          </p>
          <Link
            href={`/${locale}/login?returnTo=/${locale}/profile/invitations`}
            className={buttonVariants({ className: 'h-11 w-full text-base' })}
          >
            {t('go_to_login')}
          </Link>
          <p className="text-center text-sm">
            <Link
              href={`/${locale}/forgot-password`}
              className="text-primary hover:text-primary-800 font-medium hover:underline"
            >
              {t('forgot_password_hint')}
            </Link>
          </p>
        </CardContent>
      </Card>
    </AuthShell>
  )
}

/** El servicio de cuentas no respondió: no se puede decidir entre alta y B8 sin adivinar. */
function ServicioCuentasNoDisponible({ locale }: { locale: string }) {
  const t = useTranslations('auth.invitation')
  return (
    <AuthShell locale={locale}>
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('errors.servicio_cuentas_no_disponible')}</CardDescription>
        </CardHeader>
      </Card>
    </AuthShell>
  )
}

/** Panel inicial según el rol objetivo de la invitación (espejo de la action). */
function dashboardPorRol(locale: string, rolObjetivo: string): string {
  if (rolObjetivo === 'admin' || rolObjetivo === 'directora') return `/${locale}/admin`
  if (rolObjetivo === 'profe') return `/${locale}/teacher`
  return `/${locale}/family`
}

function obfuscateEmail(email: string): string {
  const [local, domain] = email.split('@')
  if (!domain || !local) return email
  const visible = local.slice(0, 2)
  return `${visible}${'*'.repeat(Math.max(local.length - 2, 1))}@${domain}`
}
