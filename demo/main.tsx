/**
 * Site demo entry (docs/contracts/site-demo.md): src/main.tsx without the CloudGate (no account in the demo), on the
 * in-memory window.api. Import order matters: network lock, language, API, then the app.
 */
import './netLock'
import { DEMO_LANG } from './prelude'
import './demoApi'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from '@/App'
import { applyTheme, getStoredTheme } from '@/lib/theme'
import { applyAppearance, getStoredAppearance } from '@/lib/appearance'
import { useUserStore } from '@/store/useUserStore'
import { harnessUserDefaults } from '../.harness/mockPages'
import '@/i18n/config'
import '@/index.css'
import { DemoBar } from './DemoBar'
import { VideoNotice } from './VideoNotice'

applyTheme(getStoredTheme())
applyAppearance(getStoredAppearance(), false)

// The demo player (the harness's own user, with the demo's fictional identity).
useUserStore.setState({ user: {
  ...harnessUserDefaults(),
  id: 'u1', displayName: 'Sora', summonerName: 'Sora', puuid: 'demo', tagLine: 'DEMO', region: 'EUW1',
  assessmentFreqDays: 14, nextAssessmentAt: new Date(Date.now() + 3 * 86_400_000).toISOString(), xp: 1450, streakDays: 3, lastActiveDate: null,
  createdAt: new Date(Date.now() - 36 * 86_400_000).toISOString(), mainRole: 'JUNGLE', profileIconId: 0, isActive: true, autoRecord: true,
} as any })

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
    <DemoBar lang={DEMO_LANG} />
    <VideoNotice lang={DEMO_LANG} />
  </React.StrictMode>,
)
