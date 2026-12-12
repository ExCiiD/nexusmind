import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { DraftLogInput, DraftLogPatch, OpponentDossierInput, TeamObjectivesFilters } from '../../src/lib/analyst'
import type { ProgressQuery } from '../../src/lib/playerProgressCore'
import type { StaffXpGained } from '../../src/lib/staffXpCore'
import type { StatsNightQuery } from '../../src/lib/statsNightCore'
import type { RosterRole } from '../../src/lib/trials'
import type { KeepRunning, ReplayKeepView } from '../../src/lib/replayKeep'
import { replayKeepOn, replayLaunchOn } from '../../src/lib/featureFlags'
import { isDevAdminDryRunMethod } from '../../src/lib/devadminCore'

const api = {
  connectRiot: (gameName: string, tagLine: string, region: string, displayName?: string) =>
    ipcRenderer.invoke('auth:connect-riot', gameName, tagLine, region, displayName),
  disconnectRiot: () =>
    ipcRenderer.invoke('auth:disconnect'),
  reactivateAccount: (userId: string) =>
    ipcRenderer.invoke('auth:reactivate', userId),
  listSavedAccounts: () =>
    ipcRenderer.invoke('auth:list-saved-accounts'),

  createSession: (data: { objectiveId: string; objectiveIds?: string[]; selectedKpiIds?: string[]; subObjective?: string; customNote?: string; date?: string; isRetroactive?: boolean }) =>
    ipcRenderer.invoke('session:create', data),
  getActiveSession: () => ipcRenderer.invoke('session:get-active'),
  /** The bubble "add an objective" was closed: not shown again for this session. */
  dismissObjectivePrompt: (id: string) => ipcRenderer.invoke('session:dismiss-objective-prompt', id),
  getLastSessionConfig: () => ipcRenderer.invoke('session:get-last-config'),
  getKpiHistory: () => ipcRenderer.invoke('session:get-kpi-history'),
  endSession: (id: string, manualSummary?: string, sessionConclusion?: string, opts?: { completedAssignmentIds?: string[] }) => ipcRenderer.invoke('session:end', id, manualSummary, sessionConclusion, opts),
  deleteSession: (id: string) => ipcRenderer.invoke('session:delete', id),
  bulkDeleteSessions: (ids: string[]) => ipcRenderer.invoke('session:bulk-delete', ids),
  cancelSession: (id: string) => ipcRenderer.invoke('session:cancel', id),
  updateSession: (id: string, data: { objectiveIds?: string[]; selectedKpiIds?: string[]; customNote?: string }) =>
    ipcRenderer.invoke('session:update', id, data),
  deleteGame: (gameId: string) => ipcRenderer.invoke('game:delete', gameId),
  setGameReviewStatus: (gameId: string, reviewStatus: 'pending' | 'to_be_reviewed') =>
    ipcRenderer.invoke('session:set-review-status', gameId, reviewStatus),
  gameMarkShortReview: (gameId: string, source: 'player' | 'microReview') => ipcRenderer.invoke('game:mark-short-review', gameId, source),
  // 29/11/2026 « Review partielle / complète » (docs/contracts/review-progress.md)
  reviewAddWatchTime: (gameId: string, seconds: number) => ipcRenderer.invoke('review-progress:add-watch', gameId, seconds),
  reviewProgress: (gameIds: string[]) => ipcRenderer.invoke('review-progress:get', gameIds),
  reviewRate: (scope?: { gameIds?: string[]; sessionId?: string; last?: number }) => ipcRenderer.invoke('review-progress:rate', scope),

  saveReview: (data: {
    gameId: string
    timelineNotes: Array<{ time: string; note: string }>
    kpiScores: Record<string, number>
    kpiNotes?: Record<string, string>
    freeText?: string
    /** Null when the session has no fundamental (20/11). */
    objectiveRespected: boolean | null
    /** 20/11: one result per written objective. */
    customObjectiveResults?: Array<{ objectiveId: string; result: 'yes' | 'no' | 'partial'; note?: string | null }>
  }) => ipcRenderer.invoke('review:save', data),
  getGameContext: (gameId: string) => ipcRenderer.invoke('review:get-game-context', gameId),
  analyzeReviewBias: (gameId: string, objectiveIds: string[]) =>
    ipcRenderer.invoke('review:analyze-bias', { gameId, objectiveIds }),

  saveAssessment: (scores: Array<{ fundamentalId: string; subcategoryId?: string; score: number }>) =>
    ipcRenderer.invoke('assessment:save', scores),
  getLatestAssessment: () => ipcRenderer.invoke('assessment:get-latest'),

  listSessions: () => ipcRenderer.invoke('sessions:list'),

  getProgressData: () => ipcRenderer.invoke('analytics:get-progress'),
  getSessionStats: () => ipcRenderer.invoke('analytics:get-session-stats'),
  getGameHistory: (limit?: number) => ipcRenderer.invoke('analytics:get-game-history', limit),
  getNavBadges: () => ipcRenderer.invoke('nav:badges'),
  getKpiTimeline: () => ipcRenderer.invoke('analytics:get-kpi-timeline'),

  onGameEnd: (callback: (data: any) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data)
    ipcRenderer.on('game:ended', handler)
    return () => {
      ipcRenderer.removeListener('game:ended', handler)
    }
  },

  // Fired after the background Match-V5 enrich finishes correcting the
  // provisional Game row (real win/loss, matchId, queueType…). The
  // renderer uses this to invalidate cached session/dashboard views so
  // the placeholder `win: false` doesn't linger on a victory.
  // 29/11/2026: the post-game analysis reached a stage (markers and mistakes, then the micro-review cards): the open
  // review page reloads what it shows, instead of waiting for the data before the video.
  onGameAnalysisReady: (callback: (info: { gameId: string; stage: 'mistakes' | 'micro-review' }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, info: any) => callback(info)
    ipcRenderer.on('game:analysis-ready', handler)
    return () => {
      ipcRenderer.removeListener('game:analysis-ready', handler)
    }
  },

  onGameUpdated: (callback: (info: { gameId: string; matchId: string; win: boolean; queueType: string }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, info: any) => callback(info)
    ipcRenderer.on('game:updated', handler)
    return () => {
      ipcRenderer.removeListener('game:updated', handler)
    }
  },


  fetchMatchHistory: (count?: number) => ipcRenderer.invoke('riot:fetch-match-history', count),
  importGamesToSession: (matchIds: string[]) => ipcRenderer.invoke('session:import-games', matchIds),

  getMatchHistoryWithStatus: (count?: number) => ipcRenderer.invoke('stats:match-history', count),
  getDetailedStats: (matchId: string) => ipcRenderer.invoke('stats:get-detailed', matchId),
  getStatsSnapshots: () => ipcRenderer.invoke('stats:get-snapshots'),
  autoSnapshot: () => ipcRenderer.invoke('stats:auto-snapshot'),
  getAccountAverages: (puuid: string | null) => ipcRenderer.invoke('stats:get-account-averages', puuid),
  getFundamentalsRadar: () => ipcRenderer.invoke('stats:get-fundamentals-radar'),
  getFundamentalsProgress: () => ipcRenderer.invoke('stats:get-fundamentals-progress'),
  clearStatsSnapshots: () => ipcRenderer.invoke('stats:clear-snapshots'),

  // Destructive data maintenance (Settings → Danger Zone)
  clearStatsMistakes: () => ipcRenderer.invoke('data:clear-stats-mistakes'),
  clearRecentData: (days: number) => ipcRenderer.invoke('data:clear-recent', days),
  resetAllData: () => ipcRenderer.invoke('data:reset-all'),

  getBadges: () => ipcRenderer.invoke('badges:get'),
  getProfileStats: () => ipcRenderer.invoke('profile:get-stats'),

  listAccounts: () => ipcRenderer.invoke('account:list'),
  addAccount: (gameName: string, tagLine: string, region: string) =>
    ipcRenderer.invoke('account:add', gameName, tagLine, region),
  removeAccount: (accountId: string) => ipcRenderer.invoke('account:remove', accountId),
  listAccountRegions: (opts?: { force?: boolean }) => ipcRenderer.invoke('account:regions', opts),
  setAccountRegionMode: (accountId: string, mode: string) => ipcRenderer.invoke('account:set-region-mode', accountId, mode),

  simulateGame: () => ipcRenderer.invoke('dev:simulate-game'),
  isDev: () => ipcRenderer.invoke('dev:is-dev'),

  getAppVersion: () => ipcRenderer.invoke('app:get-version') as Promise<string>,
  getLaunchAtLogin: () => ipcRenderer.invoke('app:get-launch-at-login'),
  setLaunchAtLogin: (enabled: boolean) => ipcRenderer.invoke('app:set-launch-at-login', enabled),
  getUser: () => ipcRenderer.invoke('user:get'),
  updateUser: (data: any) => ipcRenderer.invoke('user:update', data),

  // Bug reports & feature requests
  feedbackSend: (report: unknown) => ipcRenderer.invoke('feedback:send', report),
  feedbackList: () => ipcRenderer.invoke('feedback:list'),

  // Collaboration (groups, coach comments, assigned objectives)
  collabListGroups: () => ipcRenderer.invoke('collab:list-groups'),
  collabBootstrap: () => ipcRenderer.invoke('collab:bootstrap'),
  collabCreateGroup: (name: string, kind: 'team' | 'coaching') => ipcRenderer.invoke('collab:create-group', name, kind),
  collabCreateInvite: (groupId: string, role: 'coach' | 'manager' | 'analyst' | 'player', days: number) =>
    ipcRenderer.invoke('collab:create-invite', groupId, role, days),
  collabJoin: (code: string, riotId?: string | null) => ipcRenderer.invoke('collab:join', code, riotId ?? null),
  collabLeave: (groupId: string) => ipcRenderer.invoke('collab:leave', groupId),
  collabDeleteGroup: (groupId: string, confirm: 'DELETE') => ipcRenderer.invoke('collab:delete-group', groupId, confirm),
  collabRemoveMember: (groupId: string, userId: string) => ipcRenderer.invoke('collab:remove-member', groupId, userId),
  collabSetCaptain: (groupId: string, userId: string, isCaptain: boolean) => ipcRenderer.invoke('collab:set-captain', groupId, userId, isCaptain),
  collabSetMemberRole: (groupId: string, userId: string, role: 'coach' | 'manager' | 'analyst' | 'player') => ipcRenderer.invoke('collab:set-member-role', groupId, userId, role),
  collabTransferOwnership: (groupId: string, userId: string, myNewRole: 'coach' | 'manager' | 'analyst' | 'player' | 'none') => ipcRenderer.invoke('collab:transfer-ownership', groupId, userId, myNewRole),
  collabSetMemberStaffRoles: (groupId: string, userId: string, roles: Array<'coach' | 'manager' | 'analyst'>) => ipcRenderer.invoke('collab:set-member-staff-roles', groupId, userId, roles),
  collabSetMyAlsoPlays: (groupId: string, plays: boolean) => ipcRenderer.invoke('collab:set-my-also-plays', groupId, plays),
  collabSetMemberCoachLevel: (groupId: string, userId: string, level: 'head' | 'assistant') => ipcRenderer.invoke('collab:set-member-coach-level', groupId, userId, level),
  collabSetReferentManager: (groupId: string, userId: string | null) => ipcRenderer.invoke('collab:set-referent-manager', groupId, userId),
  teamSessionGetByEvent: (calendarEventId: string) => ipcRenderer.invoke('team-session:get-by-event', calendarEventId),
  teamSessionStart: (id: string, responsibleUserIds: string[], queueFilter: string | null) => ipcRenderer.invoke('team-session:start', id, responsibleUserIds, queueFilter),
  teamSessionEnd: (id: string) => ipcRenderer.invoke('team-session:end', id),
  teamSessionGetObjectives: (sessionId: string) => ipcRenderer.invoke('team-session:get-objectives', sessionId),
  teamSessionSetObjectives: (sessionId: string, objectiveIds: string[], kpiIds: string[]) => ipcRenderer.invoke('team-session:set-objectives', sessionId, objectiveIds, kpiIds),
  teamSessionGetAttendance: (sessionId: string) => ipcRenderer.invoke('team-session:get-attendance', sessionId),
  teamSessionSetAttendance: (sessionId: string, userId: string, present: boolean | null) => ipcRenderer.invoke('team-session:set-attendance', sessionId, userId, present),
  teamSessionListMyLive: () => ipcRenderer.invoke('team-session:list-my-live'),
  teamSessionLiveCached: () => ipcRenderer.invoke('team-session:live-cached'),
  onTeamSessionLive: (cb: (sessions: any) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, sessions: unknown) => cb(sessions)
    ipcRenderer.on('team-session:live', handler)
    return () => { ipcRenderer.removeListener('team-session:live', handler) }
  },
  teamSessionListGames: (sessionId: string) => ipcRenderer.invoke('team-session:list-games', sessionId),
  // 10/12 sessions d'équipe non planifiées (electron/main/unplannedTeamSession.ts).
  unplannedAvailable: () => ipcRenderer.invoke('unplanned:available'),
  unplannedGroupChoices: (localSessionId: string) => ipcRenderer.invoke('unplanned:group-choices', localSessionId),
  unplannedToTeam: (localSessionId: string, groupId: string) => ipcRenderer.invoke('unplanned:to-team', localSessionId, groupId),
  unplannedToSolo: (ref: { localSessionId?: string; teamSessionId?: string }) => ipcRenderer.invoke('unplanned:to-solo', ref),
  unplannedAnswer: (localSessionId: string, yes: boolean, groupId: string | null) => ipcRenderer.invoke('unplanned:answer', localSessionId, yes, groupId),
  onTeamPrompt: (cb: (ask: any) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, ask: unknown) => cb(ask)
    ipcRenderer.on('team-prompt:ask', handler)
    return () => { ipcRenderer.removeListener('team-prompt:ask', handler) }
  },
  teamSessionFetchMatch: (gameId: string) => ipcRenderer.invoke('team-session:fetch-match', gameId),

  // #40 analyst features (src/lib/analyst.ts AnalystApi): Objectives, draft log, opponent dossier.
  teamObjectivesGames: (groupId: string, filters: TeamObjectivesFilters) => ipcRenderer.invoke('analyst:objectives-games', groupId, filters),
  teamObjectivesGameTimeline: (gameId: string) => ipcRenderer.invoke('analyst:objectives-game-timeline', gameId),
  teamSummaryAuthors: (sessionId: string) => ipcRenderer.invoke('analyst:summary-authors', sessionId),
  teamSummaryReread: (gameId: string) => ipcRenderer.invoke('analyst:summary-reread', gameId),
  draftLogList: (groupId: string) => ipcRenderer.invoke('analyst:draft-log-list', groupId),
  draftLogSyncFromGames: (groupId: string) => ipcRenderer.invoke('analyst:draft-log-sync', groupId),
  draftFileOpen: () => ipcRenderer.invoke('draftfile:open'),
  draftFileSave: (ext: 'csv' | 'ascdraft', base: string, content: string) => ipcRenderer.invoke('draftfile:save', ext, base, content),
  draftFileSavePdf: (base: string, html: string, lang: 'fr' | 'en') => ipcRenderer.invoke('draftfile:save-pdf', base, html, lang),
  // Export des stats (12/12): save dialogs only, the main process picks nothing but what the dialog returns.
  statsExportSave: (ext: 'csv' | 'json' | 'svg' | 'png', base: string, content: string) => ipcRenderer.invoke('statsexport:save', ext, base, content),
  statsExportSavePdf: (base: string, html: string, lang: 'fr' | 'en') => ipcRenderer.invoke('statsexport:save-pdf', base, html, lang),
  draftLogImport: (groupId: string, rows: unknown) => ipcRenderer.invoke('analyst:draft-log-import', groupId, rows),
  draftLogCreate: (groupId: string, input: DraftLogInput) => ipcRenderer.invoke('analyst:draft-log-create', groupId, input),
  draftLogUpdate: (id: string, patch: DraftLogPatch) => ipcRenderer.invoke('analyst:draft-log-update', id, patch),
  draftLogDelete: (id: string) => ipcRenderer.invoke('analyst:draft-log-delete', id),
  opponentDossierGet: (groupId: string, opponentKey: string) => ipcRenderer.invoke('analyst:dossier-get', groupId, opponentKey),
  opponentDossierSave: (groupId: string, opponentKey: string, input: OpponentDossierInput) => ipcRenderer.invoke('analyst:dossier-save', groupId, opponentKey, input),
  opponentDossierPublish: (groupId: string, opponentKey: string) => ipcRenderer.invoke('analyst:dossier-publish', groupId, opponentKey),
  opponentDossierUnpublish: (groupId: string, opponentKey: string) => ipcRenderer.invoke('analyst:dossier-unpublish', groupId, opponentKey),
  opponentDossierRefresh: (groupId: string, opponentKey: string) => ipcRenderer.invoke('analyst:dossier-refresh', groupId, opponentKey),
  // Drafter lot 7 (src/lib/draftLibraryCore.ts DraftLibraryApi): the answer library and the compositions of Draft Sim.
  draftLibraryLoad: (groupId: string) => ipcRenderer.invoke('draft-library:load', groupId),
  // Drafter lot 11 (src/lib/draftPrep.ts DraftPrepApi): the preparations of Draft Sim.
  draftPrepList: (groupId: string) => ipcRenderer.invoke('draft-prep:list', groupId),
  draftPrepCreate: (groupId: string, input: unknown) => ipcRenderer.invoke('draft-prep:create', groupId, input),
  draftPrepUpdate: (id: string, input: unknown, since: string) => ipcRenderer.invoke('draft-prep:update', id, input, since),
  draftPrepSetActive: (id: string, active: boolean) => ipcRenderer.invoke('draft-prep:set-active', id, active),
  draftPrepDelete: (id: string) => ipcRenderer.invoke('draft-prep:delete', id),
  draftPrepSuggestions: (groupId: string) => ipcRenderer.invoke('draft-prep:suggestions', groupId),
  draftPrepSuggest: (groupId: string, prepId: string, input: unknown) => ipcRenderer.invoke('draft-prep:suggest', groupId, prepId, input),
  draftPrepKeepSuggestion: (id: string) => ipcRenderer.invoke('draft-prep:keep', id),
  draftPrepDropSuggestion: (id: string) => ipcRenderer.invoke('draft-prep:drop', id),
  draftPrepEvents: (groupId: string) => ipcRenderer.invoke('draft-prep:events', groupId),
  draftThreatCreate: (groupId: string, champion: string) => ipcRenderer.invoke('draft-library:threat-create', groupId, champion),
  draftThreatSave: (id: string, patch: unknown, since: string) => ipcRenderer.invoke('draft-library:threat-save', id, patch, since),
  draftThreatDelete: (id: string) => ipcRenderer.invoke('draft-library:threat-delete', id),
  draftCompositionCreate: (groupId: string, input: unknown) => ipcRenderer.invoke('draft-library:comp-create', groupId, input),
  draftCompositionSave: (id: string, input: unknown, since: string) => ipcRenderer.invoke('draft-library:comp-save', id, input, since),
  draftCompositionDelete: (id: string) => ipcRenderer.invoke('draft-library:comp-delete', id),
  teamSessionSetOurTeamId: (gameId: string, ourTeamId: 100 | 200) => ipcRenderer.invoke('team-session:set-our-team-id', gameId, ourTeamId),
  teamSessionSetEnemyTeamName: (gameId: string, name: string | null) => ipcRenderer.invoke('team-session:set-enemy-team-name', gameId, name),
  teamSessionHistoryList: (groupId: string, filters: unknown) => ipcRenderer.invoke('team-session-history:list', groupId, filters),
  teamSessionHistoryDetail: (sessionId: string) => ipcRenderer.invoke('team-session-history:detail', sessionId),
  teamSessionPlayerStats: (sessionId: string, opts?: { enrich?: boolean }) => ipcRenderer.invoke('team-session-history:player-stats', sessionId, opts),
  teamSessionCollectiveStats: (sessionId: string, opts?: { enrich?: boolean }) => ipcRenderer.invoke('team-session-history:collective-stats', sessionId, opts),
  soloSessionPlayerStats: (sessionId?: string | null) => ipcRenderer.invoke('solo-session:player-stats', sessionId ?? null),
  teamSessionSetObjectiveResult: (sessionId: string, objectiveId: string, gameId: string | null, met: boolean | null) =>
    ipcRenderer.invoke('team-session-history:set-objective-result', sessionId, objectiveId, gameId, met),
  teamSessionHistoryDelete: (sessionIds: string[]) => ipcRenderer.invoke('team-session-history:delete', sessionIds),
  sessionPrepGet: (sessionId: string) => ipcRenderer.invoke('session-prep:get', sessionId),
  myNextEvent: () => ipcRenderer.invoke('my-team:next-event'),
  calendarRemindResponses: (eventId: string, userIds?: string[]) => ipcRenderer.invoke('organisation:remind', eventId, userIds),
  calendarListReminders: (eventIds: string[]) => ipcRenderer.invoke('organisation:reminders', eventIds),
  opponentDossierListPublished: (groupId: string) => ipcRenderer.invoke('organisation:published-dossiers', groupId),
  lftMySolo: (opts?: { force?: boolean }) => ipcRenderer.invoke('lft:my-solo', opts),
  lftPeakRanks: (puuids: string[]) => ipcRenderer.invoke('lft:peak-ranks', puuids),
  myRank: (opts?: { force?: boolean }) => ipcRenderer.invoke('rank:mine', opts),
  // 10/12/2026 · « Faire mon propre bilan » (Mon plan).
  personalReviewList: () => ipcRenderer.invoke('personal-review:list'),
  personalReviewContext: (reviewId?: string | null) => ipcRenderer.invoke('personal-review:context', reviewId ?? null),
  personalReviewSave: (input: { id?: string | null; content: unknown; finish?: boolean }) => ipcRenderer.invoke('personal-review:save', input),
  personalReviewDelete: (reviewId: string) => ipcRenderer.invoke('personal-review:delete', reviewId),
  // 10/12/2026 · « Fiches matchup » (electron/main/ipc/matchups.ipc.ts).
  matchupsList: () => ipcRenderer.invoke('matchups:list'),
  matchupsSave: (input: unknown) => ipcRenderer.invoke('matchups:save', input),
  matchupsDelete: (id: string) => ipcRenderer.invoke('matchups:delete', id),
  runePagesSave: (input: unknown) => ipcRenderer.invoke('rune-pages:save', input),
  runePagesDelete: (id: string) => ipcRenderer.invoke('rune-pages:delete', id),
  runePagesImport: (id: string) => ipcRenderer.invoke('rune-pages:import', id),
  runePagesApplyVariant: (variantId: string) => ipcRenderer.invoke('rune-pages:apply-variant', variantId),
  matchupsExport: (champion: string, lane: string, format: 'csv' | 'pdf', lang: 'fr' | 'en', names: Record<string, string>) => ipcRenderer.invoke('matchups:export', champion, lane, format, lang, names),
  matchupsSettings: () => ipcRenderer.invoke('matchups:settings'),
  matchupsSetSettings: (s: { autoRunes?: boolean; liveWindow?: 'ask' | 'on' | 'off' }) => ipcRenderer.invoke('matchups:set-settings', s),
  matchupsLiveOpen: () => ipcRenderer.invoke('matchups:live-open'),
  onMatchupLiveAsk: (cb: (e: any) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: unknown) => cb(payload)
    ipcRenderer.on('matchups:live-ask', handler)
    return () => { ipcRenderer.removeListener('matchups:live-ask', handler) }
  },
  matchupsShare: (groupId: string, champion: string, lane: string) => ipcRenderer.invoke('matchups:share', groupId, champion, lane),
  matchupsUnshare: (groupId: string, champion: string, lane: string) => ipcRenderer.invoke('matchups:unshare', groupId, champion, lane),
  matchupsShared: (groupId: string) => ipcRenderer.invoke('matchups:shared', groupId),
  matchupsCodeCreate: (champion: string, lane: string) => ipcRenderer.invoke('matchups:code-create', champion, lane),
  matchupsCodeRead: (code: string) => ipcRenderer.invoke('matchups:code-read', code),
  matchupsCodes: () => ipcRenderer.invoke('matchups:codes'),
  matchupsCodeRevoke: (code: string) => ipcRenderer.invoke('matchups:code-revoke', code),
  matchupsFetchSheet: (url: string) => ipcRenderer.invoke('matchups:fetch-sheet', url),
  matchupsReviewContext: (gameId: string) => ipcRenderer.invoke('matchups:review-context', gameId),
  onMatchupAutoImported: (cb: (e: any) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: unknown) => cb(payload)
    ipcRenderer.on('matchups:auto-imported', handler)
    return () => { ipcRenderer.removeListener('matchups:auto-imported', handler) }
  },
  // DECISIONS 10/12 « Affichage des inputs clavier/souris » (electron/main/ipc/inputDisplay.ipc.ts).
  inputCaptureGet: () => ipcRenderer.invoke('input-capture:get'),
  inputCaptureSet: (on: boolean) => ipcRenderer.invoke('input-capture:set', on),
  inputTrackGet: (recordingId: string) => ipcRenderer.invoke('input-track:get', recordingId),
  inputOverlayGet: () => ipcRenderer.invoke('input-overlay:get'),
  inputOverlaySet: (prefs: unknown) => ipcRenderer.invoke('input-overlay:set', prefs),
  // DECISIONS 10/12 « Réévaluation des fondamentaux ».
  reassessmentStatus: () => ipcRenderer.invoke('reassessment:status'),
  reassessmentSnooze: () => ipcRenderer.invoke('reassessment:snooze'),
  reassessmentRequest: (groupId: string, playerId: string, lang: string) => ipcRenderer.invoke('reassessment:request', groupId, playerId, lang),
  myOpenTasks: () => ipcRenderer.invoke('my-team:open-tasks'),
  mySessionObjectives: () => ipcRenderer.invoke('my-team:session-objectives'),
  myVodActionItems: (all?: boolean) => ipcRenderer.invoke('my-team:vod-action-items', all),
  sessionPrepReadyForEvents: (calendarEventIds: string[]) => ipcRenderer.invoke('session-prep:ready-for-events', calendarEventIds),
  sessionPrepSetMessage: (sessionId: string, text: string | null) => ipcRenderer.invoke('session-prep:set-message', sessionId, text),
  sessionPrepSetPlayerObjectives: (sessionId: string, playerId: string, value: unknown) => ipcRenderer.invoke('session-prep:set-player-objectives', sessionId, playerId, value),
  sessionPrepAttachDraft: (sessionId: string, draft: unknown) => ipcRenderer.invoke('session-prep:attach-draft', sessionId, draft),
  sessionPrepAttachLocalDraft: (sessionId: string, draftPrepId: string) => ipcRenderer.invoke('session-prep:attach-local-draft', sessionId, draftPrepId),
  sessionPrepAttachSharedDraft: (sessionId: string, teamDraftId: string) => ipcRenderer.invoke('session-prep:attach-shared-draft', sessionId, teamDraftId),
  sessionPrepRemoveDraft: (draftId: string) => ipcRenderer.invoke('session-prep:remove-draft', draftId),
  sessionPrepReorderDrafts: (sessionId: string, draftIds: string[]) => ipcRenderer.invoke('session-prep:reorder-drafts', sessionId, draftIds),
  groupFundamentalsList: (groupId: string) => ipcRenderer.invoke('group-fundamentals:list', groupId),
  groupFundamentalsAdd: (groupId: string, input: unknown) => ipcRenderer.invoke('group-fundamentals:add', groupId, input),
  collabSetSharing: (groupId: string, s: { shareReviews: boolean; shareStats: boolean; shareTeam: boolean; shareWellbeing: boolean }) =>
    ipcRenderer.invoke('collab:set-sharing', groupId, s),
  collabPlayerSessions: (playerId: string) => ipcRenderer.invoke('collab:player-sessions', playerId),
  collabSetMyLook: (look: { iconId: string; bannerId: string }) => ipcRenderer.invoke('collab:set-my-look', look),
  collabListMemberLooks: () => ipcRenderer.invoke('collab:list-member-looks'),
  collabVerifyMyPuuid: () => ipcRenderer.invoke('collab:verify-my-puuid'),
  collabSetMyCardChampion: (choice: { championId: string; skinNum: number } | null) => ipcRenderer.invoke('collab:set-my-card-champion', choice),
  collabSetMyCardLook: (look: object) => ipcRenderer.invoke('collab:set-my-card-look', look),
  collabListCardSkins: (championId: string, locale?: 'fr_FR' | 'en_US') => ipcRenderer.invoke('collab:list-card-skins', championId, locale),
  collabSetGroupLogo: (groupId: string, image: { bytes: Uint8Array; contentType: 'image/webp' | 'image/png' | 'image/jpeg' } | null) =>
    ipcRenderer.invoke('collab:set-group-logo', groupId, image),
  discordUnlinkGuild: (groupId: string) => ipcRenderer.invoke('discord:unlink-guild', groupId),
  collabListComments: (reviewId: string, playerId?: string) => ipcRenderer.invoke('collab:list-comments', reviewId, playerId),
  collabMyOpenComments: () => ipcRenderer.invoke('collab:my-open-comments'),
  collabAddComment: (c: unknown) => ipcRenderer.invoke('collab:add-comment', c),
  collabResolveComment: (id: string, resolved: boolean) => ipcRenderer.invoke('collab:resolve-comment', id, resolved),
  collabDeleteComment: (id: string) => ipcRenderer.invoke('collab:delete-comment', id),
  collabListAssignments: (playerId?: string, onlyOpen?: boolean) => ipcRenderer.invoke('collab:list-assignments', playerId, onlyOpen),
  collabAssignObjective: (a: unknown) => ipcRenderer.invoke('collab:assign-objective', a),
  collabSetAssignmentStatus: (id: string, status: 'open' | 'done' | 'dismissed') =>
    ipcRenderer.invoke('collab:set-assignment-status', id, status),
  collabStaffDashboard: (groupId: string) => ipcRenderer.invoke('collab:staff-dashboard', groupId),

  // W5: notifications
  notificationsList: (onlyUnread?: boolean) => ipcRenderer.invoke('notifications:list', onlyUnread),
  notificationsUnreadCount: () => ipcRenderer.invoke('notifications:unread-count'),
  notificationsMarkRead: (id: string) => ipcRenderer.invoke('notifications:mark-read', id),
  notificationsMarkAllRead: () => ipcRenderer.invoke('notifications:mark-all-read'),
  notificationPrefsGet: () => ipcRenderer.invoke('notifications:prefs-get'),
  notificationPrefsSet: (prefs: unknown) => ipcRenderer.invoke('notifications:prefs-set', prefs),

  // E1: shared team workspace
  teamPublishToGroup: (groupId: string, teamId: string) => ipcRenderer.invoke('team:publish-to-group', groupId, teamId),
  teamGetShared: (groupId: string) => ipcRenderer.invoke('team:get-shared', groupId),
  teamLinkRosterMember: (rosterId: string, userId: string | null) => ipcRenderer.invoke('team:link-roster-member', rosterId, userId),

  // E3: individual development plans
  devPlanGetMine: (groupId: string) => ipcRenderer.invoke('devplan:get-mine', groupId),
  devPlanGetForPlayer: (groupId: string, playerId: string) => ipcRenderer.invoke('devplan:get-for-player', groupId, playerId),
  devPlanCreate: (groupId: string, playerId: string, title: string, axes: unknown, period?: unknown) =>
    ipcRenderer.invoke('devplan:create', groupId, playerId, title, axes, period),
  devPlanSetAxisStatus: (axisId: string, status: 'active' | 'done' | 'dropped') =>
    ipcRenderer.invoke('devplan:set-axis-status', axisId, status),
  devPlanAddAxis: (planId: string, axis: unknown) => ipcRenderer.invoke('devplan:add-axis', planId, axis),
  devPlanDeleteAxis: (axisId: string) => ipcRenderer.invoke('devplan:delete-axis', axisId),
  devPlanAddCheckin: (planId: string, note: string) => ipcRenderer.invoke('devplan:add-checkin', planId, note),
  devPlanSetProgress: (axisId: string, input: { playerMarkedDone?: boolean; playerNote?: string | null }) =>
    ipcRenderer.invoke('devplan:set-progress', axisId, input),

  // E4: planning & presence
  calendarListEvents: (groupId: string, fromISO: string, toISO: string) => ipcRenderer.invoke('calendar:list-events', groupId, fromISO, toISO),
  calendarGetEvent: (id: string) => ipcRenderer.invoke('calendar:get-event', id),
  calendarCreateEvent: (groupId: string, input: unknown) => ipcRenderer.invoke('calendar:create-event', groupId, input),
  calendarUpdateEvent: (id: string, input: unknown) => ipcRenderer.invoke('calendar:update-event', id, input),
  calendarDeleteEvent: (id: string) => ipcRenderer.invoke('calendar:delete-event', id),
  calendarRespond: (eventId: string, status: 'confirmed' | 'declined', note?: string | null) => ipcRenderer.invoke('calendar:respond', eventId, status, note ?? null),
  // #49: matches planned from the Planning (src/lib/matchEvent.ts, docs/CONTRAT_SCRIMS_PLANNING.md).
  calendarSaveMatchEvent: (groupId: string, event: unknown, match: unknown) => ipcRenderer.invoke('calendar:save-match-event', groupId, event, match),
  calendarGetMatchEvent: (calendarEventId: string) => ipcRenderer.invoke('calendar:get-match-event', calendarEventId),
  calendarUpdateMatchDetail: (scrimId: string, patch: unknown) => ipcRenderer.invoke('calendar:update-match-detail', scrimId, patch),
  draftLaunch: (input: unknown) => ipcRenderer.invoke('draft:launch', input),
  draftEventLink: (calendarEventId: string) => ipcRenderer.invoke('draft:event-link', calendarEventId),
  draftEnsureEventLink: (calendarEventId: string) => ipcRenderer.invoke('draft:ensure-event-link', calendarEventId),
  calendarListKnownOpponents: (groupId: string) => ipcRenderer.invoke('calendar:list-known-opponents', groupId),
  riotAccountExists: (riotId: string, region: string) => ipcRenderer.invoke('riot:account-exists', riotId, region),
  availabilityListRules: (groupId: string) => ipcRenderer.invoke('availability:list-rules', groupId),
  availabilitySetRule: (groupId: string, input: unknown) => ipcRenderer.invoke('availability:set-rule', groupId, input),
  availabilityDeleteRule: (id: string) => ipcRenderer.invoke('availability:delete-rule', id),
  availabilityListExceptions: (groupId: string, fromDate: string, toDate: string) => ipcRenderer.invoke('availability:list-exceptions', groupId, fromDate, toDate),
  availabilitySetException: (groupId: string, input: unknown) => ipcRenderer.invoke('availability:set-exception', groupId, input),
  availabilityDeleteException: (id: string) => ipcRenderer.invoke('availability:delete-exception', id),
  calendarGetSubscription: (groupId: string) => ipcRenderer.invoke('calendar:get-subscription', groupId),
  calendarCreateSubscription: (groupId: string) => ipcRenderer.invoke('calendar:create-subscription', groupId),
  calendarRevokeSubscription: (id: string) => ipcRenderer.invoke('calendar:revoke-subscription', id),
  calendarCreateRequest: (groupId: string, input: unknown) => ipcRenderer.invoke('calendar:create-request', groupId, input),
  calendarListRequests: (groupId: string) => ipcRenderer.invoke('calendar:list-requests', groupId),
  calendarSetRequestStatus: (id: string, status: string) => ipcRenderer.invoke('calendar:set-request-status', id, status),
  calendarDeleteRequest: (id: string) => ipcRenderer.invoke('calendar:delete-request', id),
  calendarScheduleRequest: (id: string, event: unknown) => ipcRenderer.invoke('calendar:schedule-request', id, event),
  calendarDeclineRequest: (id: string, reason?: string | null) => ipcRenderer.invoke('calendar:decline-request', id, reason ?? null),
  calendarCancelRequest: (id: string) => ipcRenderer.invoke('calendar:cancel-request', id),
  discussionList: (subjectType: string, subjectId: string) => ipcRenderer.invoke('discussion:list', subjectType, subjectId),
  discussionAdd: (groupId: string, subjectType: string, subjectId: string, body: string) => ipcRenderer.invoke('discussion:add', groupId, subjectType, subjectId, body),
  discussionDelete: (id: string) => ipcRenderer.invoke('discussion:delete', id),

  // E5: collaborative VOD review
  vodReviewListSessions: (groupId: string) => ipcRenderer.invoke('vodreview:list-sessions', groupId),
  vodReviewCreateSession: (groupId: string, input: unknown) => ipcRenderer.invoke('vodreview:create-session', groupId, input),
  vodReviewDeleteSession: (id: string) => ipcRenderer.invoke('vodreview:delete-session', id),
  vodReviewAddComment: (sessionId: string, input: unknown) => ipcRenderer.invoke('vodreview:add-comment', sessionId, input),
  vodReviewDeleteComment: (id: string) => ipcRenderer.invoke('vodreview:delete-comment', id),
  vodReviewAddActionItem: (sessionId: string, text: string) => ipcRenderer.invoke('vodreview:add-action-item', sessionId, text),
  vodReviewSetActionItemDone: (id: string, done: boolean) => ipcRenderer.invoke('vodreview:set-action-item-done', id, done),
  vodReviewDeleteActionItem: (id: string) => ipcRenderer.invoke('vodreview:delete-action-item', id),
  vodReviewSetAssignment: (sessionId: string, input: unknown) => ipcRenderer.invoke('vodreview:set-assignment', sessionId, input),
  vodReviewSetAssignmentStatus: (id: string, status: 'pending' | 'done') => ipcRenderer.invoke('vodreview:set-assignment-status', id, status),
  vodReviewDeleteAssignment: (id: string) => ipcRenderer.invoke('vodreview:delete-assignment', id),

  // E6: wellbeing & load
  wellbeingAddCheckin: (input: unknown) => ipcRenderer.invoke('wellbeing:add-checkin', input),
  wellbeingScaleMin: () => ipcRenderer.invoke('wellbeing:scale-min'),
  wellbeingListMine: (limit?: number) => ipcRenderer.invoke('wellbeing:list-mine', limit),
  wellbeingListForGroup: (playerIds: string[]) => ipcRenderer.invoke('wellbeing:list-for-group', playerIds),
  wellbeingGetLoadThreshold: (groupId: string) => ipcRenderer.invoke('wellbeing:get-load-threshold', groupId),
  wellbeingSetLoadThreshold: (groupId: string, hours: number) => ipcRenderer.invoke('wellbeing:set-load-threshold', groupId, hours),
  wellbeingConsentGet: () => ipcRenderer.invoke('wellbeing:consent-get'),
  wellbeingConsentSet: (granted: boolean, version: 'v0.3') => ipcRenderer.invoke('wellbeing:consent-set', granted, version),
  // 07/12: alerts on the Planning.
  wellbeingEventAlerts: (groupId: string) => ipcRenderer.invoke('wellbeing:event-alerts', groupId),
  wellbeingMyRecoveryChecks: () => ipcRenderer.invoke('wellbeing:my-recovery-checks'),
  wellbeingAnswerRecovery: (alertId: string, answer: 'yes' | 'no' | 'unsure') => ipcRenderer.invoke('wellbeing:answer-recovery', alertId, answer),
  wellbeingKeepScrim: (alertId: string) => ipcRenderer.invoke('wellbeing:keep-scrim', alertId),

  // E7: communication & tasks
  tasksList: (groupId: string) => ipcRenderer.invoke('tasks:list', groupId),
  tasksCreate: (groupId: string, input: unknown) => ipcRenderer.invoke('tasks:create', groupId, input),
  tasksSetStatus: (id: string, status: 'open' | 'done') => ipcRenderer.invoke('tasks:set-status', id, status),
  tasksRequestPov: (groupId: string, playerId: string, req: { matchId: string; label: string }) => ipcRenderer.invoke('tasks:request-pov', groupId, playerId, req),
  tasksRequestReview: (groupId: string, req: { matchId: string; label: string; message: string }) => ipcRenderer.invoke('tasks:request-review', groupId, req),
  tasksMarkOpened: (id: string) => ipcRenderer.invoke('tasks:mark-opened', id),
  findGameByMatch: (matchId: string) => ipcRenderer.invoke('games:find-by-match', matchId),
  recordingSessionContext: (gameId: string) => ipcRenderer.invoke('recording:session-context', gameId),
  gameVodLinks: (playerId: string, matchIds: string[]) => ipcRenderer.invoke('game-vods:list', playerId, matchIds),
  tasksDelete: (id: string) => ipcRenderer.invoke('tasks:delete', id),
  sharedReviewSend: (input: unknown) => ipcRenderer.invoke('shared-reviews:send', input),
  sharedReviewsList: (groupId: string) => ipcRenderer.invoke('shared-reviews:list', groupId),
  sharedReviewsMine: (source: string, localRef: string) => ipcRenderer.invoke('shared-reviews:mine', source, localRef),
  sharedReviewUnshare: (id: string) => ipcRenderer.invoke('shared-reviews:unshare', id),
  sharedReviewNotes: (reviewIds: string[]) => ipcRenderer.invoke('shared-reviews:notes', reviewIds),
  sharedReviewNoteAdd: (reviewId: string, input: unknown) => ipcRenderer.invoke('shared-reviews:note-add', reviewId, input),
  sharedReviewNoteUpdate: (id: string, input: unknown) => ipcRenderer.invoke('shared-reviews:note-update', id, input),
  sharedReviewNoteDelete: (id: string) => ipcRenderer.invoke('shared-reviews:note-delete', id),
  staffNotesList: (groupId: string, playerId: string) => ipcRenderer.invoke('staffnotes:list', groupId, playerId),
  staffNotesAdd: (groupId: string, playerId: string, body: string) => ipcRenderer.invoke('staffnotes:add', groupId, playerId, body),
  staffNotesDelete: (id: string) => ipcRenderer.invoke('staffnotes:delete', id),

  // E9: weekly reports
  reportGetWeekly: (groupId: string, weekStart: string) => ipcRenderer.invoke('report:get-weekly', groupId, weekStart),
  reportGetForEvent: (groupId: string, eventId: string) => ipcRenderer.invoke('report:get-for-event', groupId, eventId),
  reportGetForPeriod: (groupId: string, from: string, to: string) => ipcRenderer.invoke('report:get-for-period', groupId, from, to),
  reportCreateShare: (groupId: string, groupName: string, report: unknown) => ipcRenderer.invoke('report:create-share', groupId, groupName, report),
  reportRevokeShare: (id: string) => ipcRenderer.invoke('report:revoke-share', id),

  // E10: recruitment trials
  trialsList: (groupId: string) => ipcRenderer.invoke('trials:list', groupId),
  trialsCreate: (groupId: string, input: unknown) => ipcRenderer.invoke('trials:create', groupId, input),
  trialsSetStatus: (id: string, status: 'invited' | 'trialing' | 'kept' | 'rejected') => ipcRenderer.invoke('trials:set-status', id, status),
  trialsDelete: (id: string) => ipcRenderer.invoke('trials:delete', id),
  trialsAddEvaluation: (candidateId: string, input: unknown) => ipcRenderer.invoke('trials:add-evaluation', candidateId, input),
  trialsAddEvaluations: (candidateId: string, inputs: unknown) => ipcRenderer.invoke('trials:add-evaluations', candidateId, inputs),
  trialsDeleteEvaluation: (id: string) => ipcRenderer.invoke('trials:delete-evaluation', id),
  // 29/11: tryouts, guest players, starters / subs, team stats selection (docs/contracts/tryouts.md)
  trialsUpdate: (id: string, patch: unknown) => ipcRenderer.invoke('trials:update', id, patch),
  trialsInvite: (groupId: string, input: unknown) => ipcRenderer.invoke('trials:invite', groupId, input),
  trialsSoloqGames: (candidateId: string, opts?: { offset?: number; refresh?: boolean }) => ipcRenderer.invoke('trials:soloq-games', candidateId, opts),
  trialsTeamStats: (candidateId: string) => ipcRenderer.invoke('trials:team-stats', candidateId),
  // 12/12: team-play grid and player evaluations (src/lib/teamEval.ts TeamEvalApi).
  teamGridGet: (groupId: string) => ipcRenderer.invoke('team-grid:get', groupId),
  teamGridSave: (groupId: string, grid: unknown) => ipcRenderer.invoke('team-grid:save', groupId, grid),
  playerEvalsList: (groupId: string, playerIds: string[]) => ipcRenderer.invoke('player-evals:list', groupId, playerIds),
  playerEvalCreate: (groupId: string, input: unknown) => ipcRenderer.invoke('player-evals:create', groupId, input),
  playerEvalUpdate: (roundId: string, patch: unknown) => ipcRenderer.invoke('player-evals:update', roundId, patch),
  playerEvalScoresSet: (roundId: string, scores: unknown[]) => ipcRenderer.invoke('player-evals:scores', roundId, scores),
  playerEvalDelete: (roundId: string) => ipcRenderer.invoke('player-evals:delete', roundId),
  myTeamEvals: (groupId: string) => ipcRenderer.invoke('player-evals:mine', groupId),
  trialsCompare: (groupId: string, players: unknown[], window: { from: number; to: number }) => ipcRenderer.invoke('trials:compare', groupId, players, window),
  rosterSoloqGames: (groupId: string, rosterId: string, opts?: { offset?: number; refresh?: boolean }) => ipcRenderer.invoke('roster:soloq-games', groupId, rosterId, opts),
  // 04/12 Lot 26: tournaments and trophy rooms (src/lib/tournaments.ts, TournamentsApi)
  tournamentsList: (groupId: string) => ipcRenderer.invoke('tournaments:list', groupId),
  tournamentSaveSeries: (groupId: string, seriesId: string | null, input: unknown) => ipcRenderer.invoke('tournaments:save-series', groupId, seriesId, input),
  tournamentDeleteSeries: (seriesId: string) => ipcRenderer.invoke('tournaments:delete-series', seriesId),
  tournamentUploadLogo: (groupId: string, image: { bytes: Uint8Array; contentType: 'image/webp' | 'image/png' | 'image/jpeg' }) =>
    ipcRenderer.invoke('tournaments:upload-logo', groupId, image),
  tournamentSave: (groupId: string, tournamentId: string | null, input: unknown) => ipcRenderer.invoke('tournaments:save', groupId, tournamentId, input),
  tournamentsServerV2: () => ipcRenderer.invoke('tournaments:server-v2'),
  tournamentDelete: (tournamentId: string) => ipcRenderer.invoke('tournaments:delete', tournamentId),
  // 06/12: a bracket the browser extension sent (ascend:// link), taken once; and the signal that one arrived.
  bracketImportTake: () => ipcRenderer.invoke('bracket-import:take'),
  onBracketImport: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('bracket-import:incoming', handler)
    return () => { ipcRenderer.removeListener('bracket-import:incoming', handler) }
  },
  // Tournois v2 phase 2: the bracket import's read-only proxy call.
  tournamentImportGet: (path: string, range?: string | null) => ipcRenderer.invoke('tournaments:import-get', path, range ?? null),
  tournamentSetReminder: (tournamentId: string, weekday: number, hour: number) => ipcRenderer.invoke('tournaments:set-reminder', tournamentId, weekday, hour),
  tournamentSaveTeam: (tournamentId: string, teamId: string | null, input: unknown) => ipcRenderer.invoke('tournaments:save-team', tournamentId, teamId, input),
  tournamentDeleteTeam: (teamId: string) => ipcRenderer.invoke('tournaments:delete-team', teamId),
  tournamentSaveMatch: (tournamentId: string, matchId: string | null, input: unknown) => ipcRenderer.invoke('tournaments:save-match', tournamentId, matchId, input),
  tournamentDeleteMatch: (matchId: string) => ipcRenderer.invoke('tournaments:delete-match', matchId),
  tournamentSaveOtherMatch: (tournamentId: string, matchId: string | null, input: unknown) => ipcRenderer.invoke('tournaments:save-other-match', tournamentId, matchId, input),
  tournamentDeleteOtherMatch: (matchId: string) => ipcRenderer.invoke('tournaments:delete-other-match', matchId),
  tournamentSetResult: (matchId: string, result: string | null, ourScore?: number | null, theirScore?: number | null) =>
    ipcRenderer.invoke('tournaments:set-result', matchId, result, ourScore ?? null, theirScore ?? null),
  tournamentComputeResult: (matchId: string) => ipcRenderer.invoke('tournaments:compute-result', matchId),
  tournamentSkipWeek: (tournamentId: string, weekKey?: string | null) => ipcRenderer.invoke('tournaments:skip-week', tournamentId, weekKey ?? null),
  tournamentFinish: (tournamentId: string, placeFrom: number, placeTo?: number | null) => ipcRenderer.invoke('tournaments:finish', tournamentId, placeFrom, placeTo ?? null),
  trophiesOf: (userId: string) => ipcRenderer.invoke('trophies:of', userId),
  trophiesSetPublic: (isPublic: boolean) => ipcRenderer.invoke('trophies:set-public', isPublic),
  trophiesGetPublic: () => ipcRenderer.invoke('trophies:get-public'),
  // 07/12: tournament cards (src/lib/tournamentCardsData.ts, TournamentCardsApi)
  tournamentCardsProposal: (tournamentId: string) => ipcRenderer.invoke('tournament-cards:proposal', tournamentId),
  tournamentCardsAward: (tournamentId: string, payload: unknown) => ipcRenderer.invoke('tournament-cards:award', tournamentId, payload),
  tournamentCardsOfPlayer: (userId: string) => ipcRenderer.invoke('tournament-cards:of-player', userId),
  tournamentCardsOfGroup: (groupId: string) => ipcRenderer.invoke('tournament-cards:of-group', groupId),
  tournamentCardSeen: (cardId: string) => ipcRenderer.invoke('tournament-cards:seen', cardId),
  tournamentCardsReady: () => ipcRenderer.invoke('tournament-cards:ready'),
  // 07/12: a player's profile stats (src/lib/playerProfileData.ts, PlayerProfileApi)
  playerCompetitiveProfile: (userId: string) => ipcRenderer.invoke('player-profile:competitive', userId),
  // 03/12 Lot 19: Coaching › Suivi équipe (src/lib/teamFollowup.ts, TeamFollowupApi)
  followupAccess: (groupId: string) => ipcRenderer.invoke('followup:access', groupId),
  followupOverview: (groupId: string) => ipcRenderer.invoke('followup:overview', groupId),
  // 03/12: POV of the team session games (src/lib/sessionPovs.ts)
  povConsentGet: (groupId: string) => ipcRenderer.invoke('povs:consent-get', groupId),
  povConsentSet: (groupId: string, patch: unknown) => ipcRenderer.invoke('povs:consent-set', groupId, patch),
  povsOfSession: (sessionId: string) => ipcRenderer.invoke('povs:session', sessionId),
  povDeleteMine: (sessionGameId: string) => ipcRenderer.invoke('povs:delete-mine', sessionGameId),
  // 05/12: « À revoir » — retirer un faux moment (src/lib/reviewDismissalsCore.ts)
  reviewDismissedKeys: (groupId: string) => ipcRenderer.invoke('review-dismissals:keys', groupId),
  reviewDismissMoment: (input: unknown) => ipcRenderer.invoke('review-dismissals:dismiss', input),
  reviewDismissUndo: (id: string) => ipcRenderer.invoke('review-dismissals:undo', id),
  reviewDismissRestore: (id: string) => ipcRenderer.invoke('review-dismissals:restore', id),
  // 05/12: Team Mistake Lab (src/lib/teamMistakeLab.ts)
  teamLabLoad: (groupId: string, days: number) => ipcRenderer.invoke('team-lab:load', groupId, days),
  teamLabSync: (groupId: string) => ipcRenderer.invoke('team-lab:sync', groupId),
  teamLabReview: (groupId: string, matchId: string, slug: string | null, gameTimeSec: number | null, verdict: unknown) => ipcRenderer.invoke('team-lab:review', groupId, matchId, slug, gameTimeSec, verdict),
  teamLabPeerGet: () => ipcRenderer.invoke('team-lab:peer-get'),
  teamLabPeerSet: (allow: boolean) => ipcRenderer.invoke('team-lab:peer-set', allow),
  followupPointCreate: (groupId: string, input: unknown) => ipcRenderer.invoke('followup:point-create', groupId, input),
  followupPointUpdate: (pointId: string, patch: unknown) => ipcRenderer.invoke('followup:point-update', pointId, patch),
  followupPointDelete: (pointId: string) => ipcRenderer.invoke('followup:point-delete', pointId),
  followupNoteCreate: (groupId: string, input: unknown) => ipcRenderer.invoke('followup:note-create', groupId, input),
  followupNoteUpdate: (noteId: string, patch: unknown) => ipcRenderer.invoke('followup:note-update', noteId, patch),
  followupNoteDelete: (noteId: string) => ipcRenderer.invoke('followup:note-delete', noteId),
  followupKpiAdd: (groupId: string, input: unknown) => ipcRenderer.invoke('followup:kpi-add', groupId, input),
  followupKpiUpdate: (kpiId: string, patch: unknown) => ipcRenderer.invoke('followup:kpi-update', kpiId, patch),
  followupKpiRemove: (kpiId: string) => ipcRenderer.invoke('followup:kpi-remove', kpiId),
  followupResourceAdd: (groupId: string, input: unknown) => ipcRenderer.invoke('followup:resource-add', groupId, input),
  followupResourceUpdate: (resourceId: string, patch: unknown) => ipcRenderer.invoke('followup:resource-update', resourceId, patch),
  followupResourceDelete: (resourceId: string) => ipcRenderer.invoke('followup:resource-delete', resourceId),
  followupResourceMarkSeen: (resourceId: string, seen: boolean) => ipcRenderer.invoke('followup:resource-seen', resourceId, seen),
  followupWeeks: (groupId: string, weeks?: number) => ipcRenderer.invoke('followup:weeks', groupId, weeks),
  followupWeekSetCoach: (groupId: string, weekStart: string, input: unknown) => ipcRenderer.invoke('followup:week-set-coach', groupId, weekStart, input),
  followupWeekClearCoach: (groupId: string, weekStart: string) => ipcRenderer.invoke('followup:week-clear-coach', groupId, weekStart),
  followupWeekSetMine: (groupId: string, weekStart: string, input: unknown) => ipcRenderer.invoke('followup:week-set-mine', groupId, weekStart, input),
  followupWeekClearMine: (groupId: string, weekStart: string) => ipcRenderer.invoke('followup:week-clear-mine', groupId, weekStart),
  followupAgendas: (groupId: string, eventIds: string[]) => ipcRenderer.invoke('followup:agendas', groupId, eventIds),
  followupAgendaGet: (eventId: string) => ipcRenderer.invoke('followup:agenda-get', eventId),
  followupAgendaSave: (eventId: string, input: unknown) => ipcRenderer.invoke('followup:agenda-save', eventId, input),
  followupAgendaSetVisible: (agendaId: string, visible: boolean) => ipcRenderer.invoke('followup:agenda-set-visible', agendaId, visible),
  followupAgendaDelete: (agendaId: string) => ipcRenderer.invoke('followup:agenda-delete', agendaId),
  followupAgendaMarkOpened: (agendaId: string) => ipcRenderer.invoke('followup:agenda-opened', agendaId),
  followupSessions: (groupId: string) => ipcRenderer.invoke('followup:sessions', groupId),
  followupAttendance: (groupId: string, eventId: string) => ipcRenderer.invoke('followup:attendance', groupId, eventId),
  followupVodMoments: (groupId: string) => ipcRenderer.invoke('followup:vod-moments', groupId),
  followupKpiSeries: (groupId: string, teamId: string, opts?: { weeks?: number; refresh?: boolean; filters?: import('../../src/lib/collectiveFilterStore').CollectiveFilters }) => ipcRenderer.invoke('followup:kpi-series', groupId, teamId, opts),
  followupAgendaOpenRates: (groupId: string, weeks?: number) => ipcRenderer.invoke('followup:agenda-open-rates', groupId, weeks),
  // v2 redesign data (30/11, docs/contracts/refonte-v2-data.md)
  progressGet: (query?: ProgressQuery) => ipcRenderer.invoke('progress:get', query),
  dashboardNextScrim: (groupId: string) => ipcRenderer.invoke('dashboard:next-scrim', groupId),
  reviewStreakGet: () => ipcRenderer.invoke('dashboard:review-streak'),
  lobbyFormGet: (groupId: string, opts?: { refresh?: boolean }) => ipcRenderer.invoke('lobby:form', groupId, opts),
  teamHomeGet: (groupId: string, opts?: { refresh?: boolean }) => ipcRenderer.invoke('team-home:get', groupId, opts),
  statsNightGet: (query?: StatsNightQuery) => ipcRenderer.invoke('stats:night', query),
  sessionsSummary: () => ipcRenderer.invoke('sessions:summary'),
  lookupRiotAccount: (gameName: string, tagLine: string, region: string) => ipcRenderer.invoke('riot:lookup-account', gameName, tagLine, region),
  rosterList: (groupId: string) => ipcRenderer.invoke('roster:list', groupId),
  groupRosterList: (groupId: string) => ipcRenderer.invoke('roster:group-list', groupId),
  rosterSetRoles: (groupId: string, target: { userId: string } | { guestId: string }, roles: RosterRole[]) => ipcRenderer.invoke('roster:set-roles', groupId, target, roles),
  rosterSetLineup: (groupId: string, target: unknown, lineup: 'starter' | 'sub' | null) => ipcRenderer.invoke('roster:set-lineup', groupId, target, lineup),
  guestsList: (groupId: string) => ipcRenderer.invoke('guests:list', groupId),
  teamGuestsList: (groupId: string) => ipcRenderer.invoke('guests:team-list', groupId),
  guestAdd: (groupId: string, input: unknown) => ipcRenderer.invoke('guests:add', groupId, input),
  guestUpdate: (guestId: string, patch: unknown) => ipcRenderer.invoke('guests:update', guestId, patch),
  guestRemove: (guestId: string) => ipcRenderer.invoke('guests:remove', guestId),
  guestConfirmMerge: (guestId: string, userId: string) => ipcRenderer.invoke('guests:confirm-merge', guestId, userId),
  guestUndoMerge: (guestId: string) => ipcRenderer.invoke('guests:undo-merge', guestId),
  guestResolve: (guestId: string) => ipcRenderer.invoke('guests:resolve', guestId),
  // 12/12: comptes reliés par le staff (docs/contracts/staff-linked-accounts.md)
  staffLinksList: (groupId: string) => ipcRenderer.invoke('staffLinks:list', groupId),
  staffLinkAccount: (groupId: string, target: unknown, input: string, platform?: string) => ipcRenderer.invoke('staffLinks:link', groupId, target, input, platform),
  staffLinkSessionAccount: (groupId: string, target: unknown, sessionGameId: string, puuid: string) => ipcRenderer.invoke('staffLinks:linkSession', groupId, target, sessionGameId, puuid),
  staffLinkResolve: (linkId: string) => ipcRenderer.invoke('staffLinks:resolve', linkId),
  staffUnlinkAccount: (linkId: string) => ipcRenderer.invoke('staffLinks:unlink', linkId),
  staffLinksMine: () => ipcRenderer.invoke('staffLinks:mine'),
  staffLinkCandidates: (groupId: string) => ipcRenderer.invoke('staffLinks:candidates', groupId),
  staffLinkRefuse: (linkId: string) => ipcRenderer.invoke('staffLinks:refuse', linkId),
  guestGamesList: (groupId: string) => ipcRenderer.invoke('guests:games', groupId),
  guestDetectGames: (groupId: string) => ipcRenderer.invoke('guests:detect-games', groupId),
  statsSelectionGet: (groupId: string) => ipcRenderer.invoke('stats-selection:get', groupId),
  statsSelectionSet: (groupId: string, keys: string[] | null) => ipcRenderer.invoke('stats-selection:set', groupId, keys),

  // E5 follow-up: read-only scrims list (for "link to a scrim" pickers)
  scrimsListForGroup: (groupId: string) => ipcRenderer.invoke('scrims:list-for-group', groupId),

  // Ascend cloud account & backups (tokens never leave the main process)
  cloudStatus: () => ipcRenderer.invoke('cloud:status'),
  cloudSendCode: (email: string, inviteCode?: string) => ipcRenderer.invoke('cloud:send-code', email, inviteCode ?? null),
  cloudSignInPassword: (email: string, password: string) => ipcRenderer.invoke('cloud:sign-in-password', email, password),
  cloudSetPassword: (password: string) => ipcRenderer.invoke('cloud:set-password', password),
  cloudOpenWeb: () => ipcRenderer.invoke('cloud:open-web'),
  accessIsAdmin: () => ipcRenderer.invoke('access:is-admin'),
  accessListInvites: () => ipcRenderer.invoke('access:list-invites'),
  accessCreateInvite: (opts: unknown) => ipcRenderer.invoke('access:create-invite', opts),
  accessRevokeInvite: (code: string) => ipcRenderer.invoke('access:revoke-invite', code),
  accessCreateInviteLink: (opts: { note?: string | null }) => ipcRenderer.invoke('access:create-invite-link', opts),
  accessListInviteLinks: () => ipcRenderer.invoke('access:list-invite-links'),
  accessRevokeInviteLink: (id: string) => ipcRenderer.invoke('access:revoke-invite-link', id),
  devAdminGroups: () => ipcRenderer.invoke('devadmin:groups'),
  devAdminOpen: (groupId: string, role: 'coach' | 'analyst' | 'player' | 'manager') => ipcRenderer.invoke('devadmin:open', groupId, role),
  devAdminClose: () => ipcRenderer.invoke('devadmin:close'),
  devAdminCurrent: () => ipcRenderer.invoke('devadmin:current'),
  devAdminLog: () => ipcRenderer.invoke('devadmin:log'),
  devAdminAccessRequests: (status: string | null) => ipcRenderer.invoke('devadmin:access-requests', status),
  devAdminAccessRequestStatus: (id: string, status: string) => ipcRenderer.invoke('devadmin:access-request-status', id, status),
  devAdminAccessRequestInvite: (id: string) => ipcRenderer.invoke('devadmin:access-request-invite', id),
  devAdminTeamLinks: () => ipcRenderer.invoke('devadmin:team-links'),
  devAdminTeamLinkCreate: (name: string, days: number) => ipcRenderer.invoke('devadmin:team-link-create', name, days),
  devAdminTeamLinkRenew: (groupId: string, days: number) => ipcRenderer.invoke('devadmin:team-link-renew', groupId, days),
  devAdminTeamLinkRevoke: (groupId: string) => ipcRenderer.invoke('devadmin:team-link-revoke', groupId),
  devAdminTeamLinkSetOwner: (groupId: string, userId: string) => ipcRenderer.invoke('devadmin:team-link-set-owner', groupId, userId),
  devAdminTeamLinkRemoveSeat: (groupId: string, userId: string) => ipcRenderer.invoke('devadmin:team-link-remove-seat', groupId, userId),
  devAdminMfaStatus: () => ipcRenderer.invoke('devadmin:mfa-status'),
  devAdminMfaEnroll: () => ipcRenderer.invoke('devadmin:mfa-enroll'),
  devAdminMfaVerify: (factorId: string, code: string) => ipcRenderer.invoke('devadmin:mfa-verify', factorId, code),
  onDevAdminChanged: (cb: (session: import('../../src/lib/devadminCore').DevAdminSession | null) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, s: import('../../src/lib/devadminCore').DevAdminSession | null) => cb(s)
    ipcRenderer.on('devadmin:changed', handler)
    return () => { ipcRenderer.removeListener('devadmin:changed', handler) }
  },
  cloudVerifyCode: (email: string, code: string) => ipcRenderer.invoke('cloud:verify-code', email, code),
  cloudSignOut: () => ipcRenderer.invoke('cloud:sign-out'),
  cloudSignOutEverywhere: () => ipcRenderer.invoke('cloud:sign-out-everywhere'),
  cloudBackupNow: () => ipcRenderer.invoke('cloud:backup-now'),
  cloudListBackups: () => ipcRenderer.invoke('cloud:list-backups'),
  cloudRestoreBackup: (id: string) => ipcRenderer.invoke('cloud:restore-backup', id),
  cloudDeleteBackup: (id: string) => ipcRenderer.invoke('cloud:delete-backup', id),
  cloudDeleteAccount: (confirm: 'DELETE') => ipcRenderer.invoke('cloud:delete-account', confirm),
  syncStatus: () => ipcRenderer.invoke('sync:status'),
  syncNow: () => ipcRenderer.invoke('sync:now'),
  syncAuditForeignRows: () => ipcRenderer.invoke('sync:audit-foreign-rows'),
  syncDeleteForeignRows: () => ipcRenderer.invoke('sync:delete-foreign-rows'),
  // `any`: the payload is a SyncStatus (src/lib/ipc.ts), a type this Node project cannot import.
  onSyncStatus: (cb: (status: any) => void) => {
    const handler = (_: Electron.IpcRendererEvent, s: unknown) => cb(s)
    ipcRenderer.on('sync:status', handler)
    return () => { ipcRenderer.removeListener('sync:status', handler) }
  },
  onSyncApplied: (cb: (info: { tables: string[]; count: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, info: { tables: string[]; count: number }) => cb(info)
    ipcRenderer.on('sync:applied', handler)
    return () => { ipcRenderer.removeListener('sync:applied', handler) }
  },
  // Realtime (docs/contracts/realtime.md): light change events, and the hub's status.
  onCloudRealtime: (cb: (e: import('../../src/lib/realtimeCore').RealtimeEvent) => void) => {
    const handler = (_e: unknown, payload: import('../../src/lib/realtimeCore').RealtimeEvent) => cb(payload)
    ipcRenderer.on('cloud:realtime', handler)
    return () => { ipcRenderer.removeListener('cloud:realtime', handler) }
  },
  onCloudRealtimeStatus: (cb: (s: import('../../src/lib/realtimeCore').RealtimeStatus) => void) => {
    const handler = (_e: unknown, s: import('../../src/lib/realtimeCore').RealtimeStatus) => cb(s)
    ipcRenderer.on('cloud:realtime-status', handler)
    return () => { ipcRenderer.removeListener('cloud:realtime-status', handler) }
  },
  cloudRealtimeStatus: (): Promise<import('../../src/lib/realtimeCore').RealtimeStatus> => ipcRenderer.invoke('cloud:realtime-status'),
  onCloudAuthChanged: (cb: (user: { id: string; email: string | null } | null) => void) => {
    const handler = (_: Electron.IpcRendererEvent, user: { id: string; email: string | null } | null) => cb(user)
    ipcRenderer.on('cloud:auth-changed', handler)
    return () => { ipcRenderer.removeListener('cloud:auth-changed', handler) }
  },

  onUpdateAvailable: (cb: (version?: string) => void) => {
    const handler = (_: Electron.IpcRendererEvent, version?: string) => cb(version)
    ipcRenderer.on('updater:update-available', handler)
    return () => { ipcRenderer.removeListener('updater:update-available', handler) }
  },
  onUpdateProgress: (cb: (percent: number) => void) => {
    const handler = (_: Electron.IpcRendererEvent, percent: number) => cb(percent)
    ipcRenderer.on('updater:download-progress', handler)
    return () => { ipcRenderer.removeListener('updater:download-progress', handler) }
  },
  onUpdateDownloaded: (cb: () => void) => {
    ipcRenderer.on('updater:update-downloaded', cb)
    return () => { ipcRenderer.removeListener('updater:update-downloaded', cb) }
  },
  onUpdateError: (cb: (message: string) => void) => {
    const handler = (_: Electron.IpcRendererEvent, message: string) => cb(message)
    ipcRenderer.on('updater:error', handler)
    return () => { ipcRenderer.removeListener('updater:error', handler) }
  },
  installUpdate: () => ipcRenderer.invoke('updater:install-now'),
  /** Cyber U2: a downloaded update has waited 24 h for a safe moment: the user may restart when they want. */
  onUpdateRestartOffered: (cb: (version?: string) => void) => {
    const handler = (_: Electron.IpcRendererEvent, version?: string) => cb(version)
    ipcRenderer.on('updater:restart-offered', handler)
    return () => { ipcRenderer.removeListener('updater:restart-offered', handler) }
  },
  /** 02/12/2026: what is open and unsaved (null: nothing), so a silent update waits for it. */
  reportUnsavedEdit: (what: string | null) => ipcRenderer.send('updater:unsaved-edit', what),
  /** The version a silent update just installed (once per restart), or null. */
  getJustUpdated: () => ipcRenderer.invoke('updater:just-updated') as Promise<{ version: string } | null>,
  openReleaseNotes: (version: string) => ipcRenderer.invoke('updater:open-release-notes', version),
  checkForUpdates: () => ipcRenderer.invoke('updater:check') as Promise<{
    status: 'available' | 'up-to-date' | 'unknown' | 'error' | 'dev-mode'
    updateAvailable: boolean
    currentVersion?: string
    latestVersion?: string
    error?: string
  }>,

  exportBackup: () => ipcRenderer.invoke('backup:export') as Promise<
    | { canceled: true }
    | { canceled: false; filePath: string; counts: { sessions: number; games: number; reviews: number; assessments: number; snapshots: number; recordings: number; externalReviews: number } }
  >,
  importBackup: () => ipcRenderer.invoke('backup:import') as Promise<
    | { canceled: true }
    | { canceled: false; summary: { sessionsAdded: number; gamesAdded: number; reviewsAdded: number; assessmentsAdded: number; snapshotsAdded: number; recordingsAdded: number; externalReviewsAdded: number; conflicts: number; skipped: number } }
  >,

  // Recording — library (scan external folders)
  scanRecordings: () => ipcRenderer.invoke('recording:scan'),
  getRecording: (gameId: string) => ipcRenderer.invoke('recording:get', gameId),
  importRofl: (gameId: string, queueType: string) => ipcRenderer.invoke('replay:import-rofl', gameId, queueType),
  // 03/12: launch League's replay player from an imported scrim / tournament game (codes only).
  // Not shipped in beta.36 (src/lib/featureFlags.ts): absent from the API, so no button shows.
  ...(replayLaunchOn() ? {
    replayWatchStatus: (ids: string[]) => ipcRenderer.invoke('replay:watch-status', ids),
    replayWatch: (id: string) => ipcRenderer.invoke('replay:watch', id),
  } : {}),
  // 03/12: session sheets of outside games (src/lib/externalRofl.ts)
  externalImport: (seriesId: string | null, seriesName?: string | null) => ipcRenderer.invoke('external:import', seriesId, seriesName),
  externalList: () => ipcRenderer.invoke('external:list'),
  externalGet: (seriesId: string) => ipcRenderer.invoke('external:get', seriesId),
  externalRename: (seriesId: string, name: string) => ipcRenderer.invoke('external:rename', seriesId, name),
  externalReorder: (seriesId: string, gameIds: string[]) => ipcRenderer.invoke('external:reorder', seriesId, gameIds),
  externalSetFollowed: (seriesId: string, riotIds: string[]) => ipcRenderer.invoke('external:set-followed', seriesId, riotIds),
  externalSetSide: (gameId: string, side: 100 | 200 | null) => ipcRenderer.invoke('external:set-side', gameId, side),
  externalDeleteGame: (gameId: string) => ipcRenderer.invoke('external:delete-game', gameId),
  externalDelete: (seriesId: string) => ipcRenderer.invoke('external:delete', seriesId),
  ...(replayLaunchOn() ? { externalWatch: (gameId: string) => ipcRenderer.invoke('external:watch', gameId) } : {}),
  externalExportCsv: (seriesId: string) => ipcRenderer.invoke('external:export-csv', seriesId),
  externalExportPdf: (seriesId: string, opts?: { followed: boolean; opponent: boolean; perGame: boolean; champions: boolean; colors: 'theme' | 'mono' }) =>
    ipcRenderer.invoke('external:export-pdf', seriesId, opts),
  // 03/12 · drag and drop of .rofl files: the path of a dropped File (Electron's webUtils; File.path is gone), then the main checks it.
  externalPathForFile: (file: File): string => { try { return webUtils.getPathForFile(file) } catch { return '' } },
  externalImportPaths: (seriesId: string | null, paths: string[], seriesName?: string | null) => ipcRenderer.invoke('external:import-paths', seriesId, paths, seriesName),
  // 03/12 « Garder en vidéo avant la mise à jour » (electron/main/replayKeep.ts).
  // Not shipped in beta.36 (src/lib/featureFlags.ts).
  ...(replayKeepOn() ? {
    replayKeepStatus: () => ipcRenderer.invoke('replay-keep:status'),
    replayKeepEnqueue: (keys: string[]) => ipcRenderer.invoke('replay-keep:enqueue', keys),
    replayKeepCancel: () => ipcRenderer.invoke('replay-keep:cancel'),
    replayKeepRetry: (key: string) => ipcRenderer.invoke('replay-keep:retry', key),
  replayKeepSetPaused: (on: boolean) => ipcRenderer.invoke('replay-keep:set-paused', on),
  replayKeepTrash: (patch: string) => ipcRenderer.invoke('replay-keep:trash', patch),
  onReplayKeepProgress: (cb: (running: KeepRunning) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: KeepRunning) => cb(data)
    ipcRenderer.on('replay-keep:progress', handler)
    return () => ipcRenderer.removeListener('replay-keep:progress', handler)
  },
    onReplayKeepChanged: (cb: (view: ReplayKeepView) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, data: ReplayKeepView) => cb(data)
      ipcRenderer.on('replay-keep:changed', handler)
      return () => ipcRenderer.removeListener('replay-keep:changed', handler)
    },
  } : {}),
  importReplaybookCsv: (gameId: string, queueType: string) => ipcRenderer.invoke('replay:import-replaybook-csv', gameId, queueType),
  isRecordingFinalizing: () => ipcRenderer.invoke('recording:is-finalizing'),
  recordingGameIdsWithRecording: (gameIds: string[]): Promise<string[]> => ipcRenderer.invoke('recording:game-ids-with-recording', gameIds),
  linkRecordingFile: (gameId: string) => ipcRenderer.invoke('recording:link-file', gameId),
  setYoutubeUrl: (gameId: string, youtubeUrl: string | null) => ipcRenderer.invoke('recording:set-youtube', gameId, youtubeUrl),
  deleteReview: (gameId: string) => ipcRenderer.invoke('review:delete', gameId),
  deleteRecording: (gameId: string) => ipcRenderer.invoke('recording:delete', gameId),
  unlinkRecording: (gameId: string) => ipcRenderer.invoke('recording:unlink', gameId),
  // Tries to recreate the missing Game row from Riot match history.
  // Pass a recordingId to limit to a single orphan; omit to backfill all.
  backfillOrphanRecordings: (recordingId?: string) => ipcRenderer.invoke('recording:backfill-orphans', recordingId),
  // Diagnostic variant of getGameEvents: returns events + reason/frameCount
  // so the UI can show "X events loaded" or a helpful error.
  refreshGameEvents: (gameId: string, forceRefetch = true) => ipcRenderer.invoke('stats:refresh-game-events', gameId, forceRefetch),
  deleteRecordingById: (recordingId: string) => ipcRenderer.invoke('recording:delete-by-id', recordingId),
  resetDismissedRecordings: () => ipcRenderer.invoke('recording:reset-dismissed'),
  listGamesWithRecordings: () => ipcRenderer.invoke('recording:list-with-games'),
  // Recording — in-app capture
  pickRecordingFolder: () => ipcRenderer.invoke('recording:pick-folder'),
  getCaptureStatus: () => ipcRenderer.invoke('recording:get-capture-status'),
  startCapture: (opts?: { displayId?: string; desktopAudio?: boolean }) => ipcRenderer.invoke('recording:start-capture', opts),
  // 10/12 team .rofl replays (electron/main/ipc/teamRofl.ipc.ts).
  teamRoflList: (sessionId: string) => ipcRenderer.invoke('teamRofl:list', sessionId),
  teamRoflLaunch: (sessionGameId: string) => ipcRenderer.invoke('teamRofl:launch', sessionGameId),
  teamRoflSetAuto: (on: boolean) => ipcRenderer.invoke('teamRofl:set-auto', on),
  reviewDisplays: () => ipcRenderer.invoke('review:displays'),
  reviewCaptureState: () => ipcRenderer.invoke('review:capture-state'),
  reviewPause: () => ipcRenderer.invoke('review:pause'),
  reviewResume: () => ipcRenderer.invoke('review:resume'),
  reviewIndicator: (on: boolean, displayId: string | null) => ipcRenderer.invoke('review:indicator', on, displayId),
  stopCapture: (gameId?: string) => ipcRenderer.invoke('recording:stop-capture', gameId),
  getRecordingsDir: () => ipcRenderer.invoke('recording:get-recordings-dir'),

  // Audio devices (native-audio-node) — stable ids, no Chromium permission prompt
  listAudioDevices: () => ipcRenderer.invoke('audio:list-devices'),
  openSoundSettings: () => ipcRenderer.invoke('system:open-sound-settings'),
  onRecordingStarted: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('recording:started', handler)
    return () => ipcRenderer.removeListener('recording:started', handler)
  },
  onRecordingStopped: (cb: (data: { filePath: string }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { filePath: string }) => cb(data)
    ipcRenderer.on('recording:stopped', handler)
    return () => ipcRenderer.removeListener('recording:stopped', handler)
  },
  onRecordingLinked: (cb: (data: { gameId: string; filePath: string }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { gameId: string; filePath: string }) => cb(data)
    ipcRenderer.on('recording:linked', handler)
    return () => ipcRenderer.removeListener('recording:linked', handler)
  },
  onRecordingProcessing: (cb: (data: { gameId?: string; source: 'auto' | 'manual' }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { gameId?: string; source: 'auto' | 'manual' }) => cb(data)
    ipcRenderer.on('recording:processing', handler)
    return () => ipcRenderer.removeListener('recording:processing', handler)
  },
  onRecordingReady: (cb: (data: { recordingId: string | null; gameId?: string; filePath: string; durationSec: number }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { recordingId: string | null; gameId?: string; filePath: string; durationSec: number }) => cb(data)
    ipcRenderer.on('recording:ready', handler)
    return () => ipcRenderer.removeListener('recording:ready', handler)
  },
  onRecordingFailed: (cb: (data: { reason: string; filePath?: string }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { reason: string; filePath?: string }) => cb(data)
    ipcRenderer.on('recording:failed', handler)
    return () => ipcRenderer.removeListener('recording:failed', handler)
  },

  // Game events (kills, dragons, towers…) for video player timeline markers
  getGameEvents: (gameId: string) => ipcRenderer.invoke('stats:get-game-events', gameId),
  // R1: draft timestamped notes built from this game's own events + mistakes
  getPrefilledNotes: (gameId: string) => ipcRenderer.invoke('review:prefilled-notes', gameId),

  // Lane Phase Comparator — lazy-computed + cached on the Game row.
  // `getLanePhase` is the read-through path, `refreshLanePhase` forces a
  // full re-fetch from Riot.
  getLanePhase: (gameId: string) => ipcRenderer.invoke('stats:get-lane-phase', gameId),
  refreshLanePhase: (gameId: string) => ipcRenderer.invoke('stats:refresh-lane-phase', gameId),

  // Mistake Library — manual tagging + 4 heuristic auto-detections.
  listMistakeTags: (opts?: { includeArchived?: boolean }) => ipcRenderer.invoke('mistake:list-tags', opts),
  createMistakeTag: (args: { label: string; category: string; icon?: string; color?: string }) =>
    ipcRenderer.invoke('mistake:create-tag', args),
  listMistakesByGame: (gameId: string) => ipcRenderer.invoke('mistake:list-by-game', gameId),
  createMistake: (args: { gameId: string; tagId: string; gameTimeSec: number; videoTimeMs?: number; note?: string; severity?: number; recordingId?: string }) =>
    ipcRenderer.invoke('mistake:create', args),
  deleteMistake: (id: string, opts?: { reason?: string | null; note?: string | null }) => ipcRenderer.invoke('mistake:delete', id, opts),
  clearMistakeNote: (id: string) => ipcRenderer.invoke('mistake:clear-note', id) as Promise<{ deleted: boolean }>,
  deleteReviewNote: (gameId: string, target: { kind: 'timeline'; index: number } | { kind: 'kpi'; id: string } | { kind: 'free' }) =>
    ipcRenderer.invoke('review:delete-note', gameId, target) as Promise<{ deleted: boolean }>,
  retranscribeTeamReview: (reviewId: string, recording: string, language: string) =>
    ipcRenderer.invoke('transcription:retranscribe-review', reviewId, recording, language) as Promise<{ text: string }>,
  // 21/11/2026: the review's « Erreurs détectées » (one at a time; a removed detection is never recreated).
  listDetectedMistakes: (gameId: string) => ipcRenderer.invoke('mistake:list-detected', gameId),
  // 29/11/2026, refonte v2: the game's moments (mistakes with gold, good moments, missed objectives) and gold curve.
  getGameMoments: (gameId: string) => ipcRenderer.invoke('mistake:game-moments', gameId),
  // 02/12: the user's own rank reference (local lobbies), or the frozen one with its source.
  rankReferenceGet: () => ipcRenderer.invoke('engine:rank-reference'),
  minimapStatus: () => ipcRenderer.invoke('minimap:status'),
  minimapBackfill: () => ipcRenderer.invoke('minimap:backfill'),
  // 30/11, « Moteur nuit »: timeline figures of the last games (lane @10/@15, recalls, vision before objectives).
  engineFiguresGet: (query?: { queue?: 'soloq' | 'flex' | 'both'; role?: string | null; window?: number }) => ipcRenderer.invoke('engine:figures', query),
  tempoFiguresGet: (query?: { queue?: 'soloq' | 'flex' | 'both'; window?: number }) => ipcRenderer.invoke('engine:tempo', query),
  dismissDetectedMistake: (mistakeId: string, opts?: { reason?: string | null; note?: string | null }) => ipcRenderer.invoke('mistake:dismiss-detected', mistakeId, opts),
  // 21/11/2026: « Annuler » a removal or a retag (while the app runs, 6 h at most; NOT_UNDOABLE otherwise).
  undoMistakeCorrection: (mistakeId: string) => ipcRenderer.invoke('mistake:undo-correction', mistakeId),
  retagMistake: (mistakeId: string, to: { tagSlug?: string | null; customLabel?: string | null }, opts?: { reason?: string | null; note?: string | null }) =>
    ipcRenderer.invoke('mistake:retag', mistakeId, to, opts),
  // 21/11/2026: the next key moments, once the first ones are answered.
  microReviewMoreMoments: (gameId: string) => ipcRenderer.invoke('microreview:more-moments', gameId),
  autoDetectMistakes: (gameId: string) => ipcRenderer.invoke('mistake:auto-detect', gameId),
  coachStartTagExperiment: (tagSlug: string) => ipcRenderer.invoke('coach:start-tag-experiment', tagSlug),
  getMistakeOccurrences: (opts?: { days?: number; role?: string | null; champion?: string | null }) => ipcRenderer.invoke('mistake-stats:occurrences', opts),
  // Micro-review (docs/PLAN_MICRO_REVIEW.md)
  microReviewGet: (gameId: string) => ipcRenderer.invoke('microreview:get', gameId),
  microReviewAnswer: (input: unknown) => ipcRenderer.invoke('microreview:answer', input),
  microReviewDismissMoment: (input: unknown) => ipcRenderer.invoke('microreview:dismiss-moment', input),
  microReviewRestoreMoment: (input: unknown) => ipcRenderer.invoke('microreview:restore-moment', input),
  microReviewVerifyObjectives: (gameId: string) => ipcRenderer.invoke('microreview:verify-objectives', gameId),
  calibrationStatus: () => ipcRenderer.invoke('microreview:calibration-status'),
  calibrationSubmit: (family: string) => ipcRenderer.invoke('microreview:calibration-submit', family),
  microReviewCloudPlayerAnswers: (playerId: string) => ipcRenderer.invoke('microreview-cloud:player-answers', playerId),
  microReviewCloudMyVerdicts: () => ipcRenderer.invoke('microreview-cloud:my-verdicts'),
  microReviewCloudSetVerdict: (input: unknown) => ipcRenderer.invoke('microreview-cloud:set-verdict', input),
  teamCodexList: (groupIds: string[]) => ipcRenderer.invoke('team-codex:list', groupIds),
  teamCodexAdd: (input: unknown) => ipcRenderer.invoke('team-codex:add', input),
  teamCodexDelete: (id: string) => ipcRenderer.invoke('team-codex:delete', id),
  getMistakeTopTags: (opts?: { days?: number; role?: string | null; champion?: string | null }) =>
    ipcRenderer.invoke('mistake-stats:top-tags', opts),

  // Bookmarks — per-recording free markers (works even on orphan recordings).
  listBookmarks: (recordingId: string) => ipcRenderer.invoke('bookmark:list-by-recording', recordingId),
  createBookmark: (args: { recordingId: string; videoTimeMs: number; label?: string; color?: string }) =>
    ipcRenderer.invoke('bookmark:create', args),
  deleteBookmark: (id: string) => ipcRenderer.invoke('bookmark:delete', id),

  // ── Team management ────────────────────────────────────────────────────────
  listTeams: (opts?: { isOpponent?: boolean; groupId?: string; includeUnassigned?: boolean }) => ipcRenderer.invoke('team:list', opts),
  createTeam: (data: { name: string; tag?: string; logo?: string; notes?: string; isOpponent?: boolean; groupId?: string }) =>
    ipcRenderer.invoke('team:create', data),
  linkTeamToGroup: (teamId: string, groupId: string | null) => ipcRenderer.invoke('team:link-group', teamId, groupId),
  deleteTeam: (id: string) => ipcRenderer.invoke('team:delete', id),
  addTeamMember: (teamId: string, data: { displayName: string; ign?: string; tagLine?: string; region?: string; role: string; puuid?: string }) =>
    ipcRenderer.invoke('team:add-member', teamId, data),
  updateTeamMember: (memberId: string, data: Record<string, unknown>) =>
    ipcRenderer.invoke('team:update-member', memberId, data),
  removeTeamMember: (memberId: string) => ipcRenderer.invoke('team:remove-member', memberId),
  dedupeTeamMembers: (teamId: string) => ipcRenderer.invoke('team:dedupe-members', teamId),
  computeTeamSynergyStats: (teamId: string, opts?: { matchesPerMember?: number; minTogether?: number }) =>
    ipcRenderer.invoke('team:compute-synergy-stats', teamId, opts),
  importCustomGameCsv: (teamId: string, opts?: {
    csvContent?: string; filename?: string; forceType?: 'scrim' | 'tournament'
    rofl?: { head: Uint8Array; tail: Uint8Array; size: number; lastModified?: number }
  }) =>
    ipcRenderer.invoke('team:import-custom-game-csv', teamId, opts),
  listCustomGames: (teamId: string, gameType?: 'scrim' | 'tournament') =>
    ipcRenderer.invoke('team:list-custom-games', teamId, gameType),
  deleteCustomGame: (id: string) =>
    ipcRenderer.invoke('team:delete-custom-game', id),
  computeCustomStats: (teamId: string, gameType: 'scrim' | 'tournament' | 'all') =>
    ipcRenderer.invoke('team:compute-custom-stats', teamId, gameType),
  computeCombinedStats: (teamId: string, opts?: { minTogether?: number }) =>
    ipcRenderer.invoke('team:compute-combined-stats', teamId, opts),
  // Lot 13 (docs/contracts/lot13-stats-collectives.md): one source and period, progress on 'team:collective-progress'.
  computeCollectiveStats: (teamId: string, opts: import('../../src/lib/collectiveStatsCore').CollectiveStatsOptions) =>
    ipcRenderer.invoke('team:compute-collective-stats', teamId, opts),
  onCollectiveStatsProgress: (callback: (p: { teamId: string; done: number; total: number }) => void) => {
    const handler = (_e: unknown, p: { teamId: string; done: number; total: number }) => callback(p)
    ipcRenderer.on('team:collective-progress', handler)
    return () => { ipcRenderer.removeListener('team:collective-progress', handler) }
  },
  // « Bilan des sessions » (docs/contracts/bilan-sessions.md): progress on 'team:sessions-review-progress'.
  computeSessionsReview: (groupId: string, opts: import('../../src/lib/sessionsReviewCore').SessionsReviewOptions) =>
    ipcRenderer.invoke('team:compute-sessions-review', groupId, opts),
  onSessionsReviewProgress: (callback: (p: { groupId: string; done: number; total: number }) => void) => {
    const handler = (_e: unknown, p: { groupId: string; done: number; total: number }) => callback(p)
    ipcRenderer.on('team:sessions-review-progress', handler)
    return () => { ipcRenderer.removeListener('team:sessions-review-progress', handler) }
  },
  listChampionPool: (memberId: string) => ipcRenderer.invoke('team:pool-list', memberId),
  upsertChampionPool: (memberId: string, championKey: string, role: string, data: Record<string, unknown>) =>
    ipcRenderer.invoke('team:pool-upsert', memberId, championKey, role, data),
  removeChampionPoolEntry: (entryId: string) => ipcRenderer.invoke('team:pool-remove', entryId),
  scoutMember: (memberId: string, count?: number, opts?: { roleOnly?: boolean; scoutId?: string; light?: boolean }) =>
    ipcRenderer.invoke('team:scout-member', memberId, count, opts),
  // Progressive team scout (docs/contracts/scouting-progressive.md): events on 'team:scout-progress'.
  scoutTeam: (memberIds: string[], opts?: { count?: number; roleOnly?: boolean; scoutId?: string; light?: boolean }) =>
    ipcRenderer.invoke('team:scout-team', memberIds, opts),
  scoutCancel: (scoutId: string) => ipcRenderer.invoke('team:scout-cancel', scoutId),
  /** 10/12: stops a long refresh in the main process (electron/main/cancellableWork.ts). */
  cancelWork: (key: string) => ipcRenderer.invoke('work:cancel', key),
  onScoutProgress: (callback: (event: import('../../src/lib/scoutEngine').ScoutEvent) => void) => {
    const handler = (_e: unknown, event: import('../../src/lib/scoutEngine').ScoutEvent) => callback(event)
    ipcRenderer.on('team:scout-progress', handler)
    return () => { ipcRenderer.removeListener('team:scout-progress', handler) }
  },
  poolRolesGet: () => ipcRenderer.invoke('team:pool-roles-get'),
  groupPoolRolesGet: (groupId: string) => ipcRenderer.invoke('team:group-pool-roles-get', groupId),
  groupPoolRolesSet: (groupId: string, ids: { puuid?: string | null; ign?: string | null; tagLine?: string | null }, lanes: string[]) => ipcRenderer.invoke('team:group-pool-roles-set', groupId, ids, lanes),
  poolRolesSet: (memberId: string, lanes: string[]) => ipcRenderer.invoke('team:pool-roles-set', memberId, lanes),
  autoFillPool: (memberId: string, opts?: { matchCount?: number; masteryCount?: number; overwriteTiers?: boolean; roleOnly?: boolean; roles?: string[] }) =>
    ipcRenderer.invoke('team:auto-fill-pool', memberId, opts),
  teamCardChampions: (memberId: string) => ipcRenderer.invoke('team:card-champions', memberId),
  // Weekly MVP / Grinder awards (src/lib/weeklyAwardsCore.ts, electron/main/weeklyAwards.ts)
  teamWeeklyAwards: (teamId: string) => ipcRenderer.invoke('team:weekly-awards', teamId),
  // 05/12: the winner's own card for the Discord bot's weekly announcement (electron/main/ipc/awardCard.ipc.ts)
  teamAwardCardPending: (teamId: string) => ipcRenderer.invoke('team:award-card-pending', teamId),
  teamAwardCardUpload: (req: { teamId: string; puuid: string; markup: string; css: string; height?: number }) => ipcRenderer.invoke('team:award-card-upload', req),
  // Looking-for-team announcements (src/components/lft)
  teamMemberRanks: (teamId: string, opts?: { force?: boolean }) => ipcRenderer.invoke('team:member-ranks', teamId, opts),
  lftExportPng: (req: { markup: string; css: string; width: number; height: number; fileName: string; action: 'save' | 'copy' }) =>
    ipcRenderer.invoke('lft:export-png', req),
  // Recordings retention, Settings › Recording (electron/main/videoRetention.ts)
  videoRetentionGet: () => ipcRenderer.invoke('video-retention:get'),
  videoRetentionPreview: (settings: { maxAgeDays?: number | null; maxTotalGb?: number | null }) =>
    ipcRenderer.invoke('video-retention:preview', settings),
  videoRetentionSet: (settings: { enabled?: boolean; maxAgeDays?: number | null; maxTotalGb?: number | null }, confirm?: boolean) =>
    ipcRenderer.invoke('video-retention:set', settings, confirm),

  listDrafts: () => ipcRenderer.invoke('draft:list'),
  createDraft: (data: { name: string; vsTeamId?: string | null; bluePicks?: string[][] | string[]; blueBans?: string[][] | string[]; redPicks?: string[][] | string[]; redBans?: string[][] | string[]; myTeamSide?: 'blue' | 'red'; notes?: string }) =>
    ipcRenderer.invoke('draft:create', data),
  updateDraft: (id: string, data: Record<string, unknown>) => ipcRenderer.invoke('draft:update', id, data),
  deleteDraft: (id: string) => ipcRenderer.invoke('draft:delete', id),
  duplicateDraft: (id: string) => ipcRenderer.invoke('draft:duplicate', id),

  // External reviews
  fetchExternalPlayerHistory: (gameName: string, tagLine: string, region: string, count?: number) =>
    ipcRenderer.invoke('external-review:fetch-player-history', gameName, tagLine, region, count),
  createExternalReview: (data: {
    title: string
    objectiveId?: string
    objectiveIds?: string
    selectedKpiIds?: string
    filePath?: string
    playerName?: string
    matchData?: string
    youtubeUrl?: string
  }) => ipcRenderer.invoke('external-review:create', data),
  getExternalReview: (id: string) => ipcRenderer.invoke('external-review:get', id),
  saveExternalReview: (id: string, data: { timelineNotes?: string; freeText?: string; filePath?: string; kpiScores?: string; youtubeUrl?: string }) =>
    ipcRenderer.invoke('external-review:save', id, data),
  listExternalReviews: () => ipcRenderer.invoke('external-review:list'),
  pickExternalReviewFile: () => ipcRenderer.invoke('external-review:pick-file'),
  deleteExternalReview: (id: string) => ipcRenderer.invoke('external-review:delete', id),

  // Sharing
  sendToDiscord: (embeds: object[], webhookUrl: string) => ipcRenderer.invoke('share:send-to-discord', embeds, webhookUrl),
  copyReviewText: (text: string) => ipcRenderer.invoke('share:copy-text', text),
  listWebhooks: () => ipcRenderer.invoke('share:list-webhooks'),
  addWebhook: (name: string, url: string) => ipcRenderer.invoke('share:add-webhook', name, url),
  renameWebhook: (id: string, name: string) => ipcRenderer.invoke('share:rename-webhook', id, name),
  deleteWebhook: (id: string) => ipcRenderer.invoke('share:delete-webhook', id),

  // Coaching (deterministic, rule-based)
  getCoachingPatterns: () => ipcRenderer.invoke('coaching:get-patterns'),

  // Assistant (Phase A — rule-based, local)
  getAssistantReport: (moment: string, gameId?: string | null) => ipcRenderer.invoke('assistant:get-report', moment, gameId ?? null),
  sendAssistantFeedback: (insightKey: string, ruleId: string, moment: string, vote: 1 | -1 | 0) =>
    ipcRenderer.invoke('assistant:feedback', insightKey, ruleId, moment, vote),
  // Coaching engine — experiments (closed loop)
  coachExperiments: () => ipcRenderer.invoke('coach:experiments'),
  coachStartExperiment: (problemId: string, tagSlug: string | null, ruleId: string | null) =>
    ipcRenderer.invoke('coach:start-experiment', problemId, tagSlug, ruleId),
  coachAbandonExperiment: (experimentId: string) => ipcRenderer.invoke('coach:abandon-experiment', experimentId),
  coachObjectiveCheck: (gameId: string) => ipcRenderer.invoke('coach:objective-check', gameId),
  // R4/R5: which unreviewed game to review first, and the backlog size
  reviewPriorityGame: () => ipcRenderer.invoke('review:priority-game'),
  // P1: stats/bilan gap check (reassessment reminder)
  coachReassessmentCheck: () => ipcRenderer.invoke('coach:reassessment-check'),
  // Lot 5: pre-fill the next self-assessment from recent stats
  coachSuggestedScores: () => ipcRenderer.invoke('coach:suggested-scores'),
  // Lot 5: minimal game info for an insight's "Why?" evidence list
  coachGamesByIds: (gameIds: string[]) => ipcRenderer.invoke('coach:games-by-ids', gameIds),

  // Clips
  createClip: (opts: { recordingId: string; startMs: number; endMs: number; title?: string; linkedNoteText?: string }) =>
    ipcRenderer.invoke('clip:create', opts),
  exportClip: (opts: { recordingId: string; startMs: number; endMs: number; title?: string; linkedNoteText?: string }) =>
    ipcRenderer.invoke('clip:export', opts),
  listClips: (recordingId: string) => ipcRenderer.invoke('clip:list', recordingId),
  listAllClips: () => ipcRenderer.invoke('clip:list-all'),
  deleteClip: (clipId: string) => ipcRenderer.invoke('clip:delete', clipId),

  // Sharing (files + temp upload)
  sendFileToDiscord: (filePath: string, webhookUrl: string, caption?: string) =>
    ipcRenderer.invoke('share:send-file-to-discord', filePath, webhookUrl, caption),
  uploadToTemp: (filePath: string, expiryHours: number) =>
    ipcRenderer.invoke('share:upload-temp', filePath, expiryHours),

  // YouTube OAuth + upload
  youtubeAuthStart: () => ipcRenderer.invoke('youtube:auth-start'),
  youtubeGetStatus: () => ipcRenderer.invoke('youtube:get-status'),
  youtubeDisconnect: () => ipcRenderer.invoke('youtube:disconnect'),
  // 21/11/2026: a saved clip to YouTube (its link is kept on the clip: a second share reuses it).
  youtubeUploadClip: (clipId: string, opts?: { visibility?: 'public' | 'unlisted' | 'private' }) => ipcRenderer.invoke('youtube:upload-clip', clipId, opts),
  youtubeUpload: (opts: { filePath: string; title: string; description?: string; visibility?: string }) =>
    ipcRenderer.invoke('youtube:upload', opts),
  transcriptionRun: (filePath: string, language: string) => ipcRenderer.invoke('transcription:run', filePath, language),
  /** 02/12/2026: the model download (first use), then the speech segments done. */
  onTranscriptionProgress: (cb: (p: { phase: 'download'; loadedMb: number; totalMb: number } | { phase: 'transcribe'; done: number; total: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, p: any) => cb(p)
    ipcRenderer.on('transcription:progress', handler)
    return () => { ipcRenderer.removeListener('transcription:progress', handler) }
  },
  teamSessionReviewsListForSession: (sessionId: string) => ipcRenderer.invoke('team-session-review:list-for-session', sessionId),
  teamSessionReviewGetForGame: (gameId: string) => ipcRenderer.invoke('team-session-review:get-for-game', gameId),
  teamSessionReviewGetForScope: (sessionId: string, scope: 'session' | 'meeting') => ipcRenderer.invoke('team-session-review:get-for-scope', sessionId, scope),
  teamSessionReviewCreate: (sessionId: string, gameId: string | null, scope: string, status: string) =>
    ipcRenderer.invoke('team-session-review:create', sessionId, gameId, scope, status),
  teamSessionReviewUpdate: (id: string, patch: unknown) => ipcRenderer.invoke('team-session-review:update', id, patch),
  teamSessionPendingFinalReviews: () => ipcRenderer.invoke('team-session-review:pending-final'),
  teamSessionFeedbackList: (sessionId: string) => ipcRenderer.invoke('team-session-review:feedback-list', sessionId),
  teamSessionFeedbackSubmit: (sessionId: string, body: string, transcript?: string | null) =>
    ipcRenderer.invoke('team-session-review:feedback-submit', sessionId, body, transcript),
  // 21/11/2026 « Upload YouTube automatique »: the queue (src/lib/youtubeQueue.ts), its retry and its pushed list.
  youtubeQueueList: () => ipcRenderer.invoke('youtube:queue-list'),
  youtubeQueueRetry: (queueId: string) => ipcRenderer.invoke('youtube:queue-retry', queueId),
  onYoutubeQueueChanged: (cb: (items: unknown[]) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: any) => cb(data)
    ipcRenderer.on('youtube:queue-changed', handler)
    return () => ipcRenderer.removeListener('youtube:queue-changed', handler)
  },
  onYoutubeUploadProgress: (cb: (data: { jobId: string; percent: number; bytesPerSec?: number | null }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: any) => cb(data)
    ipcRenderer.on('youtube:upload-progress', handler)
    return () => ipcRenderer.removeListener('youtube:upload-progress', handler)
  },
  // 06/12: staff XP (electron/main/staffXp.ts): totals, the profile's history, and one event per paid action (toast).
  xpHistory: (limit?: number) => ipcRenderer.invoke('xp:history', limit),
  xpTotals: () => ipcRenderer.invoke('xp:totals'),
  onXpPending: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('xp:pending', handler)
    return () => { ipcRenderer.removeListener('xp:pending', handler) }
  },
  onXpGained: (cb: (e: StaffXpGained) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: StaffXpGained) => cb(data)
    ipcRenderer.on('xp:gained', handler)
    return () => { ipcRenderer.removeListener('xp:gained', handler) }
  },
}

