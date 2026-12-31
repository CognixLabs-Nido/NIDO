import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

import type { Domiciliacion, ListaDeRecibos } from '../api/familia'
import { Aviso } from '../componentes/Aviso'
import { Firma } from '../componentes/Firma'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'

import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/**
 * Registrar o cambiar la domiciliación SEPA de la familia (tramo 3 del PR 2), como `DomiciliacionTutorDialog` de
 * `/family/recibos`: el titular con su documento y su dirección, el IBAN, el texto del mandato con el acreedor y su
 * CID, el aviso de que saldrá en castellano si el centro firma sobre su fondo, el nombre tecleado y el trazo. Se manda
 * al mismo handler de la web, que valida, compone el PDF y decide registrar, sustituir o, con la familia ya validada,
 * proponer a Dirección; su «no» se enseña con su texto. Sin CID del centro no se ofrece, como en la web.
 */
export function Domiciliar() {
  const { t } = useIdioma()
  const lectura = useLectura<ListaDeRecibos>('familia/recibos')
  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const dom = lectura.datos.domiciliacion
  // Sin familia en el centro la web no enseña la sección; sin CID, dice que el centro aún no domicilia.
  if (!dom) return <Aviso texto={t('app.no_encontrado')} />
  if (!dom.centroCid) return <Aviso texto={t('family.domiciliacion.sin_cid')} />
  return <Formulario dom={dom} />
}

type Resultado = { tipo: 'bien' | 'error'; texto: string } | null

