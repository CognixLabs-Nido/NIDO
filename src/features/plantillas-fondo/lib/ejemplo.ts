import type { CopiaFichaFirmada } from '@/features/alta/lib/ficha-pdf/tipos'
import type { DatosMandatoPdfV4 } from '@/features/alta/lib/mandato-pdf-v4'

/**
 * Los datos inventados con los que se compone la vista previa de un fondo antes de guardarlo (decisión
 * `2026-12-22-fondo-se-tapa-y-la-admin-ve-la-vista-previa.md`). Rellenan todas las casillas que escribe la
 * plantilla, con un texto largo donde la casilla se queda corta: un fondo con otra maqueta se ve torcido o tapado
 * antes de guardarlo. Nada de esto se guarda.
 */

/** Un trazo de firma inventado (PNG). */
const FIRMA =
  'data:image/png;base64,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'

const FECHA = '2026-09-01T08:30:00.000Z'

export const FICHA_DE_EJEMPLO: CopiaFichaFirmada = {
  firmaId: '00000000-0000-4000-8000-000000000001',
  ninoId: '00000000-0000-4000-8000-000000000002',
  firmadoAt: FECHA,
  metodoFirma: 'digital',
  rolFirmante: 'tutor_legal',
  nombreTecleado: 'Tutora Demo Uno',
  firmaImagen: FIRMA,
  fichaVersion: 1,
  plantillaPdfVersion: 2,
  contenidoSha256: '0'.repeat(64),
  // La vista previa compone con el fichero que se va a subir: no hay firma que diga su fondo.
  fondo: null,
  ficha: {
    version: 1,
    nino: {
      nombre: 'Niña Demo',
      primer_apellido: 'Pruebas',
      segundo_apellido: 'Ejemplo',
      fecha_nacimiento: '2025-03-14',
      sexo: 'F',
      lugar_nacimiento: 'Valencia',
      nacionalidad: 'Española',
      idioma_principal: 'va',
      dni: null,
      sip: '12345678',
      direccion_calle: 'Calle Inventada',
      direccion_numero: '12, 3.º B',
      direccion_cp: '46001',
      direccion_ciudad: 'Valencia',
      direccion_provincia: 'Valencia',
      estado_civil_familia: 'casados',
      hermanos_total: 2,
      hermanos_lugar: 2,
      observaciones_familia:
        'Viene los martes con su abuela. Le cuesta dormir la siesta si no tiene su peluche.',
      como_nos_conocio: 'recomendacion',
      como_nos_conocio_otro: null,
    },
    tutores: [
      {
        rol_familia: 'titular',
        nombre_completo: 'Tutora Demo Uno',
        email: 'tutora.uno.con.un.correo.largo@ejemplo.invalid',
        telefono: '600 000 001',
        fecha_nacimiento: '1990-01-15',
        dni_numero: '00000001R',
        direccion_calle: 'Calle Inventada',
        direccion_numero: '12, 3.º B',
        direccion_cp: '46001',
        direccion_ciudad: 'Valencia',
        estudios: 'Universitarios',
        empresa: 'Otra Empresa Inventada',
      },
      {
        rol_familia: 'segundo_tutor',
        nombre_completo: 'Tutor Demo Dos',
        email: 'tutor.dos@ejemplo.invalid',
        telefono: '600 000 002',
        fecha_nacimiento: '1988-07-02',
        dni_numero: '00000000T',
        direccion_calle: 'Calle Inventada',
        direccion_numero: '12, 3.º B',
        direccion_cp: '46001',
        direccion_ciudad: 'Valencia',
        estudios: 'Formación profesional',
        empresa: 'Empresa Ficticia S.L.',
      },
    ],
    pedagogicos: {
      lactancia_estado: 'finalizada',
      control_esfinteres: 'panal_completo',
      siesta_horario_habitual: '13:00-15:00',
      siesta_numero_diario: 1,
      tipo_alimentacion: 'omnivora',
      idiomas_casa: ['es', 'va'],
      tiene_hermanos_en_centro: false,
    },
    servicios: [
      { servicio: 'comedor', respuesta: 'mensual', concepto_id: null },
      { servicio: 'matinera', respuesta: 'no', concepto_id: null },
    ],
    gastos_gestion: [{ forma: 'transferencia', con_justificante: true }],
    imagen: [{ respuesta: 'si', aceptado_en: FECHA }],
    medico: {
      alergias_graves: 'Ninguna conocida',
      alergias_leves: null,
      medicacion_habitual: null,
      notas_emergencia: null,
      medico_familia: 'Centro de salud inventado',
      telefono_emergencia: '600 000 009',
    },
  },
}

export const MANDATO_DE_EJEMPLO: DatosMandatoPdfV4 = {
  identificadorMandato: 'NIDO-EJEMPLO-0001-20260901',
  // El IBAN de ejemplo de la documentación SEPA: no es la cuenta de nadie.
  iban: 'ES9121000418450200051332',
  titular: 'Tutora Demo Uno',
  titularDocumento: '00000001R',
  titularDireccion: 'Calle Inventada, 12, 3.º B, 46001 Valencia (Valencia)',
  acreedorDireccion: 'Avenida de Ejemplo, 1, 46000 Valencia',
  acreedorCid: 'ES00ZZZ00000000X',
  firmaDataUrl: FIRMA,
  fechaFirmaIso: FECHA,
  nombreTecleado: 'Tutora Demo Uno',
}
