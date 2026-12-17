# Los 168 getUser: qué hace cada sitio si SU llamada a Auth falla (main 3fee94e0, 2026-12-17)

Clasificado leyendo el código: la rama de `user = null` en ese sitio. «Lo que sale en pantalla» es el texto de la clave (es) o lo que pinta la rama, leído; sin medir en la app salvo donde se dice.
Con Auth caído del todo, el proxy (proxy.ts:96) manda al login antes de llegar a estos sitios; sus ramas corren cuando el proxy pasó y la llamada del sitio falla (intermitente, 429), en rutas públicas y en el cliente.

## Login: 6

- `src/app/[locale]/aceptar-terminos/page.tsx:30`: redirige al login
- `src/app/[locale]/family/autorizaciones/[id]/page.tsx:32`: redirige al login
- `src/app/[locale]/plataforma/layout.tsx:21`: redirige al login
- `src/app/[locale]/profile/invitations/page.tsx:19`: redirige al login
- `src/app/[locale]/reminders/page.tsx:39`: redirige al login
- `src/proxy.ts:96`: redirige al login (ruta no pública)

## Forma (2): lo lee como una regla: 97

- `src/app/[locale]/admin/ninos/[id]/page.tsx:164`: modoFirma null → la ficha ofrece la firma «en papel» de Dirección como si no hubiera firma digital (modoDireccion)
- `src/app/[locale]/alta/[ninoId]/dni/route.ts:51`: «No tienes permiso para esta acción.»
- `src/app/[locale]/alta/[ninoId]/justificante-gastos/route.ts:53`: «No tienes permiso para esta acción.»
- `src/app/[locale]/alta/[ninoId]/libro-familia/route.ts:54`: «No tienes permiso para esta acción.»
- `src/app/[locale]/alta/[ninoId]/mandato-sepa/route.ts:70`: «No tienes permiso para esta acción.»
- `src/app/[locale]/alta/[ninoId]/page.tsx:67`: notFound(): el alta de su hijo «no existe» (404)
- `src/app/[locale]/alta/[ninoId]/tarjeta-sanitaria/route.ts:50`: «No tienes permiso para esta acción.»
- `src/app/[locale]/centro/logo/route.ts:38`: «No tienes permiso para cambiar el logo.»
- `src/app/[locale]/family/domiciliacion/route.ts:53`: «No tienes permiso para esta acción.»
- `src/app/[locale]/family/nino/[id]/page.tsx:121`: permisos {} y esTutorLegal=false → la ficha del hijo sale recortada, sin lo del tutor legal (firma de la ficha, retirar info médica)
- `src/app/[locale]/family/recibos/page.tsx:47`: user null → no se ofrece domiciliar (dom=null), como si no pudiera
- `src/app/[locale]/fotos/upload/route.ts:56`: «No tienes permiso para esta acción.»
- `src/app/[locale]/invitation/[token]/page.tsx:57`: ruta pública: invitación aceptada y user null → «invitación caducada» (redirect a /invitation/expired)
- `src/app/[locale]/ninos/[id]/foto/route.ts:59`: «No tienes permiso para esta acción.»
- `src/app/[locale]/recogida/dni/route.ts:51`: «No tienes permiso para esta acción.»
- `src/app/[locale]/teacher/aula/[id]/fotos/page.tsx:38`: notFound(): el blog de su aula «no existe» (404)
- `src/app/[locale]/usuarios/[id]/avatar/route.ts:55`: «No tienes permiso para esta acción.»
- `src/features/agenda/actions/agregar-invitados.ts:25`: «No tienes permiso para esta acción.»
- `src/features/agenda/actions/cancelar-cita.ts:22`: «No tienes permiso para esta acción.»
- `src/features/agenda/actions/crear-cita.ts:29`: «No tienes permiso para esta acción.»
- `src/features/agenda/actions/editar-cita.ts:22`: «No tienes permiso para esta acción.»
- `src/features/agenda/actions/marcar-asistencia-externo.ts:22`: «No tienes permiso para esta acción.»
- `src/features/agenda/actions/quitar-invitado.ts:23`: «No tienes permiso para esta acción.»
- `src/features/agenda/actions/responder-invitacion.ts:22`: «No tienes permiso para esta acción.»
- `src/features/alta/actions/actualizar-nino-familia.ts:41`: «No tienes permiso para esta acción.»
- `src/features/alta/actions/denegar-imagen-alta.ts:42`: «No tienes permiso para esta acción.»
- `src/features/alta/actions/finalizar-alta.ts:46`: «No tienes permiso para esta acción.»
- `src/features/alta/actions/firmar-ficha.ts:38`: «No puedes firmar esta ficha.»
- `src/features/alta/actions/firmar-ficha.ts:76`: «No puedes firmar esta ficha.»
- `src/features/alta/actions/firmar-ficha.ts:97`: «No puedes firmar esta ficha.»
- `src/features/alta/actions/guardar-datos-tutor.ts:54`: «No tienes permiso para esta acción.»
- `src/features/alta/actions/otorgar-imagen-alta.ts:46`: «No tienes permiso para esta acción.»
- `src/features/alta/actions/registrar-consentimiento-tutor.ts:62`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/confirmar-administracion.ts:33`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/crear-imagen.ts:45`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/crear-medicacion.ts:53`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/crear-recogida.ts:48`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/firmar-autorizacion.ts:221`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/firmar-autorizacion.ts:285`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/firmar-autorizacion.ts:334`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/gestionar-autorizacion.ts:49`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/gestionar-autorizacion.ts:113`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/gestionar-autorizacion.ts:205`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/gestionar-autorizacion.ts:263`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/gestionar-autorizacion.ts:352`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/gestionar-autorizacion.ts:401`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/gestionar-autorizacion.ts:447`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/actions/registrar-administracion.ts:34`: «No tienes permiso para esta acción.»
- `src/features/autorizaciones/queries/get-autorizacion-detalle.ts:52`: es_autor=false → quien la creó no ve sus controles de autor
- `src/features/cambios-pendientes/actions/decidir.ts:117`: «No tienes permiso para esta acción.»
- `src/features/cambios-pendientes/actions/decidir.ts:238`: «No tienes permiso para esta acción.»
- `src/features/centros/contexto/ambito-familiar.ts:95`: familia null → «no es tutor de ninguna familia del centro» (6 llamadas; p. ej. recibos sin domiciliar)
- `src/features/centros/contexto/get-contexto-centro.ts:58`: requireContextoCentro → login (bien), pero contextoEnCentro → null = «No tienes acceso a ese centro» (elegir centro) y la profe no puede publicar fotos
- `src/features/centros/contexto/roles-del-usuario.ts:185`: usuarioAdminEn/ResponsableEn → null = «no eres admin»: 36 llamadas, todas «No tienes permiso…», «Solo la admin del centro gestiona sus documentos», «lo hace el administrador del centro», «No tienes permiso para cambiar el logo»
- `src/features/documentos-centro/actions/firmar.ts:20`: «No puedes firmar este documento.»
- `src/features/eventos/actions/cancelar-evento.ts:23`: «No tienes permiso para esta acción.»
- `src/features/eventos/actions/confirmar-asistencia.ts:27`: «No tienes permiso para esta acción.»
- `src/features/eventos/actions/crear-evento.ts:26`: «No tienes permiso para esta acción.»
- `src/features/eventos/actions/editar-evento.ts:29`: «No tienes permiso para esta acción.»
- `src/features/eventos/queries/get-evento-detalle.ts:31`: es_autor=false y puede_confirmar=false → la autora no edita y la madre no confirma
- `src/features/fotos/actions/etiquetar.ts:33`: «No tienes permiso para esta acción.»
- `src/features/fotos/actions/etiquetar.ts:80`: «No tienes permiso para esta acción.»
- `src/features/fotos/actions/gestionar-publicacion.ts:44`: «No tienes permiso para esta acción.»
- `src/features/fotos/actions/gestionar-publicacion.ts:90`: «No tienes permiso para esta acción.»
- `src/features/fotos/actions/gestionar-publicacion.ts:158`: «No tienes permiso para esta acción.»
- `src/features/fotos/actions/gestionar-publicacion.ts:221`: «No tienes permiso para esta acción.»
- `src/features/gastos-gestion/actions/declarar-gastos-gestion.ts:32`: «No tienes permiso para esta acción.»
- `src/features/informes/actions/gestionar-campana-informe.ts:42`: «No tienes permiso para gestionar campañas de informe.»
- `src/features/informes/actions/gestionar-campana-informe.ts:122`: «No tienes permiso para gestionar campañas de informe.»
- `src/features/informes/actions/gestionar-campana-informe.ts:160`: «No tienes permiso para gestionar campañas de informe.»
- `src/features/informes/actions/gestionar-informe.ts:46`: «No tienes permiso para gestionar plantillas de informe.»
- `src/features/informes/actions/gestionar-informe.ts:153`: «No tienes permiso para gestionar plantillas de informe.»
- `src/features/informes/actions/gestionar-informe.ts:197`: «No tienes permiso para gestionar plantillas de informe.»
- `src/features/informes/actions/gestionar-informe.ts:256`: «No tienes permiso para gestionar plantillas de informe.»
- `src/features/informes/actions/gestionar-plantilla-informe.ts:57`: «No tienes permiso para gestionar plantillas de informe.»
- `src/features/informes/actions/gestionar-plantilla-informe.ts:102`: «No tienes permiso para gestionar plantillas de informe.»
- `src/features/informes/actions/gestionar-plantilla-informe.ts:144`: «No tienes permiso para gestionar plantillas de informe.»
- `src/features/informes/actions/publicar-lote-informes.ts:39`: «No tienes permiso para gestionar campañas de informe.»
- `src/features/lista-espera/lib/authz-admisiones.ts:39`: false = no admin → «No tienes permiso para esta operación.» (crear, editar prospecto, resolver tutor)
- `src/features/matriculas/actions/alta-sin-terminar.ts:40`: «No tienes permiso para esta acción.» (la rama «indisponible» no corre: medido, llamarGoTrue da indisponible=false)
- `src/features/messaging/actions/abrir-conversacion-admin-familia.ts:57`: «No tienes acceso a esta conversación.»
- `src/features/messaging/actions/enviar-mensaje.ts:57`: «No tienes acceso a esta conversación.»
- `src/features/messaging/actions/marcar-anuncio-erroneo.ts:36`: «No tienes acceso a esta conversación.»
- `src/features/messaging/actions/marcar-mensaje-erroneo.ts:38`: «No tienes acceso a esta conversación.»
- `src/features/messaging/actions/publicar-anuncio.ts:41`: «No tienes acceso a esta conversación.»
- `src/features/messaging/queries/get-admin-familia-detalle.ts:35`: null → notFound(): la conversación con Dirección «no existe»
- `src/features/messaging/queries/get-anuncio-detalle.ts:33`: null → notFound(): el anuncio «no existe»
- `src/features/messaging/queries/get-conversacion-detalle.ts:41`: null → notFound(): la conversación «no existe»
- `src/features/ninos/actions/actualizar-nino-tutor.ts:78`: «No tienes permiso para esta acción.»
- `src/features/ninos/actions/denegar-imagen-nino.ts:28`: «No tienes permiso para responder por la imagen de este niño»
- `src/features/ninos/actions/otorgar-imagen-nino.ts:40`: «No tienes permiso para autorizar la imagen de este niño»
- `src/features/ninos/actions/retirar-no-imagen-nino.ts:25`: «No tienes permiso para responder por la imagen de este niño»
- `src/features/ninos/actions/revocar-imagen-nino.ts:43`: «No tienes permiso para revocar la autorización de imagen de este niño»
- `src/features/peticion-servicios/actions/guardar-peticion-servicios.ts:39`: «No tienes permiso para esta acción.»
- `src/features/recordatorios/actions/anular-recordatorio.ts:35`: «No tienes permiso para esta acción.»
- `src/features/recordatorios/actions/completar-recordatorio.ts:37`: «No tienes permiso para esta acción.»
- `src/features/recordatorios/actions/crear-recordatorio.ts:45`: «No tienes permiso para esta acción.»

## Forma (1): pinta un vacío: 32

- `src/app/[locale]/family/autorizaciones/page.tsx:67`: perfil null → el formulario de firma sale con el nombre vacío
- `src/app/[locale]/profile/page.tsx:28`: perfil con nombre e idioma vacíos y la inicial del email o «?»
- `src/features/agenda/queries/contar-invitaciones-pendientes.ts:17`: contador 0
- `src/features/agenda/queries/get-cita-detalle.ts:21`: null → la cita no se abre (sin medir qué pinta AgendaView)
- `src/features/agenda/queries/get-citas-rango.ts:24`: «lista vacía / null»
- `src/features/agenda/queries/get-preferencia-vista.ts:11`: vista de la agenda por defecto: su preferencia «no existe»
- `src/features/auth/queries/get-current-user.ts:18`: la cabecera de los 6 layouts y el alta, sin nombre
- `src/features/autorizaciones/components/AutorizacionDetalleView.tsx:65`: currentUserId null → no ve su propia decisión ni su registro de administración
- `src/features/autorizaciones/queries/get-autorizaciones-familia.ts:23`: «lista vacía / null»
- `src/features/autorizaciones/queries/get-medicacion-familia.ts:28`: sin medicaciones
- `src/features/autorizaciones/queries/get-recogida-familia.ts:39`: sin autorizaciones de recogida
- `src/features/centros/contexto/ambito-familiar.ts:50`: hijos [] → la familia ve sus pantallas sin hijos (27 llamadas)
- `src/features/fotos/queries/get-publicaciones-aula.ts:37`: «lista vacía / null»
- `src/features/fotos/queries/get-publicaciones-familia.ts:50`: «lista vacía / null»
- `src/features/informes/queries/get-informes-familia.ts:53`: «lista vacía / null»
- `src/features/informes/queries/get-informes-profe.ts:49`: «lista vacía / null»
- `src/features/informes/queries/get-pendientes-campana-profe.ts:42`: «lista vacía / null»
- `src/features/messaging/queries/count-no-leidos.ts:34`: no leídos 0
- `src/features/messaging/queries/get-admin-familia-list.ts:43`: «lista vacía / null»
- `src/features/messaging/queries/get-anuncios.ts:25`: «lista vacía / null»
- `src/features/messaging/queries/get-aulas-para-anuncio.ts:25`: «lista vacía / null»
- `src/features/messaging/queries/get-conversaciones.ts:32`: «lista vacía / null»
- `src/features/messaging/queries/get-lectores-anuncio.ts:38`: «lista vacía / null»
- `src/features/messaging/queries/get-ninos-mensajeria.ts:51`: «lista vacía / null»
- `src/features/messaging/queries/get-tutores-para-admin-direccion.ts:49`: «lista vacía / null»
- `src/features/notificaciones/queries/get-avisos-inicio.ts:108`: inicio sin avisos
- `src/features/profe-centro/queries/get-aulas-de-la-profe.ts:20`: «lista vacía / null»
- `src/features/recordatorios/queries/contar-pendientes.ts:18`: contador 0
- `src/features/recordatorios/queries/get-aulas-para-recordatorios.ts:27`: «lista vacía / null»
- `src/features/recordatorios/queries/get-ninos-para-recordatorios.ts:22`: «lista vacía / null»
- `src/features/recordatorios/queries/get-recordatorios-usuario.ts:80`: «lista vacía / null»
- `src/features/recordatorios/queries/get-recordatorios-usuario.ts:96`: «lista vacía / null»

## Forma (3): deja de escribir y no lo dice: 8

- `src/features/agenda/actions/set-preferencia-vista.ts:24`: `void` desde AgendaView: la vista elegida no se guarda y no se dice
- `src/features/messaging/actions/marcar-anuncio-leido.ts:24`: `void` desde AnuncioView: no se marca leído; el contador sigue
- `src/features/messaging/actions/marcar-conversacion-leida.ts:34`: `void …then(si success refresca)`: no se marca leída y no se dice; el contador sigue
- `src/features/notificaciones/actions/marcar-domiciliacion-vista.ts:20`: `void` desde el cliente: no marca como visto y nadie se entera; el aviso sigue
- `src/features/notificaciones/actions/marcar-firma-vista.ts:20`: `void` desde el cliente: no marca como visto y nadie se entera; el aviso sigue
- `src/features/notificaciones/actions/marcar-fotos-vistas.ts:22`: `void` desde el cliente: no marca como visto y nadie se entera; el aviso sigue
- `src/features/notificaciones/actions/marcar-informe-visto.ts:20`: `void` desde el cliente: no marca como visto y nadie se entera; el aviso sigue
- `src/features/notificaciones/actions/marcar-recibos-vistos.ts:22`: `void` desde el cliente: no marca como visto y nadie se entera; el aviso sigue

## Dice «inicia sesión» / «No autenticado» sin llevar al login (fuera de las tres): 19

- `src/app/[locale]/export/[tipo]/[id]/route.ts:55`: página en blanco con «No autenticado» (401)
- `src/app/[locale]/export/lecturas-ficha-medica/[id]/route.ts:30`: página en blanco con «No autenticado» (401)
- `src/app/[locale]/export/me/route.ts:30`: página en blanco con «No autenticado» (401)
- `src/features/auth/actions/accept-invitation.ts:579`: «Debes iniciar sesión.»
- `src/features/auth/actions/accept-invitation.ts:747`: «Debes iniciar sesión.»
- `src/features/auth/actions/aceptar-terminos.ts:32`: «Debes iniciar sesión.»
- `src/features/auth/actions/cuenta-a-medias.ts:65`: «Debes iniciar sesión.»
- `src/features/auth/actions/invitar-profe.ts:64`: «Debes iniciar sesión.»
- `src/features/auth/actions/send-invitation.ts:39`: «Debes iniciar sesión.» (la rama «indisponible» no corre: medido, llamarGoTrue da indisponible=false)
- `src/features/familias/actions/editar-etiqueta-familia.ts:30`: «Debes iniciar sesión.»
- `src/features/familias/actions/editar-perfil-tutor.ts:27`: «Debes iniciar sesión.»
- `src/features/familias/actions/fijar-metodo-pago-familia.ts:40`: «Debes iniciar sesión.»
- `src/features/familias/actions/gestionar-domiciliacion-familia.ts:50`: «Debes iniciar sesión.»
- `src/features/familias/actions/promover-a-titular.ts:28`: «Debes iniciar sesión.»
- `src/features/lista-espera/actions/completar-direccion.ts:76`: «Debes iniciar sesión.» (la rama «indisponible» no corre: medido, llamarGoTrue da indisponible=false)
- `src/features/lista-espera/actions/invitar-al-alta.ts:71`: «Debes iniciar sesión.» (la rama «indisponible» no corre: medido, llamarGoTrue da indisponible=false)
- `src/features/ninos/actions/fijar-firmantes-nino.ts:38`: «Debes iniciar sesión.»
- `src/features/push/actions/desuscribir-push.ts:28`: «Sesión expirada. Vuelve a iniciar sesión.»
- `src/features/push/actions/suscribir-a-push.ts:30`: «Sesión expirada. Vuelve a iniciar sesión.»

## Escribe con el autor a NULL (fuera de las tres): 6

- `src/features/asistencia/actions/batch-upsert-asistencias.ts:28`: escribe con el autor a NULL (la columna lo admite): «registrada/reportada/creada por» nadie
- `src/features/asistencia/actions/upsert-asistencia.ts:30`: escribe con el autor a NULL (la columna lo admite): «registrada/reportada/creada por» nadie
- `src/features/ausencias/actions/crear-ausencia.ts:25`: escribe con el autor a NULL (la columna lo admite): «registrada/reportada/creada por» nadie
- `src/features/calendario-centro/actions/aplicar-tipo-a-rango.ts:33`: escribe con el autor a NULL (la columna lo admite): «registrada/reportada/creada por» nadie
- `src/features/calendario-centro/actions/upsert-dia-centro.ts:32`: escribe con el autor a NULL (la columna lo admite): «registrada/reportada/creada por» nadie
- `src/features/menus/actions/crear-plantilla-mensual.ts:28`: escribe con el autor a NULL (la columna lo admite): «registrada/reportada/creada por» nadie