function Formulario({ dom }: { dom: Domiciliacion }) {
  const { t, idioma } = useIdioma()
  const router = useRouter()
  const { pedirConSesion } = useSesion()
  const [titular, setTitular] = useState(dom.mandato?.titular ?? '')
  const [documento, setDocumento] = useState('')
  const [direccion, setDireccion] = useState('')
  const [iban, setIban] = useState('')
  const [nombre, setNombre] = useState('')
  const [firma, setFirma] = useState<string | null>(null)
  const [dibujando, setDibujando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<Resultado>(null)
  const [hecho, setHecho] = useState(false)

  async function confirmar() {
    if (nombre.trim().length < 2)
      return setResultado({ tipo: 'error', texto: t('family.domiciliacion.validation.nombre') })
    if (!firma)
      return setResultado({ tipo: 'error', texto: t('family.domiciliacion.validation.firma') })
    const cuerpo = new FormData()
    cuerpo.append('centro_id', dom.centroId)
    cuerpo.append('iban', iban)
    cuerpo.append('titular', titular)
    cuerpo.append('titular_documento', documento)
    cuerpo.append('titular_direccion', direccion)
    cuerpo.append('nombre_tecleado', nombre.trim())
    cuerpo.append('firma_imagen', firma)
    setEnviando(true)
    setResultado(null)
    try {
      const r = await pedirConSesion<{ pendiente: boolean }>(
        `familia/domiciliacion?idioma=${idioma}`,
        { metodo: 'POST', cuerpo }
      )
      if (!r.ok) return setResultado({ tipo: 'error', texto: t(r.error) })
      setHecho(true)
      setResultado({
        tipo: 'bien',
        texto: t(r.data.pendiente ? 'alta.sepa.pendiente' : 'family.domiciliacion.guardado'),
      })
    } finally {
      setEnviando(false)
    }
  }

  const campo = (
    etiqueta: string,
    valor: string,
    cambiar: (v: string) => void,
    opciones: { max: number; ayuda?: string; placeholder?: string }
  ) => (
    <View style={estilos.campo}>
      <Text style={estilos.etiqueta}>{etiqueta}</Text>
      <TextInput
        value={valor}
        onChangeText={cambiar}
        maxLength={opciones.max}
        editable={!enviando}
        autoCorrect={false}
        placeholder={opciones.placeholder}
        accessibilityLabel={etiqueta}
        style={estilos.entrada}
      />
      {opciones.ayuda && <Text style={estilos.suave}>{opciones.ayuda}</Text>}
    </View>
  )

  if (hecho)
    return (
      <View style={estilos.contenido}>
        <Text style={estilos.bien} accessibilityRole="alert">
          {resultado?.texto}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace('/recibos')}
          style={estilos.boton}
        >
          <Text style={estilos.botonTexto}>{t('recibos.back')}</Text>
        </Pressable>
      </View>
    )

  return (
    <ScrollView contentContainerStyle={estilos.contenido} scrollEnabled={!dibujando}>
      <Text style={estilos.titulo}>{t('family.domiciliacion.dialog_titulo')}</Text>
      <Text style={estilos.suave}>{t('family.domiciliacion.dialog_intro')}</Text>
      {campo(t('family.domiciliacion.titular'), titular, setTitular, { max: 140 })}
      {campo(t('alta.sepa.documento_label'), documento, setDocumento, {
        max: 40,
        ayuda: t('alta.sepa.documento_ayuda'),
      })}
      {campo(t('alta.sepa.direccion_label'), direccion, setDireccion, { max: 300 })}
      {campo(t('family.domiciliacion.iban'), iban, setIban, {
        max: 42,
        ayuda: t('family.domiciliacion.iban_ayuda'),
        placeholder: 'ES00 0000 0000 0000 0000 0000',
      })}
      <View style={estilos.caja}>
        <Text style={estilos.suave}>
          {`${t('alta.sepa.acreedor_titulo')}: ${dom.centroNombre}${
            dom.centroDireccion ? ` · ${dom.centroDireccion}` : ''
          }`}
        </Text>
        <Text
          style={estilos.suave}
        >{`${t('alta.sepa.acreedor_cid_label')}: ${dom.centroCid}`}</Text>
        <Text style={estilos.suave}>{t('alta.sepa.texto_legal')}</Text>
      </View>
      {dom.enCastellano && (
        <Text style={estilos.aviso}>{t('alta.sepa.documento_en_castellano')}</Text>
      )}
      {campo(t('family.domiciliacion.nombre_tecleado'), nombre, setNombre, {
        max: 140,
        ayuda: t('family.domiciliacion.nombre_tecleado_ayuda'),
      })}
      <Text style={estilos.etiqueta}>{t('family.domiciliacion.firma')}</Text>
      <Firma onChange={setFirma} onDibujando={setDibujando} disabled={enviando} />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: enviando, busy: enviando }}
        disabled={enviando}
        onPress={() => void confirmar()}
        style={[estilos.primario, enviando && estilos.apagado]}
      >
        <Text style={estilos.primarioTexto}>
          {t(enviando ? 'family.domiciliacion.guardando' : 'family.domiciliacion.confirmar')}
        </Text>
      </Pressable>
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

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 12 },
  titulo: { fontSize: 20, color: color.texto, fontWeight: '700' },
  campo: { gap: 4 },
  etiqueta: { fontSize: 14, color: color.texto, fontWeight: '600' },
  entrada: {
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 8,
    padding: 10,
    fontSize: 15,
    color: color.texto,
    backgroundColor: color.tarjeta,
  },
  suave: { fontSize: 14, color: color.suave },
  caja: { borderWidth: 1, borderColor: color.borde, borderRadius: 10, padding: 12, gap: 4 },
  aviso: {
    fontSize: 14,
    color: color.texto,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 10,
    padding: 12,
  },
  primario: {
    backgroundColor: color.primario,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primarioTexto: { color: color.sobrePrimario, fontWeight: '700', fontSize: 16 },
  apagado: { opacity: 0.6 },
  boton: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: color.primario,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  botonTexto: { color: color.primario, fontWeight: '700', fontSize: 15 },
  bien: { color: color.texto, fontSize: 15, fontWeight: '600' },
  error: { color: color.error, fontSize: 14 },
})
