import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import { MatchupLiveWindow } from './pages/Matchups/MatchupLiveWindow'
import { CloudGate } from './components/Cloud/CloudGate'
import { installDiagnostics } from './lib/diagnostics'
import { applyTheme, getStoredTheme } from './lib/theme'
import { applyAppearance, getStoredAppearance, loadCustomBackground } from './lib/appearance'
import './i18n/config'
import './index.css'

// Keeps the last renderer errors in memory for bug reports (opt-in at send time).
installDiagnostics()

// Before the first paint, so there's no flash of the default theme.
applyTheme(getStoredTheme(), undefined, false)
applyAppearance(getStoredAppearance(), false)
// The user's own background lives in IndexedDB (async); shows once loaded.
void loadCustomBackground()

// Global crash diagnostics — without these, render exceptions that
// somehow escape every error boundary in the tree just produce a black
// screen with no console output. Routing them through console.error
// makes them visible in DevTools so the next bug report has actionable
// info instead of "écran noir".
window.addEventListener('error', (event) => {
  console.error('[window.error]', event.error ?? event.message, 'at', event.filename, event.lineno + ':' + event.colno)
})
window.addEventListener('unhandledrejection', (event) => {
  console.error('[unhandledrejection]', event.reason)
})

// 10/12/2026 « Fiches matchup »: the second-screen window loads this bundle at #/matchup-live with its own small bridge
// (electron/preload/matchupLive.ts): only its page, none of the app's shell, prompts or cloud gate.
const liveSheet = window.location.hash.startsWith('#/matchup-live')

ReactDOM.createRoot(document.getElementById('root')!).render(liveSheet ? (
  <React.StrictMode>
    <MatchupLiveWindow />
  </React.StrictMode>
) : 
  <React.StrictMode>
    <HashRouter>
      <CloudGate>
        <App />
      </CloudGate>
    </HashRouter>
  </React.StrictMode>
)
