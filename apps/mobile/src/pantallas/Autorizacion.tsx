import * as ImagePicker from 'expo-image-picker'
import { useState } from 'react'
import {
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'

import type {
  AdministracionDeMedicacion,
  AutorizacionDetalle,
  DecisionFirma,
  DetalleDeAutorizacion,
  FilaDelRoster,
  DniSubido,
  MedicacionDatos,
  PersonaAutorizada,
  PersonaEnEdicion,
} from '../api/familia'
import { color } from '../componentes/estilo'
import { Firma } from '../componentes/Firma'
import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'

import { fechaYHora, hoyMadrid } from './fecha'
import { adjuntosParaFirmar, personasParaFirmar } from './personas-recogida'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/**
 * Una autorización de la familia (tramo 2 del PR 2), como `/family/autorizaciones/[id]`: el texto, la lista de
 * recogida o la ficha de la medicación vigentes, el registro de administraciones y «Tu firma», una fila por cada
 * hijo, con la misma lógica que `FirmarAutorizacionPanel` de la web: firmar (casilla, nombre y trazo), rechazar y,
 * en recogida y medicación, revocar. Lo que falta para firmar lo dice al pulsar, como la web.
 */
export function Autorizacion({ id }: { id: string }) {
  const { t } = useIdioma()
  const ruta = `familia/autorizaciones/${encodeURIComponent(id)}`
  const lectura = useLectura<DetalleDeAutorizacion>(ruta)
  // Mientras el dedo dibuja la firma, la pantalla no se desplaza.
  const [dibujando, setDibujando] = useState(false)
  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const { autorizacion: a, administraciones, usuarioId, nombre } = lectura.datos

  return (
    <ScrollView
      scrollEnabled={!dibujando}
      contentContainerStyle={estilos.contenido}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={lectura.recargando} onRefresh={() => void lectura.recargar()} />
      }
    >
      <Text style={estilos.titulo}>{a.titulo}</Text>
      <Text style={estilos.suave}>
        {t('autorizaciones.detalle.version', { v: a.texto_version })}
      </Text>

      <Text style={estilos.seccion}>{t('autorizaciones.detalle.texto')}</Text>
      <View style={estilos.caja}>
        <Text style={a.texto === 'PENDIENTE' ? estilos.suave : estilos.texto}>
          {a.texto === 'PENDIENTE' ? t('autorizaciones.detalle.texto_pendiente') : a.texto}
        </Text>
      </View>
      <Text style={estilos.suave}>{t('autorizaciones.aviso_legal')}</Text>

      {a.tipo === 'recogida' && <ListaDeRecogida a={a} />}
      {a.tipo === 'medicacion' && (
        <>
          <FichaDeMedicacion
            medicacion={a.medicacion_vigente ?? null}
            integridadOk={a.integridad_ok}
            estadoFirma={a.estado_firma_nino}
          />
          <Administraciones administraciones={administraciones} />
        </>
      )}

      <Text style={estilos.seccion}>{t('autorizaciones.detalle.tu_firma')}</Text>
      {a.roster.length === 0 ? (
        <Text style={estilos.suave}>{t('autorizaciones.roster.sin_ninos')}</Text>
      ) : (
        a.roster.map((r) => (
          <FirmaDeUnNino
            key={r.nino_id}
            a={a}
            ruta={ruta}
            fila={r}
            miDecision={r.firmantes.find((f) => f.firmante_id === usuarioId)?.decision ?? null}
            nombrePerfil={nombre}
            onDibujando={setDibujando}
            onHecho={() => lectura.recargar()}
          />
        ))
      )}
    </ScrollView>
  )
}

function Integridad({ ok }: { ok: boolean | null | undefined }) {
  const { t } = useIdioma()
  if (ok === true) return <Text style={estilos.bien}>{t('autorizaciones.recogida.integra')}</Text>
  if (ok === false)
    return <Text style={estilos.error}>{t('autorizaciones.recogida.no_integra')}</Text>
  return null
}

