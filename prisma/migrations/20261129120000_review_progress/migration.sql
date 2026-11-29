-- 29/11/2026 « Review partielle / complète » (src/lib/reviewStatusCore.ts).
-- Played seconds of the game video (60 s = partial review) and the first review action (complete review).
ALTER TABLE "Game" ADD COLUMN "watchedSec" REAL NOT NULL DEFAULT 0;
ALTER TABLE "Game" ADD COLUMN "reviewActionAt" DATETIME;
