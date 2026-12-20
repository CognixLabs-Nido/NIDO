// Check «Sentry — el error de servidor llega antes de congelar» (medido primero en la rama mut/sentry-receptor,
// 2026-12-19): imita lo que Vercel hace con una función Node, para medir si un error de servidor llega a Sentry. Se carga con NODE_OPTIONS="-r ./scripts/ci/vercel-simulado.cjs".
//
// Lo que imita (doc de Vercel, @vercel/functions: «waitUntil() is available in Node.js and in the Edge Runtime»;
// PR getsentry/sentry-javascript#24910: «On Vercel, a function can be suspended as soon as it sends the response»):
// - cada petición corre con un contexto en `globalThis[Symbol.for('@vercel/request-context')]` que tiene
//   `waitUntil(promesa)`;
// - cuando la respuesta se cierra y lo registrado en waitUntil ha terminado, la instancia se SUSPENDE: aquí, SIGSTOP
//   al propio proceso. Lo descongela la sonda con SIGCONT, después de medir.
// Solo congela tras las peticiones a las sondas (/sonda.sentry/… y /api/sonda-sentry): el arranque y los estáticos no.
'use strict'
const http = require('node:http')
const { AsyncLocalStorage } = require('node:async_hooks')
const { appendFileSync } = require('node:fs')

const MARCAS = process.env.VERCEL_SIMULADO_MARCAS
if (MARCAS) {
  const contexto = new AsyncLocalStorage()
  globalThis[Symbol.for('@vercel/request-context')] = { get: () => contexto.getStore() }

  const emitir = http.Server.prototype.emit
  http.Server.prototype.emit = function (evento, req, res) {
    if (
      evento !== 'request' ||
      !/^\/(sonda\.sentry|api\/sonda-sentry)(\/|$|\?)/.test(req.url ?? '')
    )
      return emitir.apply(this, arguments)
    const pendientes = []
    const ctx = {
      waitUntil(p) {
        pendientes.push(Promise.resolve(p).catch(() => {}))
      },
    }
    res.once('close', () => {
      setImmediate(async () => {
        // Lo que se registre mientras se espera también cuenta, como en Vercel.
        let vistos = -1
        while (vistos !== pendientes.length) {
          vistos = pendientes.length
          await Promise.all(pendientes.slice())
        }
        appendFileSync(
          MARCAS,
          JSON.stringify({
            pid: process.pid,
            url: req.url,
            waitUntil: vistos,
            cuando: Date.now(),
          }) + '\n'
        )
        process.kill(process.pid, 'SIGSTOP')
      })
    })
    return contexto.run(ctx, () => emitir.apply(this, arguments))
  }
}