/** La lista de personas vigente (`RecogidaLista` de la web), con la miniatura del DNI de cada persona que la tenga. */
function ListaDeRecogida({ a }: { a: AutorizacionDetalle }) {
  const { t } = useIdioma()
  const personas = a.personas_vigentes ?? []
  const estado = a.estado_firma_nino
  // Como `RecogidaLista` de la web: la foto se enlaza con la persona por su DNI.
  const dniPorPersona = new Map(
    (a.adjuntos_recogida ?? []).flatMap((f) => (f.dni ? [[f.dni, f] as const] : []))
  )
  return (
    <View style={estilos.bloque}>
      <Text style={estilos.seccion}>{t('autorizaciones.recogida.lista_vigente')}</Text>
      <Integridad ok={a.integridad_ok} />
      {personas.length === 0 && (estado === 'revocado' || estado === 'rechazado') ? (
        <Text style={[estilos.alerta]} accessibilityRole="alert">
          {t(`autorizaciones.recogida.sin_vigencia_${estado}`)}
        </Text>
      ) : personas.length === 0 ? (
        <Text style={estilos.suave}>{t('autorizaciones.recogida.sin_firmar')}</Text>
      ) : (
        personas.map((p, i) => {
          const foto = dniPorPersona.get(p.dni)
          const miniatura = foto?.urlMiniatura ?? foto?.url
          return (
            <View key={i} style={estilos.persona}>
              <Text style={[estilos.texto, estilos.personaNombre]}>
                {p.nombre} · {p.dni}
                {p.parentesco ? ` · ${p.parentesco}` : ''}
              </Text>
              {foto?.url && miniatura ? (
                <Pressable
                  testID="recogida-dni-foto"
                  accessibilityRole="link"
                  accessibilityLabel={t('autorizaciones.recogida.dni_foto_ver')}
                  onPress={() => void Linking.openURL(foto.url!)}
                >
                  <Image
                    source={{ uri: miniatura }}
                    accessibilityLabel={t('autorizaciones.recogida.dni_foto')}
                    style={estilos.dni}
                  />
                </Pressable>
              ) : null}
            </View>
          )
        })
      )}
    </View>
  )
}

/** La ficha de la medicación vigente (`MedicacionFicha` de la web), con su estado de hoy. */
function FichaDeMedicacion({
  medicacion,
  integridadOk,
  estadoFirma,
}: {
  medicacion: MedicacionDatos | null
  integridadOk?: boolean | null
  estadoFirma?: string
}) {
  const { t } = useIdioma()
  const hoy = hoyMadrid()
  const estado = !medicacion
    ? null
    : hoy < medicacion.fecha_inicio
      ? 'futura'
      : hoy > medicacion.fecha_fin
        ? 'finalizada'
        : 'vigente'
  return (
    <View style={estilos.bloque}>
      <Text style={estilos.seccion}>{t('autorizaciones.medicacion.ficha')}</Text>
      {estado === 'vigente' && (
        <Text style={estilos.bien}>{t('autorizaciones.medicacion.estado_vigente')}</Text>
      )}
      {estado === 'futura' && medicacion && (
        <Text style={estilos.suave}>
          {t('autorizaciones.medicacion.estado_futura', { fecha: medicacion.fecha_inicio })}
        </Text>
      )}
      {estado === 'finalizada' && (
        <Text style={estilos.suave}>{t('autorizaciones.medicacion.estado_finalizada')}</Text>
      )}
      <Integridad ok={integridadOk} />
      {!medicacion && (estadoFirma === 'revocado' || estadoFirma === 'rechazado') ? (
        <Text style={estilos.alerta} accessibilityRole="alert">
          {t(`autorizaciones.medicacion.sin_vigencia_${estadoFirma}`)}
        </Text>
      ) : medicacion ? (
        <>
          <Campo
            etiqueta={t('autorizaciones.medicacion.medicamento')}
            valor={medicacion.medicamento}
          />
          <Campo etiqueta={t('autorizaciones.medicacion.dosis')} valor={medicacion.dosis} />
          {medicacion.via ? (
            <Campo etiqueta={t('autorizaciones.medicacion.via')} valor={medicacion.via} />
          ) : null}
          <Campo etiqueta={t('autorizaciones.medicacion.pauta')} valor={medicacion.pauta} />
          <Campo
            etiqueta={t('autorizaciones.medicacion.fecha_inicio')}
            valor={medicacion.fecha_inicio}
          />
          <Campo etiqueta={t('autorizaciones.medicacion.fecha_fin')} valor={medicacion.fecha_fin} />
        </>
      ) : null}
    </View>
  )
}

function Campo({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <Text style={estilos.texto}>
      <Text style={estilos.etiqueta}>{etiqueta}: </Text>
      {valor}
    </Text>
  )
}

