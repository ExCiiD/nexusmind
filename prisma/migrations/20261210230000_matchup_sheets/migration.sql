-- 10/12/2026 · « Fiches matchup » (src/lib/matchupBoardCore.ts). Additive only.
-- RunePage: the player's saved rune pages (the rune selector groups them by keystone).
-- MatchupNote: one card of a champion's board for a lane, against one opponent, runePageId points at a RunePage
-- (no foreign key: a deleted page leaves the card without runes, cleared by the IPC).
-- Both synced through sync_records (generic JSON rows): no Supabase migration for the player's own devices.
CREATE TABLE "RunePage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "champion" TEXT,
    "lane" TEXT,
    "primaryStyleId" INTEGER NOT NULL,
    "subStyleId" INTEGER NOT NULL,
    "keystoneId" INTEGER NOT NULL,
    "perkIds" TEXT NOT NULL DEFAULT '[]',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "RunePage_userId_keystoneId_idx" ON "RunePage"("userId", "keystoneId");
CREATE TABLE "MatchupNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "champion" TEXT NOT NULL,
    "lane" TEXT NOT NULL,
    "opponent" TEXT NOT NULL,
    "verdict" TEXT,
    "runePageId" TEXT,
    "content" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "MatchupNote_userId_champion_lane_opponent_key" ON "MatchupNote"("userId", "champion", "lane", "opponent");
CREATE INDEX "MatchupNote_userId_champion_lane_idx" ON "MatchupNote"("userId", "champion", "lane");
