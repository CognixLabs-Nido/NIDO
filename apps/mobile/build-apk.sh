#!/usr/bin/env bash
# Compila en local el APK de NIDO que se instala en el móvil (decisión del 2026-12-30: como en VERTEX, sin EAS).
# Antes: `npx expo prebuild --platform android --clean`, que regenera `android/` desde `app.json` (no está en git).
#
# Variante release, no debug: en React Native 0.88 una variante debug no lleva el JavaScript dentro y la app lo
# buscaría en el ordenador (`debuggableVariants` del plugin de Gradle). La release lo lleva, y la plantilla de Expo
# la firma con la clave de debug, así que se instala sin más y cada APK nuevo se instala encima del anterior.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# La URL de NIDO va aquí y no en un `.env.local`: no es secreta y el APK siempre apunta a producción. La app no
# lleva ninguna clave: entra por la API de la web.
export EXPO_PUBLIC_NIDO_URL="https://app.nido03.es"

if [ ! -d "$SCRIPT_DIR/android" ]; then
  echo "ERROR: falta apps/mobile/android. Lanza antes: npx expo prebuild --platform android --clean"
  exit 1
fi

echo "Compilando el APK contra $EXPO_PUBLIC_NIDO_URL..."
cd "$SCRIPT_DIR/android"
./gradlew assembleRelease --max-workers 1

APK="$SCRIPT_DIR/android/app/build/outputs/apk/release/app-release.apk"
if [ -f "$APK" ]; then
  echo ""
  echo "APK generado: $APK"
else
  echo "ERROR: Gradle terminó pero no está el APK en $APK"
  exit 1
fi
