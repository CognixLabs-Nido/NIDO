// Check «Sentry — el error de servidor llega antes de congelar» (medido primero en la rama mut/sentry-receptor,
// 2026-12-19/20; check permanente por decisión del 2026-12-20). ¿Llega a Sentry un error de servidor cuando la
// función se congela al terminar la respuesta, como en Vercel? Arranca `next start` (con o sin el simulacro de
// `vercel-simulado.cjs`), provoca los errores de las dos sondas (scripts/ci/sentry-sondas/) y mira el receptor
// falso (scripts/ci/receptor-sentry.mjs) antes y después de descongelar.
//
// Uso: node scripts/ci/sonda-vercel.mjs <variante> <congelar: si|no>     (con SENTRY_RECIBIDOS)
//   V0 no  — control del instrumento: sin congelar, cada error llega, una vez. Y S4: dos LecturaFallida en una
//            petición llegan las dos.
//   V2 si  — lo que vigila el check: congelando, el SDK registra en waitUntil y el error llega ANTES de congelar,
//            una vez. Con @sentry/nextjs 11.1.0 (V1 de la medida, run 50549640288) no llegaba hasta descongelar.
// Las PREMISAS (que el instrumento mide lo que dice) y las AFIRMACIONES (lo vigilado) salen con 1 si fallan.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const [variante, congelarArg] = process.argv.slice(2)
const congelar = congelarArg === 'si'
const RECIBIDOS = process.env.SENTRY_RECIBIDOS
if (!variante || !['si', 'no'].includes(congelarArg) || !RECIBIDOS) {
  console.error('uso: sonda-vercel.mjs <variante> <si|no> (con SENTRY_RECIBIDOS)')
  process.exit(2)
}
const MARCAS = `${RECIBIDOS}.marcas-${variante}`
const CONEXIONES = `${RECIBIDOS}.conexiones`
const PUERTO = 3001
const RETRASO_MS = 500
const espera = (ms) => new Promise((r) => setTimeout(r, ms))
const resultado = {
  variante,
  congelar,
  retraso_ms: RETRASO_MS,
  premisas: {},
  medidas: {},
  afirmaciones: {},
}

function premisa(nombre, ok, detalle) {
  resultado.premisas[nombre] = { ok, detalle }
  if (!ok) {
    console.error(`PREMISA ${nombre} FALLA (el instrumento no mide):`, JSON.stringify(detalle))
    terminar(1)
  }
}

function eventos() {
  if (!existsSync(RECIBIDOS)) return []
  return readFileSync(RECIBIDOS, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((l) => {
      const f = JSON.parse(l)
      return f.items
        .filter((i) => i.tipo === 'event')
        .flatMap((i) => i.mensajes.map((m) => ({ m, cuando: Date.parse(f.cuando) })))
    })
}
const llegados = (trozo, desde) => eventos().filter((e) => e.m.includes(trozo) && e.cuando >= desde)
const lineas = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : [])
const marcas = () => lineas(MARCAS).map((l) => JSON.parse(l))
const conexionesDesde = (t) => lineas(CONEXIONES).filter((l) => Number(l.split(' ')[0]) >= t).length

function estadoProceso(pid) {
  try {
    return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')[0]
  } catch {
    return null
  }
}

let servidor = null
const congelados = new Set()
function terminar(codigo) {
  for (const pid of congelados) {
    try {
      process.kill(pid, 'SIGCONT')
    } catch {}
  }
  if (servidor) {
    try {
      process.kill(-servidor.pid, 'SIGKILL')
    } catch {}
  }
  writeFileSync(`sonda-vercel-${variante}.json`, JSON.stringify(resultado, null, 2))
  console.warn('SONDA VERCEL', JSON.stringify(resultado))
  process.exit(codigo)
}

// P1: el SDK que carga el servidor es el que fija package.json (el build mide el SDK del repo, no otro).
const desdeNextjs = createRequire(resolve('node_modules/@sentry/nextjs/package.json'))
const versionNext = desdeNextjs('./package.json').version
const versionNode = desdeNextjs('@sentry/node/package.json').version
const fijada = JSON.parse(readFileSync('package.json', 'utf8')).dependencies['@sentry/nextjs']
premisa('P1_sdk_del_repo', versionNext === fijada, {
  nextjs: versionNext,
  node: versionNode,
  package_json: fijada,
})

writeFileSync(`${RECIBIDOS}.retraso`, String(RETRASO_MS))
const env = { ...process.env }
delete env.VERCEL
if (congelar) {
  env.VERCEL = '1'
  env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ''} -r ./scripts/ci/vercel-simulado.cjs`.trim()
  env.VERCEL_SIMULADO_MARCAS = MARCAS
}
servidor = spawn('npx', ['next', 'start', '-p', String(PUERTO)], {
  env,
  stdio: 'inherit',
  detached: true,
})

let listo = false
for (let i = 0; i < 120 && !listo; i++) {
  try {
    listo = (await fetch(`http://localhost:${PUERTO}/es/login`)).ok
  } catch {}
  if (!listo) await espera(1000)
}
premisa('P0_servidor_arranca', listo, {})

const SONDAS = [
  { id: 'S1_servidor_render', ruta: '/sonda.sentry/servidor', trozo: 'sonda-servidor-render' },
  { id: 'S3_route_handler', ruta: '/api/sonda-sentry', trozo: 'sonda-route-handler' },
]