/** El registro de administraciones, en lectura (la familia no confirma: eso es del personal). */
function Administraciones({
  administraciones,
}: {
  administraciones: AdministracionDeMedicacion[]
}) {
  const { t, idioma } = useIdioma()
  return (
    <View style={estilos.bloque}>
      <Text style={estilos.seccion}>{t('autorizaciones.administracion.titulo')}</Text>
      {administraciones.length === 0 ? (
        <Text style={estilos.suave}>{t('autorizaciones.administracion.vacio')}</Text>
      ) : (
        administraciones.map((ad) => (
          <View key={ad.id} style={estilos.caja}>
            <Text style={estilos.texto}>
              {ad.medicamento} · {ad.dosis}
            </Text>
            <Text style={estilos.suave}>
              {ad.confirmado_por !== null
                ? t('autorizaciones.administracion.confirmada_por', {
                    nombre:
                      ad.confirmado_por_nombre || t('autorizaciones.administracion.staff_generico'),
                    fecha: ad.confirmado_at ? fechaYHora(ad.confirmado_at, idioma) : '',
                  })
                : t('autorizaciones.administracion.pendiente')}
            </Text>
            <Text style={estilos.suave}>
              {t('autorizaciones.administracion.administrada_por', {
                nombre:
                  ad.administrado_por_nombre || t('autorizaciones.administracion.staff_generico'),
                fecha: fechaYHora(ad.administrado_en, idioma),
              })}
            </Text>
            {ad.notas ? <Text style={estilos.texto}>{ad.notas}</Text> : null}
          </View>
        ))
      )}
    </View>
  )
}

type Resultado = { tipo: 'bien' | 'error'; texto: string } | null

/** La firma de un hijo: la misma lógica que `NinoFirmaRow` de la web. */
function FirmaDeUnNino({
  a,
  ruta,
  fila,
  miDecision,
  nombrePerfil,
  onDibujando,
  onHecho,
}: {
  a: AutorizacionDetalle
  ruta: string
  fila: FilaDelRoster
  miDecision: DecisionFirma | null
  nombrePerfil: string
  onDibujando(d: boolean): void
  onHecho(): Promise<void>
}) {
  const { t } = useIdioma()
  const { pedirConSesion } = useSesion()
  const esRecogida = a.tipo === 'recogida'
  const esMedicacion = a.tipo === 'medicacion'
  const puedeRevocar = esRecogida || esMedicacion
  const yaFirmado = miDecision === 'firmado'
  const [confirmo, setConfirmo] = useState(false)
  const [nombre, setNombre] = useState(nombrePerfil)
  const [firma, setFirma] = useState<string | null>(null)
  const [personas, setPersonas] = useState<PersonaEnEdicion[]>(
    a.personas_vigentes && a.personas_vigentes.length > 0
      ? a.personas_vigentes
      : [{ nombre: '', dni: '', parentesco: '' }]
  )
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<Resultado>(null)

  const personasValidas = personasParaFirmar(personas)

  async function mandar(accion: 'firmar' | 'rechazar' | 'revocar', cuerpo: object, bien: string) {
    setEnviando(true)
    setResultado(null)
    try {
      const r = await pedirConSesion<{ firma_id: string }>(`${ruta}/${accion}`, {
        metodo: 'POST',
        cuerpo: { nino_id: fila.nino_id, ...cuerpo },
      })
      if (!r.ok) {
        setResultado({ tipo: 'error', texto: t(r.error) })
        return
      }
      setResultado({ tipo: 'bien', texto: t(bien) })
      await onHecho()
    } finally {
      setEnviando(false)
    }
  }

  function firmar() {
    if (!confirmo)
      return setResultado({ tipo: 'error', texto: t('autorizaciones.errors.confirma_requerido') })
    if (!firma)
      return setResultado({ tipo: 'error', texto: t('autorizaciones.validation.firma_requerida') })
    if (esRecogida && personasValidas.length === 0)
      return setResultado({ tipo: 'error', texto: t('autorizaciones.validation.personas_vacio') })
    if (esMedicacion && !a.medicacion_vigente)
      return setResultado({
        tipo: 'error',
        texto: t('autorizaciones.errors.medicacion_requerida'),
      })
    void mandar(
      'firmar',
      {
        nombre_tecleado: nombre.trim(),
        firma_imagen: firma,
        ...(esRecogida
          ? { personas: personasValidas, adjuntos: adjuntosParaFirmar(personas) }
          : {}),
        ...(esMedicacion && a.medicacion_vigente ? { medicacion: a.medicacion_vigente } : {}),
      },
      'autorizaciones.acciones.firmada_toast'
    )
  }

  return (
    <View style={estilos.nino} testID={`firma-nino-${fila.nino_id}`}>
      <View style={estilos.cabeza}>
        <Text style={estilos.ninoNombre}>{fila.nino_nombre}</Text>
        <Text style={estilos.suave}>{t(`autorizaciones.estado_firma.${fila.estado}`)}</Text>
      </View>

      {!a.firmable && <Text style={estilos.suave}>{t('autorizaciones.firma.no_firmable')}</Text>}

      {a.firmable && yaFirmado && (
        <View style={estilos.bloque}>
          <Text style={estilos.bien}>{t('autorizaciones.firma.ya_firmado')}</Text>
          {puedeRevocar ? (
            <>
              <Boton
                texto={t('autorizaciones.acciones.revocar')}
                secundario
                disabled={enviando}
                onPress={() => void mandar('revocar', {}, 'autorizaciones.acciones.revocada_toast')}
              />
              <Text style={estilos.suave}>{t('autorizaciones.firma.revocar_aviso')}</Text>
            </>
          ) : (
            <Text style={estilos.suave}>{t('autorizaciones.firma.revocar_contactar')}</Text>
          )}
        </View>
      )}

      {a.firmable && !yaFirmado && (
        <View style={estilos.bloque}>
          {esRecogida && (
            <EditorDePersonas
              personas={personas}
              onChange={setPersonas}
              ninoId={fila.nino_id}
              disabled={enviando}
            />
          )}
          <CamposDeFirma
            confirmo={confirmo}
            onConfirmo={setConfirmo}
            nombre={nombre}
            onNombre={setNombre}
            onFirma={setFirma}
            onDibujando={onDibujando}
            disabled={enviando}
          />
          <View style={estilos.botones}>
            <Boton
              texto={t('autorizaciones.acciones.firmar')}
              disabled={enviando}
              onPress={firmar}
            />
            <Boton
              texto={t('autorizaciones.acciones.rechazar')}
              secundario
              disabled={enviando}
              onPress={() => void mandar('rechazar', {}, 'autorizaciones.acciones.rechazada_toast')}
            />
          </View>
        </View>
      )}

      {resultado && (
        <Text
          style={resultado.tipo === 'bien' ? estilos.bien : estilos.error}
          accessibilityRole="alert"
        >
          {resultado.texto}
        </Text>
      )}
    </View>
  )
}

