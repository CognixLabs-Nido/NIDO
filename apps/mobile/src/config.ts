/**
 * Dónde está la web de NIDO, cuya API (`/api/app/v1`) usa la app (decisión del 2026-12-27). Se fija al construir
 * la app con `EXPO_PUBLIC_NIDO_URL`: el APK la toma de `build-apk.sh`, y el build de tiendas, del `env` de `eas.json`;
 * las dos apuntan a producción (decisiones del 2026-12-30). Sin ella la app no sabe adónde ir y lo dice en vez de adivinar.
 */
export function urlDeNido(): string | null {
  const url = process.env.EXPO_PUBLIC_NIDO_URL
  return url ? url.replace(/\/+$/, '') : null
}
