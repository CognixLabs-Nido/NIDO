import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { comoPostgres } from './documentos-centro-fixture'
import { borrarMandatos, insertarMandatoV1Existente } from './mandatos-como-postgres'
import {
  createTestCentro,
  createTestNino,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestCentro,
  type TestUser,
} from './setup'

/**
 * La ruta del PDF de un mandato cambia solo por `privado.cambiar_ruta_pdf_mandato` (`20270222120000`; decisión de
 * Jose del 2026-12-02: una función con nombre y un marcador, nunca un trigger apagado). `zz_firma_inmutable` acepta el
 * cambio de `documento_path`, y nada más, con el marcador `app.cambiar_ruta_pdf_mandato` = el id y sin humano.
 *
 * Un mandato v1 con la ruta del niño, como los de producción (v1 está cerrado a todos: se crea como postgres con
 * `insertarMandatoV1Existente`, la excepción de los v1 escrita en `mandato-titular-bajo-llave`).
 */
const BUCKET = 'mandato-sepa'
let centro: TestCentro
let admin: TestUser
let id = ''
let vieja = ''
let nueva = ''
const bytes = Buffer.from('%PDF-1.4\n% ruta del mandato\n%%EOF\n')

function psql(sql: string): string {
  try {
    return comoPostgres(sql)
  } catch (e) {
    return `ERROR ${String((e as { stderr?: string }).stderr ?? e).trim()}`
  }
}
const ruta = () => psql(`SELECT documento_path FROM public.mandatos_sepa WHERE id = '${id}';`)

beforeAll(async () => {
  admin = await createTestUser({ nombre: 'Admin ruta pdf mandato' })
  centro = await createTestCentro('Ruta pdf mandato')
  const n = await createTestNino(centro.id, 'Niño ruta pdf mandato')
  vieja = `${centro.id}/${n.id}/mandato.pdf`
  const sub = await serviceClient.storage
    .from(BUCKET)
    .upload(vieja, bytes, { contentType: 'application/pdf', upsert: false })
  if (sub.error) throw new Error(`subir: ${sub.error.message}`)
  const r = insertarMandatoV1Existente(
    {
      centro_id: centro.id,
      familia_id: n.familia_id,
      nino_id: n.id,
      usuario_id: admin.id,
      titular: 'Titular ruta pdf',
      iban_ultimos4: '5766',
      metodo_firma: 'digital',
      identificador_mandato: 'NIDO-RUTA-PDF',
      estado: 'activo',
      texto_hash: 'a'.repeat(64),
      fecha_firma: '2026-10-01T10:00:00Z',
      documento_path: vieja,
    },
    { iban: 'ES7620770024003102575766' }
  )
  if (r.error) throw new Error(`mandato: ${r.error.code} ${r.error.message}`)
  id = r.data!.id
  nueva = psql(
    `SELECT regexp_replace(documento_path, '[^/]+$', '') || 'mandato-' || substr(md5(id::text || ':2026-12-02'), 1, 16) || '.pdf' FROM public.mandatos_sepa WHERE id = '${id}';`
  )
}, 300_000)

afterAll(async () => {
  await serviceClient.storage.from(BUCKET).remove([vieja, nueva].filter(Boolean))
  if (centro) {
    borrarMandatos('centro_id', centro.id)
    await deleteTestCentro(centro.id)
  }
  if (admin) await deleteTestUser(admin.id)
}, 300_000)

describe('la ruta del PDF del mandato, solo por la función con nombre', () => {
  it('premisa: el mandato nombra la ruta vieja, que existe, y la nueva es otra de su carpeta', async () => {
    expect(ruta()).toBe(vieja)
    expect(nueva).toMatch(new RegExp(`^${centro.id}/[0-9a-f-]{36}/mandato-[0-9a-f]{16}\\.pdf$`))
    expect((await serviceClient.storage.from(BUCKET).download(vieja)).error).toBeNull()
  })

  it('como postgres, sin el marcador, la ruta no cambia', () => {
    const r = psql(
      `UPDATE public.mandatos_sepa SET documento_path = '${nueva}' WHERE id = '${id}';`
    )
    expect(r).toMatch(/una firma no cambia/)
    expect(ruta()).toBe(vieja)
  })

  it('con el marcador de su id, nada más que la ruta: cambiar otra columna no pasa', () => {
    const r = psql(
      `BEGIN; SELECT set_config('app.cambiar_ruta_pdf_mandato', '${id}', true);
       UPDATE public.mandatos_sepa SET documento_path = '${nueva}', user_agent = 'otro' WHERE id = '${id}'; COMMIT;`
    )
    expect(r).toMatch(/una firma no cambia/)
    expect(ruta()).toBe(vieja)
  })

  it('ni una sesión ni service_role ejecutan la función', () => {
    for (const rol of ['authenticated', 'service_role']) {
      const r = psql(
        `BEGIN; SET LOCAL ROLE ${rol}; SELECT privado.cambiar_ruta_pdf_mandato(ARRAY['${id}']::uuid[]); COMMIT;`
      )
      expect(r, rol).toMatch(/permission denied/)
    }
    expect(ruta()).toBe(vieja)
  })

  it('sin la copia en el bucket, la función no cambia nada', () => {
    const r = psql(`SELECT privado.cambiar_ruta_pdf_mandato(ARRAY['${id}']::uuid[]);`)
    expect(r).toMatch(/de 1 PDF, 0 tienen su copia/)
    expect(ruta()).toBe(vieja)
  })

  it('con la copia, la función cambia la ruta; una segunda vez, no', async () => {
    const copia = await serviceClient.storage.from(BUCKET).copy(vieja, nueva)
    expect(copia.error).toBeNull()
    expect(psql(`SELECT privado.cambiar_ruta_pdf_mandato(ARRAY['${id}']::uuid[]);`)).toBe('1')
    expect(ruta()).toBe(nueva)
    const d = await serviceClient.storage.from(BUCKET).download(nueva)
    expect(Buffer.from(await d.data!.arrayBuffer()).equals(bytes)).toBe(true)
    expect(psql(`SELECT privado.cambiar_ruta_pdf_mandato(ARRAY['${id}']::uuid[]);`)).toMatch(
      /alguno ya nombra su ruta nueva/
    )
  })
})