// 11/12/2026 (DevAdmin view, « essai à blanc »): while a view is open, every API action that would write answers
// without doing anything, and the page is told (event « ascend:dry-run », a toast says it). Reads go through.
// (The name is kept out of the event: an event crossing from the preload world carries no detail.)
let devAdminOn = false
ipcRenderer.on('devadmin:changed', (_e, s: unknown) => { devAdminOn = !!s })
const guardedApi = Object.fromEntries(Object.entries(api).map(([name, fn]) => [name,
  typeof fn === 'function' && isDevAdminDryRunMethod(name)
    ? (...args: unknown[]) => {
        if (!devAdminOn) return (fn as (...a: unknown[]) => unknown)(...args)
        // DOM events reach the page's world too (the detail would not: the page needs none).
        const g = globalThis as unknown as { dispatchEvent?: (e: unknown) => boolean; Event?: new (type: string) => unknown }
        if (g.dispatchEvent && g.Event) g.dispatchEvent(new g.Event('ascend:dry-run'))
        return Promise.resolve(undefined)
      }
    : fn])) as typeof api

contextBridge.exposeInMainWorld('api', guardedApi)

/** #18: checked against `AscendAPI` in web/src/apiContract.ts (a project that can see both sides). */
export type PreloadApi = typeof api

