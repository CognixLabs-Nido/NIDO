// La app móvil lleva su propio lint (la raíz ignora `apps/**`): las reglas de Expo para React Native.
const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', '.expo/*', 'ios/*', 'android/*'] },
])