/**
 * Lo que pide toda firma de la familia, como en la web: la casilla de «confirmo», el nombre tecleado (tiene que
 * coincidir con el del perfil) y el trazo. Lo usan la firma de una autorización y las creaciones de recogida y
 * medicación.
 */
export function CamposDeFirma({
  confirmo,
  onConfirmo,
  nombre,
  onNombre,
  onFirma,
  onDibujando,
  disabled,
}: {
  confirmo: boolean
  onConfirmo(v: boolean): void
  nombre: string
  onNombre(v: string): void
  onFirma(firma: string | null): void
  onDibujando(d: boolean): void
  disabled: boolean
}) {
  const { t } = useIdioma()
  return (
    <>
      <View style={estilos.casilla}>
        <Switch
          value={confirmo}
          onValueChange={onConfirmo}
          disabled={disabled}
          accessibilityLabel={t('autorizaciones.firma.confirmo')}
          testID="firma-confirmo"
        />
        <Text style={[estilos.texto, estilos.flex]}>{t('autorizaciones.firma.confirmo')}</Text>
      </View>
      <Text style={estilos.etiqueta}>{t('autorizaciones.firma.nombre')}</Text>
      <TextInput
        value={nombre}
        onChangeText={onNombre}
        maxLength={200}
        editable={!disabled}
        style={estilos.entrada}
        accessibilityLabel={t('autorizaciones.firma.nombre')}
      />
      <Text style={estilos.suave}>{t('autorizaciones.firma.nombre_ayuda')}</Text>
      <Text style={estilos.etiqueta}>{t('autorizaciones.firma.trazo')}</Text>
      <Firma onChange={onFirma} onDibujando={onDibujando} disabled={disabled} />
    </>
  )
}

