-- 10/12/2026 · « Faire mon propre bilan » (Mon plan, src/lib/personalReviewCore.ts). Additive only.
-- PersonalReview: the player's own periodic review. Synced through sync_records (generic JSON rows): no Supabase
-- migration. Session.personalReviewId: the review that gave an automatic session its objectives (a device without the
-- column drops it on pull).
CREATE TABLE "PersonalReview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "retrospective" TEXT NOT NULL DEFAULT '{}',
    "facts" TEXT NOT NULL DEFAULT '[]',
    "focus" TEXT NOT NULL DEFAULT '[]',
    "plan" TEXT NOT NULL DEFAULT '[]',
    "rankTier" TEXT,
    "rankDivision" TEXT,
    "rankLp" INTEGER,
    "rankLadder" INTEGER,
    "rankWins" INTEGER,
    "rankLosses" INTEGER,
    "lpDelta" INTEGER,
    "lpFrom" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "completedAt" DATETIME
);
CREATE INDEX "PersonalReview_userId_status_idx" ON "PersonalReview"("userId", "status");
ALTER TABLE "Session" ADD COLUMN "personalReviewId" TEXT;