for (const s of SONDAS) {
  // Sin envíos en 6 s, el transporte (keepAlive, timeout 2 s) ya no tiene un socket abierto con el receptor: el
  // envío abre una conexión nueva y paga el retraso del receptor.
  await espera(6000)
  const t0 = Date.now()
  const r = await fetch(`http://localhost:${PUERTO}${s.ruta}`)
  await r.text()
  // P2: la sonda revienta de verdad (un 404 diría que la copia a src/app no se hizo).
  premisa(`P2_${s.id}_revienta`, r.status === 500, { ruta: s.ruta, status: r.status })
  const m = { status: r.status }
  if (congelar) {
    let marca = null
    for (let i = 0; i < 40 && !marca; i++) {
      marca = marcas().find((x) => x.url === s.ruta && x.cuando >= t0) ?? null
      if (!marca) await espera(500)
    }
    premisa(`P3_${s.id}_marca_de_congelado`, marca !== null, { ruta: s.ruta })
    congelados.add(marca.pid)
    await espera(300)
    const estado = estadoProceso(marca.pid)
    premisa(`P3_${s.id}_proceso_parado`, estado === 'T', { pid: marca.pid, estado })
    m.waitUntil_registrados = marca.waitUntil
    m.ms_hasta_congelar = marca.cuando - t0
    m.llega_antes_de_congelar = llegados(s.trozo, t0).some((e) => e.cuando <= marca.cuando)
    m.conexiones_nuevas = conexionesDesde(t0)
    await espera(3000)
    process.kill(marca.pid, 'SIGCONT')
    congelados.delete(marca.pid)
    // Tras descongelar, tiempo para que salga un posible segundo envío: el check también lo vería.
    await espera(8000)
  } else {
    let ok = false
    for (let i = 0; i < 20 && !ok; i++) {
      ok = llegados(s.trozo, t0).length > 0
      if (!ok) await espera(500)
    }
    m.llega_10s = ok
    m.conexiones_nuevas = conexionesDesde(t0)
    await espera(3000)
  }
  m.veces = llegados(s.trozo, t0).length
  resultado.medidas[s.id] = m
}

// S4 (decisión del 2026-12-20, «el digest distinto por lectura se mide en el simulacro»): una petición con DOS
// LecturaFallida distintas; tienen que llegar las DOS, no la primera repetida. Sin congelar (V0): lo que se mide es
// qué errores reporta Next, no cuándo salen. Control negativo (mut/cartel-digest): con un `digest` fijo, una.
if (!congelar) {
  await espera(6000)
  const t0 = Date.now()
  const r = await fetch(`http://localhost:${PUERTO}/sonda.sentry/dos-lecturas`)
  await r.text()
  premisa('P2_S4_dos_lecturas_existe', r.status !== 404, { status: r.status })
  const trozos = ['sonda-lectura-1', 'sonda-lectura-2']
  for (let i = 0; i < 20 && !trozos.every((t) => llegados(t, t0).length > 0); i++) await espera(500)
  await espera(3000)
  resultado.medidas.S4_dos_lecturas = {
    status: r.status,
    lectura_1: llegados('sonda-lectura-1', t0).length,
    lectura_2: llegados('sonda-lectura-2', t0).length,
  }
}

// P4: el retraso muerde: cada envío abrió una conexión nueva (si no, «llega antes» no diría nada).
// Congelando, solo se mira en las sondas cuyo error llegó antes de congelar: es la premisa de ESE verde. Si no
// llegó, el envío sale tras descongelar y puede reutilizar la conexión de la sonda anterior (medido con la
// 11.1.0, run 50680842950: S3 con 0 conexiones), y P4 taparía el rojo de `waitUntil` con el suyo.
const sondasP4 = SONDAS.filter(
  (s) => !congelar || resultado.medidas[s.id].llega_antes_de_congelar === true
)
premisa(
  'P4_conexion_nueva_por_envio',
  sondasP4.every((s) => resultado.medidas[s.id].conexiones_nuevas >= 1),
  { sondas_miradas: sondasP4.map((s) => s.id), medidas: resultado.medidas }
)

const fallos = []
function afirma(nombre, ok, detalle) {
  resultado.afirmaciones[nombre] = { ok, detalle }
  if (!ok) fallos.push(nombre)
}
for (const s of SONDAS) {
  const m = resultado.medidas[s.id]
  if (congelar) {
    afirma(`${s.id}_waitUntil`, m.waitUntil_registrados >= 1, m.waitUntil_registrados)
    afirma(`${s.id}_llega_antes_de_congelar`, m.llega_antes_de_congelar === true, m)
  } else {
    afirma(`${s.id}_llega`, m.llega_10s === true, m)
  }
  afirma(`${s.id}_una_vez`, m.veces === 1, m.veces)
}
if (!congelar) {
  const m = resultado.medidas.S4_dos_lecturas
  // Premisa de la afirmación: algo de la sonda llegó (si no llega ninguna, el instrumento no mide nada).
  premisa('P5_S4_llega_alguna', m.lectura_1 + m.lectura_2 >= 1, m)
  afirma('S4_dos_lecturas_llegan_las_dos', m.lectura_1 >= 1 && m.lectura_2 >= 1, m)
}
if (fallos.length) {
  console.error(`AFIRMACIONES QUE FALLAN en ${variante}:`, fallos.join(', '))
  terminar(1)
}
terminar(0)
