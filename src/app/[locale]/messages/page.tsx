import { redirect } from 'next/navigation'

import { ConfirmarCentroDelAviso } from '@/features/centros/components/ConfirmarCentroDelAviso'
import { centroDelAvisoPorConfirmar } from '@/features/centros/contexto/centro-del-aviso'
import { requireContextoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { pantallaDeMensajes } from '@/features/centros/contexto/lo-que-ve-cada-rol'
import { rolDeComunicaciones } from '@/features/centros/contexto/puertas-de-area'
import { MessagesView } from '@/features/messaging/components/MessagesView'
import { getAdminFamiliaDetalle } from '@/features/messaging/queries/get-admin-familia-detalle'
import { getAdminFamiliaList } from '@/features/messaging/queries/get-admin-familia-list'
import { getAnunciosDelUsuario } from '@/features/messaging/queries/get-anuncios'
import { getConversacionDetalle } from '@/features/messaging/queries/get-conversacion-detalle'
import { getConversacionesDelUsuario } from '@/features/messaging/queries/get-conversaciones'
import { getNinosMensajeriaParaUsuario } from '@/features/messaging/queries/get-ninos-mensajeria'
import { getTutoresParaAdminDireccion } from '@/features/messaging/queries/get-tutores-para-admin-direccion'
import type {
  ConversacionAdminFamiliaHeader,
  ConversacionHeader,
  ConversacionListItem,
  MensajeView,
  TutorDireccionItem,
} from '@/features/messaging/types'
import { PushBanner } from '@/features/push/components/PushBanner'
import { oNoLeido } from '@/shared/lib/en-seccion'

interface PageProps {
  params: Promise<{ locale: string }>
  searchParams: Promise<{
    nino?: string
    tab?: string
    tutor?: string
    conv?: string
    centro?: string
  }>
}

/**
 * `/messages` post-Bug 3: WhatsApp-style split-view.
 *
 *  - Para admin: muestra solo el tab Anuncios (decisión F5).
 *  - Para profe/tutor: lista de niños accesibles en la izquierda
 *    (con preview del último mensaje y badge de no leídos) y panel
 *    de conversación a la derecha. Selección por `?nino=<id>`.
 *
 * El SSR carga la conversación del niño seleccionado y los mensajes
 * (filtrados por RLS). Si el niño no tiene conversación todavía, el
 * panel derecho muestra empty state + composer en modo "iniciar".
 */
export default async function MessagesPage({ params, searchParams }: PageProps) {
  const { locale } = await params
  const {
    nino: ninoQuery,
    tab,
    tutor: tutorQuery,
    conv: convQuery,
    centro: centroQuery,
  } = await searchParams

  const contexto = await requireContextoCentro(locale)
  const rol = rolDeComunicaciones(contexto)
  if (!rol) redirect(`/${locale}/forbidden`)
  const { centroId } = contexto
  // La notificación de un mensaje de otro centro del usuario: primero se confirma el cambio
  // (en este centro, el niño de `?nino=` no está en la lista y se ignoraría).
  const centroDelAviso = centroDelAvisoPorConfirmar(contexto, centroQuery)
  if (centroDelAviso) {
    const nino = ninoQuery ? `?nino=${encodeURIComponent(ninoQuery)}` : ''
    return (
      <ConfirmarCentroDelAviso
        locale={locale}
        centroDelAvisoId={centroDelAviso}
        centroActivoId={centroId}
        returnTo={`/${locale}/messages${nino}`}
      />
    )
  }
  const pantalla = pantallaDeMensajes(rol)
  const puedePublicarAnuncio = pantalla.publicaAnuncios

  // Admin no consume la lista de niños (no participa en conversaciones
  // profe↔familia). Para tutor/profe sí.
  // F5B-Items1+2: admin tampoco usa `getAdminFamiliaList` (la lista de
  // hilos existentes fue absorbida por `AdminDireccionSplitView` que
  // pinta los tutores con o sin hilo). Saltamos esa query para admin.
  // Paralelizamos las 3-4 queries independientes con Promise.all
  // (Nota D del checkpoint B).
  // Supervisión (tab "Dirección"): solo admin. La RLS deja al admin leer
  // TODAS las conversaciones profe↔familia del centro; `getConversacionesDelUsuario`
  // las devuelve ya con niño/aula/preview. Para profe/tutor no se carga (su
  // lista la sirve `getNinosMensajeriaParaUsuario`).
  // Censo C (2026-11-25): pantalla diaria, por sección. Cada lista y el hilo abierto: si no se leen, lo
  // dice su pestaña (`noLeidas`) y las demás siguen. `null` = no se pudo leer; una lista vacía es «no hay».
  const [ninosL, anunciosL, adminFamiliaL, tutoresL, supervisionL] = await Promise.all([
    !pantalla.lee.ninos
      ? Promise.resolve([] as Awaited<ReturnType<typeof getNinosMensajeriaParaUsuario>>)
      : oNoLeido(getNinosMensajeriaParaUsuario(centroId, rol), 'mensajes: niños'),
    oNoLeido(getAnunciosDelUsuario(centroId), 'mensajes: anuncios'),
    !pantalla.lee.adminFamilia
      ? Promise.resolve([] as Awaited<ReturnType<typeof getAdminFamiliaList>>)
      : oNoLeido(getAdminFamiliaList(rol, centroId), 'mensajes: dirección-familia'),
    pantalla.lee.tutoresDeDireccion
      ? oNoLeido(getTutoresParaAdminDireccion(centroId), 'mensajes: tutores de dirección')
      : Promise.resolve([] as TutorDireccionItem[]),
    pantalla.lee.supervision
      ? oNoLeido(getConversacionesDelUsuario(centroId), 'mensajes: supervisión')
      : Promise.resolve([] as ConversacionListItem[]),
  ])
  const noLeidas = {
    ninos: ninosL === null,
    anuncios: anunciosL === null,
    adminFamilia: adminFamiliaL === null,
    direccion: tutoresL === null,
    supervision: supervisionL === null,
    detalle: false,
  }
  const ninos = ninosL ?? []
  const anuncios = anunciosL ?? []
  const adminFamiliaItems = adminFamiliaL ?? []
  const tutoresAdminDireccion = tutoresL ?? []
  const supervisionConversaciones = supervisionL ?? []

  // Resolvemos el niño seleccionado en URL. Si no está en la lista del
  // usuario (manipulación o link viejo), lo ignoramos.
  //
  // Caso especial tutor con un solo hijo: auto-seleccionamos al niño para
  // que el panel derecho muestre la conversación directamente sin que el
  // tutor tenga que pulsar la fila (no tendría sentido la lista de uno).
  // La sidebar también se oculta vía `mostrarListaConversaciones` (ver UI).
  const esTutor = pantalla.esFamilia
  const ninoSeleccionado =
    ninoQuery && ninos.find((n) => n.nino_id === ninoQuery)
      ? ninoQuery
      : esTutor && ninos.length === 1
        ? ninos[0]!.nino_id
        : null
  const mostrarListaConversaciones = !(esTutor && ninos.length === 1)

  let detalleHeader: ConversacionHeader | null = null
  let detalleMensajes: MensajeView[] = []
  let participo = false

  if (ninoSeleccionado) {
    const nino = ninos.find((n) => n.nino_id === ninoSeleccionado)
    if (nino?.conversacion_id) {
      const leido = await oNoLeido(
        getConversacionDetalle(nino.conversacion_id, centroId).then((valor) => ({ valor })),
        'mensajes: hilo'
      )
      if (leido === null) noLeidas.detalle = true
      const detalle = leido?.valor ?? null
      if (detalle) {
        detalleHeader = detalle.header
        detalleMensajes = detalle.mensajes
        participo = detalle.participo
      }
    } else if (nino) {
      // Niño sin conversación todavía: el composer la crea on-demand.
      // Para que el panel muestre el composer, marcamos participo=true
      // (la RLS hará la verificación real al insertar).
      participo = true
    }
  }

  // F5B-Items1+2 — resolver `?tutor=<id>` para admin tab Dirección.
  // Si el id no está en la lista cargada (admin perdió permiso, vínculo
  // borrado, etc.) ignoramos gracefully: pasamos `null`, render sin
  // selección (Nota C del checkpoint B).
  const tutorAdminDireccionSeleccionadoId =
    pantalla.esDireccion &&
    tutorQuery &&
    tutoresAdminDireccion.some((tt) => tt.usuario_id === tutorQuery)
      ? tutorQuery
      : null

  let adminDireccionDetalleHeader: ConversacionAdminFamiliaHeader | null = null
  let adminDireccionDetalleMensajes: MensajeView[] = []
  if (tutorAdminDireccionSeleccionadoId) {
    const tutorSel = tutoresAdminDireccion.find(
      (tt) => tt.usuario_id === tutorAdminDireccionSeleccionadoId
    )
    if (tutorSel?.conversacion_id) {
      const leido = await oNoLeido(
        getAdminFamiliaDetalle(tutorSel.conversacion_id, centroId).then((valor) => ({ valor })),
        'mensajes: hilo de dirección'
      )
      if (leido === null) noLeidas.detalle = true
      const detalle = leido?.valor ?? null
      if (detalle) {
        adminDireccionDetalleHeader = detalle.header
        adminDireccionDetalleMensajes = detalle.mensajes
      }
    }
  }

  // Supervisión admin (tab "Dirección"): resolver `?conv=<id>` contra la
  // lista cargada (si el id no está, ignorar gracefully) y traer el hilo en
  // solo lectura. La RLS ya garantiza que el admin solo lee lo de su centro.
  const supervisionConvSeleccionadaId =
    pantalla.esDireccion && convQuery && supervisionConversaciones.some((c) => c.id === convQuery)
      ? convQuery
      : null

  let supervisionDetalleHeader: ConversacionHeader | null = null
  let supervisionDetalleMensajes: MensajeView[] = []
  if (supervisionConvSeleccionadaId) {
    const leido = await oNoLeido(
      getConversacionDetalle(supervisionConvSeleccionadaId, centroId).then((valor) => ({ valor })),
      'mensajes: hilo supervisado'
    )
    if (leido === null) noLeidas.detalle = true
    const detalle = leido?.valor ?? null
    if (detalle) {
      supervisionDetalleHeader = detalle.header
      supervisionDetalleMensajes = detalle.mensajes
    }
  }

  // Forzamos tab='anuncios' si la URL lo indica (deep-link); cuando hay
  // niño seleccionado, la UI mantiene la pestaña Conversaciones.
  void tab

  // Banner contextual de push (F5.5): solo para tutor/profe y cuando el
  // navegador aún está en `default`. Admin lo ve solo en /profile.
  const mostrarPushBanner = pantalla.avisoPush

  return (
    <div className="space-y-4">
      {mostrarPushBanner ? <PushBanner /> : null}
      <MessagesView
        locale={locale}
        centroId={centroId}
        rol={rol}
        ninos={ninos}
        anuncios={anuncios}
        puedePublicarAnuncio={puedePublicarAnuncio}
        ninoSeleccionadoId={ninoSeleccionado}
        mostrarListaConversaciones={mostrarListaConversaciones}
        detalleHeader={detalleHeader}
        detalleMensajes={detalleMensajes}
        participo={participo}
        adminFamiliaItems={adminFamiliaItems}
        tutoresAdminDireccion={tutoresAdminDireccion}
        tutorAdminDireccionSeleccionadoId={tutorAdminDireccionSeleccionadoId}
        adminDireccionDetalleHeader={adminDireccionDetalleHeader}
        adminDireccionDetalleMensajes={adminDireccionDetalleMensajes}
        supervisionConversaciones={supervisionConversaciones}
        supervisionConvSeleccionadaId={supervisionConvSeleccionadaId}
        supervisionDetalleHeader={supervisionDetalleHeader}
        supervisionDetalleMensajes={supervisionDetalleMensajes}
        noLeidas={noLeidas}
      />
    </div>
  )
}
