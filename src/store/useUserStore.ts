import { create } from 'zustand'

interface User {
  id: string
  displayName: string
  summonerName: string
  puuid: string
  tagLine: string
  region: string
  assessmentFreqDays: number
  nextAssessmentAt: string
  xp: number
  streakDays: number
  lastActiveDate: string | null
  createdAt: string
  mainRole: string | null
  profileIconId: number
  isActive: boolean
  autoRecord: boolean
  recordingPath: string | null
  externalRecordingPath: string | null
  discordWebhookUrl: string | null
  recordQuality: string
  recordFps: number
  recordEncoder: string
  recordScope: string
  recordAllowCustom: boolean
  allowDesktopFallback: boolean
  /** 21/11: « Je fais mes reviews moi-même » (no micro-review). */
  selfReview?: boolean
  /** 21/11: « Je tague mes erreurs moi-même » (no auto-detected mistake). */
  selfTagMistakes?: boolean
  /** 21/11: the Review player's filters (src/lib/playerLayers.ts), the same on every device. */
  playerFilters?: unknown
  /** 21/11: the Review player's panel layout { hidden, side }, the same on every device. */
  reviewPanel?: unknown
  /** 21/11: « Upload YouTube automatique » { enabled, visibility } (src/lib/youtubeQueue.ts), synced. */
  autoYoutubeUpload?: unknown
  /** Lot 25: 'auto' | '24h' | '12h' (src/lib/clockFormatPref.ts), synced. Absent on the web (localStorage there). */
  clockFormat?: unknown
  /** 10/12: « Traitement du micro » { enabled, intensity } (src/lib/micProcessingPref.ts), synced. */
  micProcessing?: unknown
  recordAudioDesktop: boolean
  recordAudioDesktopDevice: string | null
  recordAudioMic: boolean
  recordAudioMicDevice: string | null
  recordInBackground: boolean
  reviewPopup: boolean
}

interface UserStore {
  user: User | null
  /** True until the first loadUser() settles (App waits for it before routing). */
  loading: boolean

  loadUser: () => Promise<void>
  /** Re-reads the user after the main process changed it (XP). A failed read keeps the current user. */
  refreshUser: () => Promise<void>
  setUser: (user: User) => void
  clearUser: () => void
  addXp: (amount: number) => void
}

export const useUserStore = create<UserStore>((set, get) => ({
  user: null,
  loading: true,

  loadUser: async () => {
    try {
      const user = await window.api.getUser()
      set({ user, loading: false })
    } catch {
      set({ user: null, loading: false })
    }
  },

  refreshUser: async () => {
    try {
      const user = await window.api.getUser()
      if (user) set({ user })
    } catch { /* keep the user shown */ }
  },

  setUser: (user) => set({ user }),

  clearUser: () => set({ user: null }),

  addXp: (amount) => {
    const user = get().user
    if (user) {
      set({ user: { ...user, xp: user.xp + amount } })
    }
  },
}))
