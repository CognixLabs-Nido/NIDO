import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  asignarProfeAula,
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  crearFamiliaTutor,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestNino,
  type TestUser,
  datosMandatoV2,
  type TestCentro,
  antesDeValidar,
} from './setup'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/db'
import { borrarMandatos } from './mandatos-como-postgres'
import { firmarV3 } from './mandato-v3-de-test'

/**
 * F11-G-4 — RLS del modelo de "Altas con documentos" (cierra el pendiente de G-1) +
 * aislamiento entre centros. Cubre 2 tablas (mandatos_sepa, cambios_pendientes) y los 3
 * buckets privados (libro-familia, dni-tutores, mandato-sepa).
 *
 * (La parte de `datos_tutor` se retiró en F-2b-5 junto con el DROP de la tabla, ya
 * migrada a `familia_tutores`.)
 *
 * Criterios verificados:
 *  - mandatos_sepa: admin/tutor legal LEEN; profe NO; el IBAN viaja CIFRADO (iban_cifrado
 *    bytea) — el cliente nunca obtiene el texto claro (descifrar = RPC de Fase B, diferida).
 *  - cambios_pendientes: el tutor legal encola lo suyo (solicitado_por=auth.uid()); admin
 *    aprueba; profe/tutor NO deciden; aislamiento centro.
 *  - buckets: admin del centro o tutor legal del niño suben/leen su carpeta; profe NO; un
 *    tutor no escribe bajo el {ninoId} de otra familia.
 */

// PDF mínimo válido para los buckets (allowed_mime_types = application/pdf).
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n')
const IBAN_TEST = 'ES9121000418450200051332' // 24 chars, válido por longitud

