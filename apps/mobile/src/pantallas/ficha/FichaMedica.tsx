import { useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import type { FichaDelNino, FichaMedica as Ficha, RegistroDeLecturas } from '../../api/familia'
import { Descargar } from '../../componentes/Descargar'
import { useIdioma } from '../../i18n/Idioma'
import { Boton, estilos } from '../Autorizacion'
import { diaLargo, instante } from '../fecha'

import { Confirmar, Fila, TextoDelResultado, useAccion } from './comun'

type DeLaFicha = Extract<FichaDelNino, { estado: 'ficha' }>

/** Los seis campos, en el orden y con los límites de la web (`InfoMedicaFields`, `infoMedicaSchema`). */
const CAMPOS: { campo: keyof Ficha; max: number; varias: boolean }[] = [
  { campo: 'alergias_graves', max: 2000, varias: true },
  { campo: 'notas_emergencia', max: 2000, varias: true },
  { campo: 'medicacion_habitual', max: 2000, varias: true },
  { campo: 'alergias_leves', max: 2000, varias: true },
  { campo: 'medico_familia', max: 120, varias: false },
  { campo: 'telefono_emergencia', max: 30, varias: false },
]

/**
 * Los datos médicos de la ficha, como la página de la web: bloqueada (desde cuándo y por qué), no leída (se dice, y
 * no se ofrece editar: el guardado sustituye, y sobre una ficha que no se leyó se pisaría lo que nadie vio), leída
 * con contenido (con `puede_ver_info_medica`) o «sin información». El tutor legal, con la ficha leída, la edita o la
 * añade, y la borra si la hay; con la ficha del alta firmada y vigente, antes se le avisa. Debajo, quién la ha leído.
 */
export function FichaMedica({ datos, onHecho }: { datos: DeLaFicha; onHecho(): Promise<void> }) {
  const { t, idioma } = useIdioma()
  const { medica, permisos, esTutorLegal, avisoFirma, nino, lecturas } = datos
  const ficha = medica.leida ? medica.ficha : null
  const [editando, setEditando] = useState(false)
  const [borrando, setBorrando] = useState(false)
  // La acción vive aquí y no en el formulario: este se cierra al salir bien, y el «guardado» se quedaría sin decir.
  const accion = useAccion(onHecho)

  return (
    <View style={estilos.bloque} testID="ficha-medica">
      <Text style={estilos.seccion}>{t('family.nino.info_medica')}</Text>
      {!medica.leida && medica.bloqueadaDesde ? (
        <View style={estilos.caja} testID="ficha-medica-bloqueada">
          <Text style={estilos.etiqueta}>{t('medico.bloqueada_titulo')}</Text>
          <Text style={estilos.texto}>
            {t('medico.bloqueada', { fecha: diaLargo(medica.bloqueadaDesde, idioma) })}
          </Text>
        </View>
      ) : !medica.leida ? (
        <Text style={estilos.error} accessibilityRole="alert" testID="ficha-medica-no-leida">
          {t('family.nino.info_medica_no_leida')}
        </Text>
      ) : permisos.puede_ver_info_medica && ficha ? (
        <View style={estilos.caja}>
          {CAMPOS.map(({ campo }) => (
            <Fila key={campo} k={t(`family.nino.${campo}`)} v={ficha[campo] ?? '—'} />
          ))}
        </View>
      ) : (
        <Text style={estilos.suave}>{t('family.nino.sin_info_medica')}</Text>
      )}

      {esTutorLegal && medica.leida && avisoFirma && (
        <Text style={estilos.alerta} testID="aviso-ficha-firmada">
          {t('alta.firma.aviso_editar')}
        </Text>
      )}

      {esTutorLegal && medica.leida && editando && (
        <EditarFicha
          ninoId={nino.id}
          inicial={ficha}
          accion={accion}
          onCerrar={() => setEditando(false)}
        />
      )}
      {esTutorLegal && medica.leida && borrando && (
        <BorrarFicha ninoId={nino.id} accion={accion} onCerrar={() => setBorrando(false)} />
      )}
      {esTutorLegal && medica.leida && !editando && !borrando && (
        <View style={estilos.botones}>
          <Boton
            texto={t(
              ficha
                ? 'family.nino.editar_medica.boton_editar'
                : 'family.nino.editar_medica.boton_anadir'
            )}
            secundario={ficha !== null}
            onPress={() => {
              accion.setResultado(null)
              setEditando(true)
            }}
          />
          {ficha && (
            <Boton
              texto={t('family.nino.borrar_medica.boton')}
              secundario
              onPress={() => {
                accion.setResultado(null)
                setBorrando(true)
              }}
            />
          )}
        </View>
      )}

      <TextoDelResultado resultado={accion.resultado} />

      {lecturas && <Lecturas registro={lecturas} ninoId={nino.id} />}
    </View>
  )
}

/** El formulario de la web (`EditarInfoMedica`): lo que se ve es lo que se guarda, también vaciar un campo. */
type Accion = ReturnType<typeof useAccion>

function EditarFicha({
  ninoId,
  inicial,
  accion,
  onCerrar,
}: {
  ninoId: string
  inicial: Ficha | null
  accion: Accion
  onCerrar(): void
}) {
  const { t } = useIdioma()
  const { enviando, mandar } = accion
  const [valores, setValores] = useState<Record<keyof Ficha, string>>({
    alergias_graves: inicial?.alergias_graves ?? '',
    notas_emergencia: inicial?.notas_emergencia ?? '',
    medicacion_habitual: inicial?.medicacion_habitual ?? '',
    alergias_leves: inicial?.alergias_leves ?? '',
    medico_familia: inicial?.medico_familia ?? '',
    telefono_emergencia: inicial?.telefono_emergencia ?? '',
  })

  async function guardar() {
    const hecho = await mandar(
      `familia/nino/${encodeURIComponent(ninoId)}/ficha-medica`,
      valores,
      () => t('family.nino.editar_medica.guardado')
    )
    if (hecho) onCerrar()
  }

  return (
    <View style={estilos.caja} testID="editar-ficha-medica">
      <Text style={estilos.etiqueta}>
        {t(
          inicial
            ? 'family.nino.editar_medica.titulo_editar'
            : 'family.nino.editar_medica.titulo_anadir'
        )}
      </Text>
      <Text style={estilos.suave}>{t('medico.aviso_cifrado')}</Text>
      {CAMPOS.map(({ campo, max, varias }) => (
        <View key={campo} style={estilos.bloque}>
          <Text style={estilos.etiqueta}>{t(`admin.ninos.fields.${campo}`)}</Text>
          <TextInput
            value={valores[campo]}
            onChangeText={(v) => setValores((x) => ({ ...x, [campo]: v }))}
            accessibilityLabel={t(`admin.ninos.fields.${campo}`)}
            maxLength={max}
            multiline={varias}
            editable={!enviando}
            style={estilos.entrada}
          />
        </View>
      ))}
      <View style={estilos.botones}>
        <Boton
          texto={t('family.nino.editar_medica.cancelar')}
          secundario
          disabled={enviando}
          onPress={onCerrar}
        />
        <Boton
          texto={t(
            enviando ? 'family.nino.editar_medica.guardando' : 'family.nino.editar_medica.guardar'
          )}
          disabled={enviando}
          onPress={() => void guardar()}
        />
      </View>
    </View>
  )
}

function BorrarFicha({
  ninoId,
  accion,
  onCerrar,
}: {
  ninoId: string
  accion: Accion
  onCerrar(): void
}) {
  const { t } = useIdioma()
  const { enviando, mandar } = accion
  return (
    <Confirmar
      testID="borrar-ficha-medica"
      titulo={t('family.nino.borrar_medica.confirm_title')}
      aviso={t('family.nino.borrar_medica.confirm_descripcion')}
      cancelar={t('family.nino.borrar_medica.cancelar')}
      confirmar={t('family.nino.borrar_medica.confirm_si')}
      procesando={t('family.nino.borrar_medica.borrando')}
      enviando={enviando}
      onCancelar={onCerrar}
      onConfirmar={() =>
        void mandar(`familia/nino/${encodeURIComponent(ninoId)}/ficha-medica/borrar`, {}, () =>
          t('family.nino.borrar_medica.borrado')
        ).then((hecho) => {
          if (hecho) onCerrar()
        })
      }
    />
  )
}

/**
 * Quién ha leído la ficha médica (`LecturasFichaMedica` de la web): el nombre, el rol (del personal, a la familia) o
 * «cuenta borrada», cuándo, desde dónde y qué vio. A quien no le toca, nada. Con el registro leído, su descarga en el
 * HTML imprimible de la web, en el idioma de la app («Descargar el registro», como la familia en la web).
 */
function Lecturas({ registro, ninoId }: { registro: RegistroDeLecturas; ninoId: string }) {
  const { t, idioma } = useIdioma()
  if (registro.tipo === 'no_autorizado') return null
  const tl = (c: string) => t(`ficha_medica_lecturas.${c}`)
  return (
    <View style={estilos.bloque} testID="lecturas-ficha-medica">
      <Text style={estilos.etiqueta}>{tl('titulo')}</Text>
      <Text style={estilos.suave}>{tl('explicacion')}</Text>
      {registro.tipo === 'ok' && (
        <Descargar
          ruta={`familia/nino/${ninoId}/lecturas?idioma=${idioma}`}
          nombre="registro-ficha-medica.html"
          mimeType="text/html"
          etiqueta={tl('descargar_guardar')}
        />
      )}
      {registro.tipo === 'error' ? (
        <Text style={estilos.error} accessibilityRole="alert">
          {tl('error')}
        </Text>
      ) : registro.tipo === 'bloqueado' ? (
        <Text style={estilos.suave}>
          {t('ficha_medica_lecturas.bloqueado', { fecha: diaLargo(registro.desde, idioma) })}
        </Text>
      ) : registro.lecturas.length === 0 ? (
        <Text style={estilos.suave}>{tl('vacio')}</Text>
      ) : (
        registro.lecturas.map((l, i) => (
          <View key={i} style={estilos.caja}>
            <View style={estilos.cabeza}>
              <Text style={estilos.etiqueta}>
                {l.lector.tipo === 'nombre'
                  ? l.lector.nombre
                  : l.lector.tipo === 'oculto'
                    ? tl(`rol.${l.rol}`)
                    : tl('cuenta_borrada')}
              </Text>
              <Text style={estilos.suave}>{instante(l.leidaEn, idioma)}</Text>
            </View>
            <Text style={estilos.suave}>
              {l.lector.tipo === 'oculto'
                ? tl(`origen.${l.origen}`)
                : `${tl(`rol.${l.rol}`)} · ${tl(`origen.${l.origen}`)}`}
            </Text>
            <Text style={estilos.texto}>
              {l.campos.length === 0
                ? tl('sin_datos')
                : `${tl('vio')}: ${l.campos.map((c) => tl(`campo.${c}`)).join(', ')}`}
            </Text>
          </View>
        ))
      )}
    </View>
  )
}
