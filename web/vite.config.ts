import { resolve } from 'path'
import { readFileSync, writeFileSync } from 'fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const pkg = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf-8')) as { version: string }

/**
 * WSC-25: stamps dist/sw.js with a build id (version + build time), so the service worker's cache name changes on
 * every deployment and the old build's cached assets are dropped. public/sw.js keeps the placeholder.
 */
function swBuildId(): Plugin {
  const placeholder = '__ASCEND_BUILD_ID__'
  return {
    name: 'ascend-sw-build-id',
    apply: 'build',
    closeBundle() {
      const file = resolve(__dirname, 'dist/sw.js')
      const src = readFileSync(file, 'utf-8')
      if (!src.includes(placeholder)) throw new Error('sw.js: build id placeholder missing')
      writeFileSync(file, src.replace(placeholder, `${pkg.version}-${Date.now().toString(36)}`))
    },
  }
}

/**
 * Ascend web companion (W4): read your reviews, coach feedback and plan
 * scrims from any device. Reuses the desktop UI from `../src` — the desktop
 * `window.api` is replaced by a Supabase-backed adapter (src/api.ts).
 *
 * Only the PUBLIC Supabase URL + publishable key are exposed, read from the
 * root `.env` (MAIN_VITE_SUPABASE_*) or from WEB_SUPABASE_* in CI.
 */
export default defineConfig({
  root: __dirname,
  envDir: resolve(__dirname, '..'),
  envPrefix: ['WEB_', 'MAIN_VITE_SUPABASE_'],
  base: '/',
  plugins: [react(), swBuildId()],
  define: {
    // Shown in bug reports so issues can be tied to a web build.
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, '../src'),
      '@web': resolve(__dirname, 'src'),
    },
  },
  css: {
    postcss: resolve(__dirname),
  },
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
    // The shared logic (src/lib, ~0.6 MB, one chunk: split further, its modules import each other in a cycle across
    // chunks) is the biggest piece once the pages are lazy and the libraries and languages have their own chunks.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // 07/12 (audit v2): the libraries in chunks of their own, cached across deployments (the pages are lazy in main.tsx).
        manualChunks(id) {
          // The two UI languages (about 0.5 MB each, data only): one chunk each, out of the app's code.
          // Vite hands ids with forward slashes on every OS.
          const locale = /\/i18n\/locales\/(en|fr)\.json$/.exec(id)
          if (locale) return 'locale-' + locale[1]
          // The shared logic every page imports through web/src/api.ts: the review rules and constants, then the rest.
          if (/\/src\/lib\/(microReview|constants)\//.test(id)) return 'app-rules'
          if (/\/src\/lib\//.test(id)) return 'app-lib'
          if (!id.includes('/node_modules/')) return undefined
          if (/\/node_modules\/@supabase\//.test(id)) return 'vendor-supabase'
          if (/\/node_modules\/(recharts|d3-[^/]+|victory-vendor)\//.test(id)) return 'vendor-charts'
          if (/\/node_modules\/@radix-ui\//.test(id)) return 'vendor-radix'
          if (/\/node_modules\/(i18next|react-i18next)\//.test(id)) return 'vendor-i18n'
          return 'vendor'
        },
      },
    },
  },
  server: { port: 5180 },
})
