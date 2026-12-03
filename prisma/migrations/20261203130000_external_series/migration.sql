-- 03/12/2026 · session sheets of outside games (docs/prod/RAPPORT_ROFL_EXTERIEURS_03-12.md, DECISIONS 03/12).
-- Local only: never synced nor backed up (the replays hold the players' raw Riot puuids, Cyber M1).
-- ExternalSeries: one imported series (G1, G2...) and the players of the followed team (Riot IDs, JSON array).
-- ExternalGame: one replay of it, its order, its end-of-game data (whitelisted, JSON) and the original file's path and
-- fingerprint (size, SHA-256): the replay is never copied, « Lancer le replay » reuses it while it is still the same.
CREATE TABLE "ExternalSeries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "followedRiotIds" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "ExternalGame" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "seriesId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "matchId" TEXT,
    "gameVersion" TEXT NOT NULL,
    "gameLengthMs" INTEGER NOT NULL,
    "fileDate" DATETIME,
    "filePath" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "fileSha256" TEXT NOT NULL,
    "playersJson" TEXT NOT NULL,
    "ourTeamId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExternalGame_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "ExternalSeries" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ExternalGame_seriesId_position_idx" ON "ExternalGame"("seriesId", "position");
CREATE UNIQUE INDEX "ExternalGame_seriesId_fileSha256_key" ON "ExternalGame"("seriesId", "fileSha256");
