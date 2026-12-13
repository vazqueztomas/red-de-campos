// Vercel Function única de la API: todas las rutas llegan acá (rewrite en vercel.json).
// El bundle lo genera `pnpm vercel-build` (scripts/build-vercel.mjs) antes de que Vercel trace
// los archivos de la función.
export { default } from '../dist/vercel/index.mjs';