describe('F11-G — RLS validación + buckets (mandatos_sepa / cambios_pendientes)', () => {
  let centroA: TestCentro
  let centroB: { id: string }
  let ninoA: TestNino // centroA, tutela de tutorA, en aula de profeA
  let ninoA2: TestNino // centroA, SIN tutela de tutorA (aislamiento intra-centro)
  let ninoB: TestNino // centroB
  let adminA: TestUser
  let profeA: TestUser
  let tutorA: TestUser
  let tutorB: TestUser
  let cAdminA: SupabaseClient<Database>
  let cProfeA: SupabaseClient<Database>
  let cTutorA: SupabaseClient<Database>
  let cTutorB: SupabaseClient<Database>

  beforeAll(async () => {
    centroA = await createTestCentro('Centro A G4')
    centroB = await createTestCentro('Centro B G4')
    const cursoA = await createTestCurso(centroA.id)
    const aulaA = await createTestAula(centroA.id, cursoA.id)

    ninoA = await createTestNino(centroA.id, 'Nino A G4')
    ninoA2 = await createTestNino(centroA.id, 'Nino A2 G4')
    ninoB = await createTestNino(centroB.id, 'Nino B G4')
    await matricular(ninoA.id, aulaA.id, cursoA.id)

    adminA = await createTestUser({ nombre: 'Admin A G4' })
    profeA = await createTestUser({ nombre: 'Profe A G4' })
    tutorA = await createTestUser({ nombre: 'Tutor A G4' })
    tutorB = await createTestUser({ nombre: 'Tutor B G4' })
    await asignarRol(adminA.id, centroA.id, 'admin')
    await asignarRol(profeA.id, centroA.id, 'profe')
    await asignarProfeAula(profeA.id, aulaA.id, cursoA.id)
    await crearVinculo(ninoA.id, tutorA.id, 'tutor_legal_principal', {})
    await crearVinculo(ninoB.id, tutorB.id, 'tutor_legal_principal', {})
    // F-2c-1: el gate del mandato es por FAMILIA (`es_tutor_de_familia` → `familia_tutores`).
    // El tutor de cada niño debe pertenecer a la familia del niño.
    await crearFamiliaTutor(ninoA.familia_id, tutorA.id, 'titular')
    await crearFamiliaTutor(ninoB.familia_id, tutorB.id, 'titular')

    cAdminA = await clientFor(adminA)
    cProfeA = await clientFor(profeA)
    cTutorA = await clientFor(tutorA)
    cTutorB = await clientFor(tutorB)
  })

  afterAll(async () => {
    // Limpieza explícita de las filas creadas en tablas con FK RESTRICT a usuarios.
    await serviceClient.from('cambios_pendientes').delete().eq('nino_id', ninoA.id)
    borrarMandatos('nino_id', ninoA.id)
    await deleteTestCentro(centroA.id)
    await deleteTestCentro(centroB.id)
    await deleteTestUser(adminA.id)
    await deleteTestUser(profeA.id)
    await deleteTestUser(tutorA.id)
    await deleteTestUser(tutorB.id)
  })

  // ─── mandatos_sepa ──────────────────────────────────────────────────────────
  describe('mandatos_sepa', () => {
    it('el tutor registra el mandato por RPC; el IBAN queda CIFRADO (nunca en claro)', async () => {
      // 2026-11-20: el mandato del alta, antes de validar (con la familia validada, va a la cola).
      const { error } = await antesDeValidar(ninoA.familia_id, () =>
        firmarV3(cTutorA, 'registrar_mandato_sepa', {
          p_familia_id: ninoA.familia_id,
          p_nino_id: ninoA.id,
          p_iban: IBAN_TEST,
          p_titular: 'Madre Test',
          p_identificador_mandato: `NIDO-G4-${ninoA.id.slice(0, 8)}`,
          p_documento_path: `${centroA.id}/${ninoA.id}/mandato.pdf`,
          p_firma_imagen: null,
          p_nombre_tecleado: 'Madre Test',
          p_texto_hash: 'a'.repeat(64),
          ...datosMandatoV2(centroA),
          p_ip_address: null,
          p_user_agent: null,
          p_fecha_firma: null,
        } as never)
      )
      expect(error).toBeNull()

      // El tutor ve su mandato, pero el IBAN viaja como bytea cifrado (no el texto claro).
      const { data, error: selErr } = await cTutorA
        .from('mandatos_sepa')
        // `20270221120000`: el titular ya no se lee de la tabla con sesión (va por `titular_mandatos`).
        .select('id, iban_cifrado')
        .eq('nino_id', ninoA.id)
        .maybeSingle()
      expect(selErr).toBeNull()
      expect(data).not.toBeNull()
      expect(JSON.stringify(data)).not.toContain(IBAN_TEST) // jamás el IBAN en claro
    })

    it('profe NO ve el mandato; aislamiento entre centros', async () => {
      const profe = await cProfeA.from('mandatos_sepa').select('id').eq('nino_id', ninoA.id)
      expect(profe.data ?? []).toHaveLength(0)
      const ajeno = await cTutorB.from('mandatos_sepa').select('id').eq('nino_id', ninoA.id)
      expect(ajeno.data ?? []).toHaveLength(0)
    })
  })

  // ─── cambios_pendientes ──────────────────────────────────────────────────────
  describe('cambios_pendientes', () => {
    let cambioId: string

    it('el tutor legal encola un cambio suyo (solicitado_por=auth.uid())', async () => {
      const r = await cTutorA
        .from('cambios_pendientes')
        .insert({
          centro_id: centroA.id,
          nino_id: ninoA.id,
          entidad: 'ninos_familia',
          registro_id: ninoA.id,
          payload: { direccion_calle: 'Calle Nueva' },
          solicitado_por: tutorA.id,
        })
        .select('id')
        .maybeSingle()
      expect(r.error).toBeNull()
      expect(r.data).not.toBeNull()
      cambioId = r.data!.id
    })

    it('NO se puede encolar suplantando solicitado_por, ni para un niño ajeno', async () => {
      const suplant = await cTutorA
        .from('cambios_pendientes')
        .insert({
          centro_id: centroA.id,
          nino_id: ninoA.id,
          entidad: 'ninos_familia',
          registro_id: ninoA.id,
          payload: { x: 1 },
          solicitado_por: adminA.id, // != auth.uid()
        })
        .select('id')
        .maybeSingle()
      expect(suplant.error).not.toBeNull()

      const ajeno = await cTutorB
        .from('cambios_pendientes')
        .insert({
          centro_id: centroA.id,
          nino_id: ninoA.id,
          entidad: 'ninos_familia',
          registro_id: ninoA.id,
          payload: { x: 1 },
          solicitado_por: tutorB.id,
        })
        .select('id')
        .maybeSingle()
      expect(ajeno.error).not.toBeNull()
    })

    it('solo el admin decide (aprobar); profe/tutor NO (USING → 0 filas)', async () => {
      const tutor = await cTutorA
        .from('cambios_pendientes')
        .update({
          estado: 'aprobado',
          revisado_por: tutorA.id,
          decided_at: new Date().toISOString(),
        })
        .eq('id', cambioId)
        .select('id')
        .maybeSingle()
      expect(tutor.data).toBeNull() // USING es_admin → 0 filas

      const admin = await cAdminA
        .from('cambios_pendientes')
        .update({
          estado: 'aprobado',
          revisado_por: adminA.id,
          decided_at: new Date().toISOString(),
        })
        .eq('id', cambioId)
        .select('id, estado')
        .maybeSingle()
      expect(admin.error).toBeNull()
      expect(admin.data?.estado).toBe('aprobado')
    })
  })

  // ─── buckets de Storage ──────────────────────────────────────────────────────
  describe('buckets (libro-familia / dni-tutores / mandato-sepa)', () => {
    // mandato-sepa ya no admite la ruta del niño (20270204120000): los mandatos van por la de la
    // familia (`f2c4-domiciliacion-storage-familia`). Aquí, que por la del niño no sube nadie.
    it('mandato-sepa: por la ruta del niño no sube ni el tutor legal', async () => {
      const r = await cTutorA.storage
        .from('mandato-sepa')
        .upload(`${centroA.id}/${ninoA.id}/mandato-sepa.pdf`, PDF, {
          contentType: 'application/pdf',
          upsert: false,
        })
      expect(r.error?.message ?? 'SIN ERROR: subió').toMatch(/row-level security/i)
    })

    for (const bucket of ['libro-familia', 'dni-tutores'] as const) {
      it(`${bucket}: tutor sube su carpeta; profe NO; tutor no escribe carpeta ajena`, async () => {
        const propio = await cTutorA.storage
          .from(bucket)
          .upload(`${centroA.id}/${ninoA.id}/${bucket}.pdf`, PDF, {
            contentType: 'application/pdf',
            upsert: true,
          })
        expect(propio.error).toBeNull()

        const profe = await cProfeA.storage
          .from(bucket)
          .upload(`${centroA.id}/${ninoA.id}/profe.pdf`, PDF, {
            contentType: 'application/pdf',
            upsert: true,
          })
        expect(profe.error).toBeTruthy() // profe no es admin ni tutor legal

        const ajeno = await cTutorA.storage
          .from(bucket)
          .upload(`${centroA.id}/${ninoA2.id}/ajeno.pdf`, PDF, {
            contentType: 'application/pdf',
            upsert: true,
          })
        expect(ajeno.error).toBeTruthy() // tutorA no es tutor legal de ninoA2
      })
    }

    // Recoge lo que ha subido. Su limpieza borra el centro y no los ficheros: así quedaron en
    // producción 60 PDF bajo 20 centros que ya no existen (operación 20270106120000). Comprueba
    // que ya no están; un `remove` sin error no lo demuestra.
    it('recoge lo que ha subido: los dos ficheros ya no están en Storage', async () => {
      const rutas = (['libro-familia', 'dni-tutores'] as const).map(
        (b) => [b, `${centroA.id}/${ninoA.id}/${b}.pdf`] as const
      )
      for (const [b, r] of rutas) {
        expect((await serviceClient.storage.from(b).exists(r)).data).toBe(true) // premisa
      }
      for (const [b, r] of rutas) {
        expect((await serviceClient.storage.from(b).remove([r])).error).toBeNull()
      }
      for (const [b, r] of rutas) {
        expect((await serviceClient.storage.from(b).exists(r)).data).toBe(false)
      }
    })
  })
})
