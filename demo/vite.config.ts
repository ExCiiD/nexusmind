/**
 * Site demo build (docs/contracts/site-demo.md): the real renderer (src/App.tsx) for the browser, on an in-memory
 * window.api with fictional data, served at asc3nd.app/demo/. `npm run demo:build` writes site/public/demo/.
 * The desktop (electron.vite.config.ts) and web (web/vite.config.ts) builds do not read this file.
 */
import { resolve } from 'path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import twConfig from '../tailwind.config'
import pkg from '../package.json'
// @ts-expect-error plain ESM helper shared with check-bundle.mjs
import { rewriteNames } from './names.mjs'

const root = resolve(__dirname, '..')
const posix = (p: string) => p.split('\\').join('/')

/** Rewrites the real names of the harness samples (and of the demo's own data) before bundling. */
function fictionalNames(): Plugin {
  const dirs = [posix(resolve(root, '.harness')) + '/', posix(__dirname) + '/']
  return {
    name: 'ascend-demo-names',
    enforce: 'pre',
    transform(code, id) {
      const file = posix(id.split('?')[0])
      if (!dirs.some((d) => file.startsWith(d)) || !/\.(ts|tsx)$/.test(file)) return null
      return { code: rewriteNames(code), map: null }
    },
  }
}

export default defineConfig({
  root: __dirname,
  base: '/demo/',
  publicDir: resolve(__dirname, 'public'),
  // Cyber C4 (30/11): no .env value can reach the bundle. The env folder is demo/ (no .env there) and the prefix
  // matches no variable of the repo's .env; check-bundle.mjs also refuses any .env value or key-shaped string.
  envDir: __dirname,
  envPrefix: 'ASCEND_DEMO_PUBLIC_',
  plugins: [fictionalNames(), react()],
  // The real version: the sidebar prints « v<version> », the demo bar says it is a demo.
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __DEMO__: 'true' },
  esbuild: { keepNames: true },
  resolve: { alias: { '@': resolve(root, 'src') } },
  css: {
    postcss: {
      plugins: [tailwind({ ...twConfig, content: [posix(resolve(root, 'src/**/*.{ts,tsx}')), posix(resolve(__dirname, '*.tsx'))] } as any), autoprefixer()],
    },
  },
  build: {
    outDir: resolve(root, 'site/public/demo'),
    emptyOutDir: true,
    minify: 'esbuild',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  server: { port: 5205, strictPort: true, fs: { allow: [root] } },
})
