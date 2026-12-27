import { describe, expect, it } from 'vitest'

import { caducidadDelToken, centroDeLaCabecera, tokenDeLaCabecera } from '../sesion'

const jwt = (carga: object) =>
  `${Buffer.from('{"alg":"ES256"}').toString('base64url')}.${Buffer.from(JSON.stringify(carga)).toString('base64url')}.firma-de-prueba-x`

describe('las cabeceras de la app (decisión del 2026-12-27)', () => {
  it('el token: solo «Bearer <token>», nada más', () => {
    const t = jwt({ exp: 1 })
    expect(tokenDeLaCabecera(`Bearer ${t}`)).toBe(t)
    expect(tokenDeLaCabecera(null)).toBeNull()
    expect(tokenDeLaCabecera(t)).toBeNull()
    expect(tokenDeLaCabecera(`bearer ${t}`)).toBeNull()
    expect(tokenDeLaCabecera(`Bearer ${t} otra-cosa`)).toBeNull()
    expect(tokenDeLaCabecera('Bearer corto')).toBeNull()
  })

  it('el centro: un uuid, en minúsculas; cualquier otra cosa no cuenta', () => {
    expect(centroDeLaCabecera('6F9619FF-8B86-D011-B42D-00C04FC964FF')).toBe(
      '6f9619ff-8b86-d011-b42d-00c04fc964ff'
    )
    expect(centroDeLaCabecera(null)).toBeNull()
    expect(centroDeLaCabecera('')).toBeNull()
    expect(centroDeLaCabecera("' or 1=1 --")).toBeNull()
  })

  it('la caducidad del token: su exp, o null si no se puede leer', () => {
    expect(caducidadDelToken(jwt({ exp: 1893456000, sub: 'x' }))).toBe(1893456000)
    expect(caducidadDelToken(jwt({ sub: 'x' }))).toBeNull()
    expect(caducidadDelToken('no.es.un-jwt')).toBeNull()
    expect(caducidadDelToken('dos.partes')).toBeNull()
  })
})
