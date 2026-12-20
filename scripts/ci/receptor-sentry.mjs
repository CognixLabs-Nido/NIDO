// Receptor FALSO de Sentry para la CI: recoge los envíos que la app hace a «Sentry» y los apunta en un fichero,
// para medir qué errores llegan de verdad. Nunca habla con el Sentry real.
//
// Uso: node scripts/ci/receptor-sentry.mjs <cert.pem> <key.pem> <salida.ndjson> [puerto=443]
// El DSN de la app apunta a o1.ingest.de.sentry.io (que /etc/hosts resuelve a 127.0.0.1): pasa el filtro de la UE
// (`dsnDeLaUE`) y el túnel /monitoring, que reescribe siempre a https://o<org>.ingest.<región>.sentry.io/.
//
// Retraso de red (simulacro de Vercel): si existe `<salida>.retraso` con un número de ms, cada conexión nueva
// espera ese tiempo antes de llegar al HTTPS (el TLS no avanza mientras). En localhost el envío tarda ~1 ms y
// saldría siempre antes de que la función se congele; el retraso es una SUPOSICIÓN, no la latencia real.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { connect, createServer as createTcpServer } from 'node:net'
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib'

const [cert, key, salida, puerto = '443'] = process.argv.slice(2)
if (!cert || !key || !salida) {
  console.error('uso: receptor-sentry.mjs <cert.pem> <key.pem> <salida.ndjson> [puerto]')
  process.exit(2)
}

function descomprimir(cuerpo, codificacion) {
  if (codificacion === 'gzip') return gunzipSync(cuerpo)
  if (codificacion === 'br') return brotliDecompressSync(cuerpo)
  if (codificacion === 'deflate') return inflateSync(cuerpo)
  return cuerpo
}

// Un envelope son líneas JSON: cabecera, y por cada item su cabecera y su carga.
function leerEnvelope(texto) {
  const lineas = texto.split('\n').filter((l) => l.length > 0)
  const items = []
  for (let i = 1; i < lineas.length; i += 2) {
    let cab = {}
    let carga = null
    try {
      cab = JSON.parse(lineas[i])
    } catch {}
    try {
      carga = JSON.parse(lineas[i + 1] ?? 'null')
    } catch {}
    const valores = carga?.exception?.values ?? []
    items.push({
      tipo: cab.type ?? null,
      mensajes: valores.map((v) => `${v.type ?? ''}: ${v.value ?? ''}`),
      mecanismo: valores.map((v) => v.mechanism?.type ?? null),
      entorno: carga?.environment ?? null,
      plataforma: carga?.platform ?? null,
      url: carga?.request?.url ?? null,
    })
  }
  return items
}

const https = createServer({ cert: readFileSync(cert), key: readFileSync(key) }, (req, res) => {
  const trozos = []
  req.on('data', (t) => trozos.push(t))
  req.on('end', () => {
    let items = []
    let error = null
    try {
      const cuerpo = descomprimir(Buffer.concat(trozos), req.headers['content-encoding'])
      items = leerEnvelope(cuerpo.toString('utf8'))
    } catch (e) {
      error = String(e)
    }
    const fila = {
      cuando: new Date().toISOString(),
      metodo: req.method,
      ruta: req.url,
      items,
      error,
    }
    appendFileSync(salida, JSON.stringify(fila) + '\n')
    console.warn('[receptor-sentry]', JSON.stringify(fila))
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end('{}')
  })
})
https.listen(0, '127.0.0.1', () => {
  const interno = https.address().port
  createTcpServer((cliente) => {
    const ficheroRetraso = `${salida}.retraso`
    const ms = existsSync(ficheroRetraso)
      ? Number(readFileSync(ficheroRetraso, 'utf8').trim()) || 0
      : 0
    // Cada conexión nueva queda apuntada: el transporte del SDK reutiliza sockets (keepAlive), y el retraso solo
    // muerde en una conexión nueva. El simulacro afirma que su envío abrió una.
    appendFileSync(`${salida}.conexiones`, `${Date.now()} ${ms}\n`)
    cliente.pause()
    setTimeout(() => {
      const destino = connect(interno, '127.0.0.1', () => {
        cliente.pipe(destino)
        destino.pipe(cliente)
        cliente.resume()
      })
      destino.on('error', () => cliente.destroy())
      cliente.on('error', () => destino.destroy())
    }, ms)
  }).listen(Number(puerto), '127.0.0.1', () => {
    console.warn(`[receptor-sentry] escuchando en 127.0.0.1:${puerto} (→ ${interno}) → ${salida}`)
  })
})