/**
 * Las personas que pueden recoger (`PersonasAutorizadasEditor` de la web): nombre, DNI y parentesco y, con el niño
 * ya elegido (`ninoId`), la foto del DNI opcional de cada una, que se sube antes de firmar y se ata a la firma.
 */
export function EditorDePersonas({
  personas,
  onChange,
  ninoId,
  disabled,
}: {
  personas: PersonaEnEdicion[]
  onChange(p: PersonaEnEdicion[]): void
  /** El niño que firma: sin él (aún sin elegir), no se ofrece la foto, como en la web. */
  ninoId?: string
  disabled: boolean
}) {
  const { t } = useIdioma()
  const cambiar = (i: number, campo: keyof PersonaAutorizada, valor: string) =>
    onChange(personas.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)))
  const ponerFoto = (i: number, foto: DniSubido | undefined) =>
    onChange(personas.map((p, j) => (j === i ? { ...p, dni_foto: foto } : p)))
  return (
    <View style={estilos.bloque}>
      <Text style={estilos.seccion}>{t('autorizaciones.recogida.lista')}</Text>
      <Text style={estilos.suave}>{t('autorizaciones.recogida.rgpd_terceros')}</Text>
      {ninoId && <Text style={estilos.suave}>{t('autorizaciones.recogida.dni_aviso')}</Text>}
      {personas.map((p, i) => (
        <View key={i} style={estilos.caja}>
          <TextInput
            value={p.nombre}
            onChangeText={(v) => cambiar(i, 'nombre', v)}
            placeholder={t('autorizaciones.recogida.nombre')}
            accessibilityLabel={t('autorizaciones.recogida.nombre')}
            maxLength={200}
            editable={!disabled}
            style={estilos.entrada}
          />
          <TextInput
            value={p.dni}
            onChangeText={(v) => cambiar(i, 'dni', v)}
            placeholder={t('autorizaciones.recogida.dni')}
            accessibilityLabel={t('autorizaciones.recogida.dni')}
            autoCapitalize="characters"
            maxLength={20}
            editable={!disabled}
            style={estilos.entrada}
          />
          <TextInput
            value={p.parentesco ?? ''}
            onChangeText={(v) => cambiar(i, 'parentesco', v)}
            placeholder={t('autorizaciones.recogida.parentesco')}
            accessibilityLabel={t('autorizaciones.recogida.parentesco')}
            maxLength={100}
            editable={!disabled}
            style={estilos.entrada}
          />
          {ninoId && (
            <FotoDelDni
              ninoId={ninoId}
              foto={p.dni_foto}
              onFoto={(f) => ponerFoto(i, f)}
              disabled={disabled}
            />
          )}
          {personas.length > 1 && (
            <Boton
              texto={t('autorizaciones.recogida.quitar')}
              secundario
              disabled={disabled}
              onPress={() => onChange(personas.filter((_, j) => j !== i))}
            />
          )}
        </View>
      ))}
      {personas.length < 20 && (
        <Boton
          texto={t('autorizaciones.recogida.anadir')}
          secundario
          disabled={disabled}
          onPress={() => onChange([...personas, { nombre: '', dni: '', parentesco: '' }])}
        />
      )}
    </View>
  )
}

/**
 * La foto del DNI de UNA persona (`SubirDniControl` de la web): de la galería o con la cámara, se sube en el acto a
 * `familia/autorizaciones/recogida/dni` (el handler de la web) y se guarda lo que devuelve, que se firma después. Ya
 * subida, se ve la miniatura y se puede quitar. Un fallo se dice con la clave del servidor.
 */
