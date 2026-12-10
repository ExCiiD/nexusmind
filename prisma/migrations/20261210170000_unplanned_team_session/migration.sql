-- 10/12/2026 · Sessions d'équipe non planifiées (src/lib/unplannedTeamSessionCore.ts). Additive only.
-- Session.teamSessionId: the Supabase team session (team_sessions.unplanned) this solo / automatic session became.
-- Session.teamPromptAnswer: the answer to « est-ce une session d'équipe non planifiée ? » (yes | no), asked once per
-- session. Synced through sync_records with the row (a device without the columns drops them on pull).
ALTER TABLE "Session" ADD COLUMN "teamSessionId" TEXT;
ALTER TABLE "Session" ADD COLUMN "teamPromptAnswer" TEXT;
