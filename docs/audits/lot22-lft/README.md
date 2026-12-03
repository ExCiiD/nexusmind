# Lot 22: LFT announcement editor (03/12)

Captures from `.harness/_lot22.mjs` (harness `lft.html`) at 1024×768, 1440×900 and 1920×1080. File numbers follow the mockups `v2/48-lft-1` to `-8`. Page scroll is 0 in every state at the 3 sizes.

| File | State |
|---|---|
| `1-repos-*` | At rest: nothing shows over the picture. Bar at 1024/1440, rail with the zone list at 1920. |
| `2-survol-*` | Hovering the picture: dotted zones, the zone under the mouse in solid gold with its label. |
| `3-popup-texte-*` | Wanted strengths, written freely (Entrée), fundamentals as suggestions, « Liste ▾ ». |
| `4-popup-joueur-*` | Player card: seat and player, Ascend name and small Riot ID, liseré (3 + frame won), art, rank current/peak, stats, champions 0–3, strengths. |
| `5-style-*` | « Style ▾ »: announcement background (as the cards, Ascend, PC picture, plain colour) with its filter/light/blur, card background, frame. |
| `6-rangs-tous-*` | « Rangs ▾ »: the common setting (current, peak, hidden; LP, WR, games). |
| `7-solo-rang-*` | Solo « Rang et stats »: current/peak, queue, stats, when Riot was read, ↻ Relire. |
| `8-poste-recherche-*` | Searched seat: role, minimum rank (tier + division), short text, remove the seat, or put a player in it. |
| `export-*-apercu` / `export-*-export` | Preview and the export's page (`lftPosterDocument`, its CSP, what `exportPoster` sends) for a plain-colour background with filters and peak ranks: the same picture, no editor box in the export. |

## Notes

- **Peak:** the highest rank of the season among the rank readings this PC stored (`RankSnapshot`, IPC `lft:peak-ranks`), « since DD/MM ».
  - Without a reading, Peak is greyed out (« peak inconnu »).
  - When the common setting asks for peaks, a card without one shows its current rank.
- **LP from Master up:** handled in `lftRankLine` (`src/lib/lftEditorCore.ts`, tests `tests/unit/lftEditorCore.test.ts`).
- **Filter, light and blur:** they touch the announcement's background only, never the cards, champions or texts.
- **Export:** the picture's empty-zone boxes (`data-lft-ghost`) are removed from the export.
