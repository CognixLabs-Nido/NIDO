#!/usr/bin/env node
// Compara dos huellas de catálogo (scripts/vigia/huella.sql) y dice qué objetos difieren.
//
// Uso: node scripts/vigia/comparar-huellas.mjs <produccion.tsv> <efimera.tsv> [conocidas.tsv]
//
// Cada línea de una huella es «tipo<TAB>objeto<TAB>valor». Imprime tipo y objeto (nombres que ya
// están en el repo), nunca el md5 ni la definición: el log del job es público. Solo los permisos,
// que la huella guarda en claro (roles y privilegios), se enseñan con sus dos lados.
//
// Las diferencias conocidas (fichero opcional, «tipo<TAB>objeto<TAB>motivo», `#` comenta) no
// cuentan como deriva; si una ya no aparece, se avisa para quitarla de la lista.
//
// Sale con 1 si hay alguna diferencia no conocida, con 2 si falta un fichero, una huella está vacía o
// una no trae ningún cuerpo de función. Antes de comparar dice cuántos objetos de cada tipo hay por lado.
import fs from 'node:fs'

function leerHuella(ruta) {
  const mapa = new Map()
  for (const linea of fs.readFileSync(ruta, 'utf8').split('\n')) {
    if (!linea.trim()) continue
    const [tipo, objeto, h] = linea.split('\t')
    mapa.set(`${tipo}\t${objeto}`, h)
  }
  return mapa
}

function leerConocidas(ruta) {
  const conocidas = new Set()
  if (!ruta) return conocidas
  for (const linea of fs.readFileSync(ruta, 'utf8').split('\n')) {
    if (!linea.trim() || linea.startsWith('#')) continue
    const [tipo, objeto] = linea.split('\t')
    conocidas.add(`${tipo}\t${objeto}`)
  }
  return conocidas
}

const [rutaProd, rutaEfimera, rutaConocidas] = process.argv.slice(2)
if (!rutaProd || !rutaEfimera) {
  console.error('Uso: comparar-huellas.mjs <produccion.tsv> <efimera.tsv> [conocidas.tsv]')
  process.exit(2)
}
const prod = leerHuella(rutaProd)
const efimera = leerHuella(rutaEfimera)
const conocidas = leerConocidas(rutaConocidas)
if (prod.size === 0 || efimera.size === 0) {
  console.error(`Huella vacía: producción ${prod.size} filas, efímera ${efimera.size} filas`)
  process.exit(2)
}

// Cuántos objetos de cada tipo se comparan, en los dos lados: un «sin deriva» tiene que decir sobre
// cuántos. Si un lado no trae ningún cuerpo de función, la huella está ciega para lo que más se toca a
// mano (una función editada en el panel), y eso no es «sin deriva».
const porTipo = (mapa) => {
  const n = new Map()
  for (const clave of mapa.keys()) {
    const tipo = clave.split('\t')[0]
    n.set(tipo, (n.get(tipo) ?? 0) + 1)
  }
  return n
}
console.log(`Huellas: producción ${prod.size} filas, efímera ${efimera.size} filas.`)
const tiposProd = porTipo(prod)
const tiposEfimera = porTipo(efimera)
for (const tipo of [...new Set([...tiposProd.keys(), ...tiposEfimera.keys()])].sort()) {
  console.log(
    `  ${tipo}: producción ${tiposProd.get(tipo) ?? 0}, efímera ${tiposEfimera.get(tipo) ?? 0}`
  )
}
if (!tiposProd.get('funcion.cuerpo') || !tiposEfimera.get('funcion.cuerpo')) {
  console.error('Una huella no trae ningún cuerpo de función: la comparación de cuerpos está ciega')
  process.exit(2)
}

const diferencias = []
for (const [clave, h] of prod) {
  if (!efimera.has(clave)) diferencias.push({ clave, como: 'solo en producción' })
  else if (efimera.get(clave) !== h) diferencias.push({ clave, como: 'difiere' })
}
for (const clave of efimera.keys()) {
  if (!prod.has(clave)) diferencias.push({ clave, como: 'solo en el repo (efímera)' })
}
diferencias.sort((a, b) => a.clave.localeCompare(b.clave))

const nuevas = diferencias.filter((d) => !conocidas.has(d.clave))
const vistas = new Set(diferencias.map((d) => d.clave))
const caducadas = [...conocidas].filter((c) => !vistas.has(c))

const fmt = (clave) => clave.replace('\t', ' ')
for (const d of diferencias.filter((d) => conocidas.has(d.clave))) {
  console.log(`  conocida (no cuenta): ${d.como}: ${fmt(d.clave)}`)
}
for (const c of caducadas) {
  console.log(`  AVISO: la diferencia conocida «${fmt(c)}» ya no aparece; quítala de la lista`)
}
if (nuevas.length === 0) {
  console.log('Sin deriva de catálogo.')
  process.exit(0)
}
// Los permisos van en claro en la huella (roles y privilegios, no datos): se enseñan los dos lados.
const enClaro = (clave) => /^(funcion\.permisos|tabla\.permisos|default_privileges)\t/.test(clave)
console.log(`DERIVA DE CATÁLOGO: ${nuevas.length} objetos`)
for (const d of nuevas) {
  console.log(`  ${d.como}: ${fmt(d.clave)}`)
  if (d.como === 'difiere' && enClaro(d.clave)) {
    console.log(`      producción: ${prod.get(d.clave)}`)
    console.log(`      repo:       ${efimera.get(d.clave)}`)
  }
}
process.exit(1)
