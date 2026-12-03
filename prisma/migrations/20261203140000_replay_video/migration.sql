-- 03/12/2026 · « Garder en vidéo avant la mise à jour » (replayKeep.ts, DECISIONS 03/12).
-- ReplayVideo: the video recorded while a replay (.rofl) played in the client, before a patch makes it unreadable.
-- key: match:<matchId> (Replays folder) or ext:<externalGameId> (outside series). Local only, never synced.
CREATE TABLE "ReplayVideo" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "matchId" TEXT,
    "externalGameId" TEXT,
    "recordingId" TEXT NOT NULL,
    "gameVersion" TEXT NOT NULL,
    "durationSec" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ReplayVideo_matchId_idx" ON "ReplayVideo"("matchId");
CREATE INDEX "ReplayVideo_externalGameId_idx" ON "ReplayVideo"("externalGameId");