// Dedicated API for the hidden WGC capture renderer. Exposed to all renderers
// but only consumed by `src/wgc-capture.ts` in the capture window.
// Kept narrow: no filesystem access, no access to any business data.
const wgcAPI = {
  listScreenSources: () =>
    ipcRenderer.invoke('wgc:list-screen-sources') as Promise<
      Array<{ id: string; name: string; display_id?: string }>
    >,
  onStart: (
    cb: (payload: {
      recordFps: number
      targetHeight: number
      bitrateKbps: number
      sourceId: string
      mainWindowId: number
    }) => void,
  ) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      payload: {
        recordFps: number
        targetHeight: number
        bitrateKbps: number
        sourceId: string
        mainWindowId: number
      },
    ) => cb(payload)
    ipcRenderer.on('wgc:start', handler)
    return () => ipcRenderer.removeListener('wgc:start', handler)
  },
  onStop: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('wgc:stop', handler)
    return () => ipcRenderer.removeListener('wgc:stop', handler)
  },
  // 10/12 (team replay review): pause / resume of the running capture.
  onPause: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('wgc:pause', handler)
    return () => ipcRenderer.removeListener('wgc:pause', handler)
  },
  onResume: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('wgc:resume', handler)
    return () => ipcRenderer.removeListener('wgc:resume', handler)
  },
  sendStarted: (info: {
    mimeType: string
    width: number
    height: number
    audioTracks: number
    audioDesktop: boolean
    audioMic: boolean
  }) => {
    ipcRenderer.send('wgc:started', info)
  },
  pickSource: () => ipcRenderer.invoke('wgc:pick-source') as Promise<string | null>,
  sendLog: (message: string) => {
    ipcRenderer.send('wgc:log', String(message).slice(0, 500))
  },
  sendStopped: (reason?: string) => {
    ipcRenderer.send('wgc:stopped', reason)
  },
  sendError: (message: string) => {
    ipcRenderer.send('wgc:error', message)
  },
  sendChunk: (chunk: ArrayBuffer, isLast: boolean) => {
    // ArrayBuffer is structured-cloned across the IPC boundary. For typical
    // 1-second chunks (~1-3 MB) this is negligible overhead.
    ipcRenderer.send('wgc:chunk', chunk, isLast)
  },
}

contextBridge.exposeInMainWorld('wgcAPI', wgcAPI)
