import { guardarYAbrir } from '../descargar'

// Guardar los bytes en la caché y abrirlos (spec app-movil-familia.md, «Las subidas y los PDF»). Con `expo-file-system`
// y `expo-sharing` simulados: lo que se mide es el orden (escribir antes de abrir) y que un fallo sea su clave, nunca
// «hecho».

const mockFicheros: {
  nombre: string
  existe: boolean
  borrado: boolean
  escrito: Uint8Array | null
}[] = []
let mockEscribir: (b: Uint8Array) => Promise<void> = async () => undefined
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    uri: string
    estado: { nombre: string; existe: boolean; borrado: boolean; escrito: Uint8Array | null }
    constructor(_dir: unknown, nombre: string) {
      this.uri = `file:///cache/${nombre}`
      this.estado = mockFicheros.find((f) => f.nombre === nombre) ?? {
        nombre,
        existe: false,
        borrado: false,
        escrito: null,
      }
      if (!mockFicheros.includes(this.estado)) mockFicheros.push(this.estado)
    }
    get exists() {
      return this.estado.existe
    }
    delete() {
      this.estado.borrado = true
      this.estado.existe = false
    }
    create() {
      this.estado.existe = true
    }
    async write(b: Uint8Array) {
      await mockEscribir(b)
      this.estado.escrito = b
    }
  },
}))
const mockDisponible = jest.fn()
const mockCompartir = jest.fn()
jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => mockDisponible(),
  shareAsync: (...a: unknown[]) => mockCompartir(...a),
}))

beforeEach(() => {
  mockFicheros.length = 0
  mockEscribir = async () => undefined
  mockDisponible.mockReset().mockResolvedValue(true)
  mockCompartir.mockReset().mockResolvedValue(undefined)
})

const BYTES = new Uint8Array([37, 80, 68, 70])

describe('guardar y abrir un fichero de la API', () => {
  it('lo escribe en la caché y lo abre con su tipo', async () => {
    expect(await guardarYAbrir(BYTES, 'informe.pdf', 'application/pdf')).toBeNull()
    expect(mockFicheros[0]!.escrito).toEqual(BYTES)
    expect(mockCompartir).toHaveBeenCalledWith('file:///cache/informe.pdf', {
      mimeType: 'application/pdf',
    })
  })

  it('uno con el mismo nombre de antes se sustituye, no se queda el viejo', async () => {
    mockFicheros.push({
      nombre: 'informe.pdf',
      existe: true,
      borrado: false,
      escrito: new Uint8Array([1]),
    })
    expect(await guardarYAbrir(BYTES, 'informe.pdf', 'application/pdf')).toBeNull()
    expect(mockFicheros[0]!.borrado).toBe(true)
    expect(mockFicheros[0]!.escrito).toEqual(BYTES)
  })

  it('si el móvil no puede abrirlo, o falla al escribir, su clave; y sin escribir no se abre nada', async () => {
    mockDisponible.mockResolvedValue(false)
    expect(await guardarYAbrir(BYTES, 'a.pdf', 'application/pdf')).toBe('app.descarga.no_se_abre')
    expect(mockCompartir).not.toHaveBeenCalled()
    mockDisponible.mockResolvedValue(true)
    mockEscribir = async () => {
      throw new Error('sin espacio')
    }
    expect(await guardarYAbrir(BYTES, 'b.pdf', 'application/pdf')).toBe('app.descarga.no_se_abre')
    expect(mockCompartir).not.toHaveBeenCalled()
  })

  it('si abrirlo falla, su clave', async () => {
    mockCompartir.mockRejectedValue(new Error('cancelado'))
    expect(await guardarYAbrir(BYTES, 'c.pdf', 'application/pdf')).toBe('app.descarga.no_se_abre')
  })
})
