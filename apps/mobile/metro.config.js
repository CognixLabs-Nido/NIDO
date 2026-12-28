// Metro, el empaquetador de la app: además de la app, mira `messages/` de la raíz del repo, de donde salen los textos
// de la app en los tres idiomas (los mismos que la web, regla 7). Nada más de fuera de `apps/mobile`.
const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)
config.watchFolders = [path.resolve(__dirname, '../../messages')]

module.exports = config
