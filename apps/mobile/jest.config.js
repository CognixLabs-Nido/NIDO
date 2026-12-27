// Los tests de la app: solo los `*.test.ts(x)` de `src/`. Es el glob que `scripts/listo.py` espera para el check
// «App móvil» (GLOBS_APP); `src/test/guards/listo-recuento.test.ts` se pone rojo si se separan.
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'],
}
