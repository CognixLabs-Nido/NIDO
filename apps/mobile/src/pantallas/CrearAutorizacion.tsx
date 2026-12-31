import { Redirect, useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'

import type {
  ListaDeAutorizaciones,
  MedicacionDatos,
  NinoParaElegir,
  PersonaAutorizada,
  PersonaEnEdicion,
} from '../api/familia'
import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'

import { Boton, CamposDeFirma, EditorDePersonas, estilos } from './Autorizacion'
import { hoyMadrid } from './fecha'
import { adjuntosParaFirmar, personasParaFirmar } from './personas-recogida'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

export type TipoACrear = 'medicacion' | 'recogida'
type Modalidad = 'habitual' | 'puntual'
type Resultado = { tipo: 'bien' | 'error'; texto: string } | null

const personaVacia = (): PersonaAutorizada => ({ nombre: '', dni: '', parentesco: '' })
const medicacionVacia = (): MedicacionDatos => {
  const hoy = hoyMadrid()
  return { medicamento: '', dosis: '', via: '', pauta: '', fecha_inicio: hoy, fecha_fin: hoy }
}

/**
 * Crear una recogida o una medicación y firmarla en un paso: `CrearRecogidaDialog` y `CrearMedicacionDialog` de la
 * web, con su misma validación antes de mandar. Lo que hace falta (si hay formato publicado, los hijos y la lista
 * habitual de cada uno) lo da la lista de autorizaciones. Al crearla, abre la autorización creada.
 */
export function CrearAutorizacion({ tipo }: { tipo: TipoACrear }) {
  const { t } = useIdioma()
  const lectura = useLectura<ListaDeAutorizaciones>('familia/autorizaciones')
  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const contexto = lectura.datos[tipo]
  // La lista solo ofrece crear con formato publicado y algún hijo; si eso cambió entre medias, se dice o se vuelve.
  if (!contexto.plantillaDisponible)
    return (
      <View style={estilos.contenido}>
        <Text style={estilos.suave}>{t(`autorizaciones.errors.${tipo}_sin_plantilla`)}</Text>
      </View>
    )
  if (contexto.ninos.length === 0) return <Redirect href="/autorizaciones" />
  return (
    <Formulario
      tipo={tipo}
      ninos={contexto.ninos}
      prefill={tipo === 'recogida' ? lectura.datos.recogida.prefillPorNino : {}}
    />
  )
}

function Formulario({
  tipo,
  ninos,
  prefill,
}: {
  tipo: TipoACrear
  ninos: NinoParaElegir[]
  prefill: Record<string, PersonaAutorizada[]>
}) {
  const { t } = useIdioma()
  const router = useRouter()
  const { estado, pedirConSesion } = useSesion()
  const nombrePerfil = estado.tipo === 'dentro' ? (estado.yo.usuario.nombre ?? '') : ''
  const esRecogida = tipo === 'recogida'
  const [ninoId, setNinoId] = useState(ninos.length === 1 ? ninos[0]!.id : '')
  // En blanco, como en la web (decisión de Jose del 2026-11-25): la modalidad la elige la familia.
  const [modalidad, setModalidad] = useState<Modalidad | null>(null)
  const [personas, setPersonas] = useState<PersonaEnEdicion[]>(() =>
    ninos.length === 1 ? prellenar(prefill[ninos[0]!.id]) : [personaVacia()]
  )
  const [med, setMed] = useState<MedicacionDatos>(medicacionVacia)
  const [confirmo, setConfirmo] = useState(false)
  const [nombre, setNombre] = useState(nombrePerfil)
  const [firma, setFirma] = useState<string | null>(null)
  const [dibujando, setDibujando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<Resultado>(null)

  // Cambiar de niño vuelve a la lista de ese niño: así una foto del DNI subida en la carpeta de otro no se firma.
  function elegirNino(id: string) {
    setNinoId(id)
    if (esRecogida) setPersonas(prellenar(prefill[id]))
  }

  const personasValidas = personasParaFirmar(personas)

  const fallo = (clave: string) => setResultado({ tipo: 'error', texto: t(clave) })

  async function firmar() {
    if (!ninoId) return fallo('autorizaciones.validation.nino_requerido')
    if (esRecogida && modalidad === null)
      return fallo('autorizaciones.validation.modalidad_requerida')
    if (esRecogida && personasValidas.length === 0)
      return fallo('autorizaciones.validation.personas_vacio')
    if (!esRecogida && (!med.medicamento.trim() || !med.dosis.trim() || !med.pauta.trim()))
      return fallo('autorizaciones.validation.med_campos_requeridos')
    if (!confirmo) return fallo('autorizaciones.errors.confirma_requerido')
    if (!firma) return fallo('autorizaciones.validation.firma_requerida')
    const comun = {
      nino_id: ninoId,
      nombre_tecleado: nombre.trim(),
      firma_imagen: firma,
      comentario: null,
    }
    const cuerpo = esRecogida
      ? { ...comun, modalidad, personas: personasValidas, adjuntos: adjuntosParaFirmar(personas) }
      : { ...comun, medicacion: med }
    setEnviando(true)
    setResultado(null)
    try {
      const r = await pedirConSesion<{ autorizacion_id: string; firma_id: string }>(
        `familia/autorizaciones/${tipo}`,
        { metodo: 'POST', cuerpo }
      )
      if (!r.ok) return fallo(r.error)
      setResultado({
        tipo: 'bien',
        texto: t(`autorizaciones.${tipo}.creada_toast`),
      })
      router.replace(`/autorizacion/${r.data.autorizacion_id}`)
    } finally {
      setEnviando(false)
    }
  }

  const campo = (k: keyof MedicacionDatos, v: string) => setMed({ ...med, [k]: v })

  return (
    <ScrollView contentContainerStyle={estilos.contenido} scrollEnabled={!dibujando}>
      <Text style={estilos.titulo}>{t(`autorizaciones.${tipo}.crear`)}</Text>
      <Text style={estilos.suave}>{t(`autorizaciones.${tipo}.intro`)}</Text>

      <Text style={estilos.etiqueta}>{t('autorizaciones.form.nino')}</Text>
      <View style={estilos.botones}>
        {ninos.map((n) => (
          <Opcion
            key={n.id}
            texto={`${n.nombre} ${n.apellidos}`.trim()}
            elegida={ninoId === n.id}
            disabled={enviando}
            onPress={() => elegirNino(n.id)}
          />
        ))}
      </View>

      {esRecogida ? (
        <>
          <Text style={estilos.etiqueta}>{t('autorizaciones.recogida.modalidad')}</Text>
          <View style={estilos.botones}>
            {(['habitual', 'puntual'] as const).map((m) => (
              <Opcion
                key={m}
                texto={t(`autorizaciones.recogida.modalidad_${m}`)}
                elegida={modalidad === m}
                disabled={enviando}
                onPress={() => setModalidad(m)}
              />
            ))}
          </View>
          <EditorDePersonas
            personas={personas}
            onChange={setPersonas}
            ninoId={ninoId || undefined}
            disabled={enviando}
          />
        </>
      ) : (
        <View style={estilos.bloque}>
          {(['medicamento', 'dosis', 'via', 'pauta'] as const).map((k) => (
            <View key={k} style={estilos.bloque}>
              <Text style={estilos.etiqueta}>{t(`autorizaciones.medicacion.${k}`)}</Text>
              <TextInput
                value={med[k] ?? ''}
                onChangeText={(v) => campo(k, v)}
                placeholder={t(`autorizaciones.medicacion.${k}_placeholder`)}
                accessibilityLabel={t(`autorizaciones.medicacion.${k}`)}
                maxLength={k === 'pauta' ? 300 : k === 'via' ? 100 : 200}
                editable={!enviando}
                style={estilos.entrada}
              />
            </View>
          ))}
          {(['fecha_inicio', 'fecha_fin'] as const).map((k) => (
            <View key={k} style={estilos.bloque}>
              <Text style={estilos.etiqueta}>{t(`autorizaciones.medicacion.${k}`)}</Text>
              <TextInput
                value={med[k]}
                onChangeText={(v) => campo(k, v)}
                placeholder="AAAA-MM-DD"
                accessibilityLabel={t(`autorizaciones.medicacion.${k}`)}
                maxLength={10}
                keyboardType="numbers-and-punctuation"
                editable={!enviando}
                style={estilos.entrada}
              />
            </View>
          ))}
          <Text style={estilos.suave}>{t('autorizaciones.medicacion.vigencia_ayuda')}</Text>
          <Text style={estilos.alerta}>{t('autorizaciones.medicacion.aviso')}</Text>
        </View>
      )}

      <CamposDeFirma
        confirmo={confirmo}
        onConfirmo={setConfirmo}
        nombre={nombre}
        onNombre={setNombre}
        onFirma={setFirma}
        onDibujando={setDibujando}
        disabled={enviando}
      />
      <Boton
        texto={
          enviando ? t('autorizaciones.recogida.firmando') : t('autorizaciones.acciones.firmar')
        }
        disabled={enviando}
        onPress={() => void firmar()}
      />
      {resultado && (
        <Text
          style={resultado.tipo === 'bien' ? estilos.bien : estilos.error}
          accessibilityRole="alert"
        >
          {resultado.texto}
        </Text>
      )}
    </ScrollView>
  )
}

function prellenar(pre: PersonaAutorizada[] | undefined): PersonaAutorizada[] {
  return pre && pre.length > 0 ? pre.map((p) => ({ ...p })) : [personaVacia()]
}

function Opcion({
  texto,
  elegida,
  disabled,
  onPress,
}: {
  texto: string
  elegida: boolean
  disabled: boolean
  onPress(): void
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: elegida, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[estilos.boton, !elegida && estilos.botonSecundario]}
    >
      <Text style={elegida ? estilos.botonTexto : estilos.botonTextoSecundario}>{texto}</Text>
    </Pressable>
  )
}
