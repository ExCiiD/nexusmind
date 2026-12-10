-- 06/12/2026 · Staff XP (src/lib/staffXpCore.ts, DECISIONS 06/12 « XP du staff : toutes les actions »).
-- StaffXpEntry: one row per action and object a user was paid XP for (electron/main/staffXp.ts).
-- Unique by user, action and object, revokedAt = taken back by a delete within 24 h. Local only, never synced.
CREATE TABLE "StaffXpEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "objectId" TEXT NOT NULL,
    "xp" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" DATETIME
);
CREATE UNIQUE INDEX "StaffXpEntry_userId_action_objectId_key" ON "StaffXpEntry"("userId", "action", "objectId");
CREATE INDEX "StaffXpEntry_userId_createdAt_idx" ON "StaffXpEntry"("userId", "createdAt");