function FotoDelDni({
  ninoId,
  foto,
  onFoto,
  disabled,
}: {
  ninoId: string
  foto: DniSubido | undefined
  onFoto(f: DniSubido | undefined): void
  disabled: boolean
}) {
  const { t } = useIdioma()
  const { pedirConSesion } = useSesion()
  const [subiendo, setSubiendo] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  async function elegir(origen: 'galeria' | 'camara') {
    setFallo(null)
    setSubiendo(true)
    try {
      if (origen === 'camara') {
        const permiso = await ImagePicker.requestCameraPermissionsAsync()
        if (!permiso.granted) return setFallo(t('app.firma.dni_camara_sin_permiso'))
      }
      const opciones: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.5 }
      const r =
        origen === 'camara'
          ? await ImagePicker.launchCameraAsync(opciones)
          : await ImagePicker.launchImageLibraryAsync(opciones)
      const archivo = r.canceled ? undefined : r.assets[0]
      if (!archivo) return
      const form = new FormData()
      form.append('file', {
        uri: archivo.uri,
        name: archivo.fileName ?? 'dni.jpg',
        type: archivo.mimeType ?? 'image/jpeg',
      })
      form.append('nino_id', ninoId)
      const subida = await pedirConSesion<DniSubido>('familia/autorizaciones/recogida/dni', {
        metodo: 'POST',
        cuerpo: form,
      })
      if (!subida.ok) return setFallo(t(subida.error))
      onFoto(subida.data)
    } catch {
      setFallo(t('autorizaciones.recogida.dni_foto_fallo'))
    } finally {
      setSubiendo(false)
    }
  }

  const miniatura = foto ? (foto.urlMiniatura ?? foto.url) : null
  return (
    <View style={estilos.bloque}>
      {foto ? (
        <View style={estilos.persona}>
          {miniatura && (
            <Image
              source={{ uri: miniatura }}
              accessibilityLabel={t('autorizaciones.recogida.dni_foto')}
              style={estilos.dni}
              testID="dni-foto-subida"
            />
          )}
          <Text style={[estilos.bien, estilos.flex]}>
            {t('autorizaciones.recogida.dni_foto_ok')}
          </Text>
          <Boton
            texto={t('autorizaciones.recogida.dni_foto_quitar')}
            secundario
            disabled={disabled || subiendo}
            onPress={() => onFoto(undefined)}
          />
        </View>
      ) : (
        <View style={estilos.botones}>
          <Boton
            texto={t('autorizaciones.recogida.dni_foto_subir')}
            secundario
            disabled={disabled || subiendo}
            onPress={() => void elegir('galeria')}
          />
          <Boton
            texto={t('app.firma.dni_camara')}
            secundario
            disabled={disabled || subiendo}
            onPress={() => void elegir('camara')}
          />
        </View>
      )}
      {fallo && (
        <Text style={estilos.error} accessibilityRole="alert">
          {fallo}
        </Text>
      )}
    </View>
  )
}

export function Boton({
  texto,
  onPress,
  disabled,
  secundario = false,
}: {
  texto: string
  onPress(): void
  disabled?: boolean
  secundario?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[estilos.boton, secundario && estilos.botonSecundario, disabled && estilos.apagado]}
    >
      <Text style={secundario ? estilos.botonTextoSecundario : estilos.botonTexto}>{texto}</Text>
    </Pressable>
  )
}

/** Los estilos de la firma, que comparten las pantallas de crear una recogida o una medicación. */
export const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 10 },
  persona: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  personaNombre: { flex: 1 },
  dni: { width: 56, height: 36, borderRadius: 4, borderWidth: 1, borderColor: color.borde },
  flex: { flex: 1 },
  titulo: { fontSize: 20, fontWeight: '700', color: color.texto },
  seccion: { fontSize: 16, fontWeight: '700', color: color.texto, marginTop: 8 },
  texto: { fontSize: 15, color: color.texto, lineHeight: 21 },
  suave: { fontSize: 13, color: color.suave },
  etiqueta: { fontSize: 13, fontWeight: '600', color: color.texto },
  bien: { fontSize: 14, color: color.primario, fontWeight: '600' },
  error: { fontSize: 14, color: color.error, fontWeight: '600' },
  alerta: {
    fontSize: 14,
    fontWeight: '600',
    color: color.texto,
    borderWidth: 1,
    borderColor: color.error,
    borderRadius: 8,
    padding: 10,
  },
  bloque: { gap: 8 },
  caja: {
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 8,
    padding: 12,
    gap: 6,
    backgroundColor: color.tarjeta,
  },
  nino: {
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 10,
    padding: 12,
    gap: 10,
    backgroundColor: color.tarjeta,
  },
  cabeza: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  ninoNombre: { fontSize: 16, fontWeight: '700', color: color.texto },
  casilla: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  entrada: {
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 15,
    color: color.texto,
    backgroundColor: color.fondo,
  },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  boton: {
    backgroundColor: color.primario,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
  },
  botonSecundario: { backgroundColor: color.tarjeta, borderWidth: 1, borderColor: color.borde },
  apagado: { opacity: 0.5 },
  botonTexto: { color: color.sobrePrimario, fontWeight: '700', fontSize: 15 },
  botonTextoSecundario: { color: color.texto, fontWeight: '600', fontSize: 15 },
})
