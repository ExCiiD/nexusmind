# Annonce « Looking for team » : bugs du 03/12 (DECISIONS 03/12)

These captures come from `.harness/_lft0312.mjs` (harness `lft.html`).
- Each case has two files:
  - `-apercu.png`: the preview, as the editor shows it.
  - `-export.png`: the export's page at full size (`lftPosterDocument`, with its CSP, fed what `exportPoster` sends).
- `avant-*` is the state before the fix, `apres-*` after it.
- `169` = 16:9 poster (1920×1080), `21` = 2:1 card (1200×600).

## 1. Background filter (`filtre-*`)

The test settings are: red colour filter 70 %, blur 6, light -45.

**Before:**
- The filter, blur and light also hit the champion cut-out and the player cards of the lobby.
- The colour filter used `mix-blend-mode`, so it tinted everything underneath it.
- In « Motif » mode, the lobby seats lost their champion.
- In the PNG export, the cut-out was missing: its host was not in the export page's `img-src`.

**After:**
- Two layers. The first is the background (splash or pattern) with the filter; the colour filter is blended inside that layer only (`isolation: isolate`).
- The cut-out is a second layer above it, with no filter.
- The lobby seats (player cards) draw their own portrait, with no filter: either the cut-out over the pattern, or the loading art.
- The cut-out host (`ascend-cutouts`) is added to `LFT_IMAGE_HOSTS`, which the CSP already allowed in the app and on the web.
- The export now gives the same picture as the preview.

## 2. Framing (`cadrage-*`)

- **Splash:** uses Data Dragon's `centered` splash for each skin. That is Riot's own framing on the champion, from the same host as before, so nothing new to download. If it fails to load, the plain splash takes its place.
  - The position is `50% 30%`, so the face lands at the same place in 16:9 and in 2:1.
  - Data Dragon and CommunityDragon publish no focal-point coordinates per champion; the centered splash is the framing per skin.
- **Seat cut-outs:** full height, centred, so the face is in the top third, above the name. Before, they were shrunk to the bottom, behind the name.
- **Seat loading art:** unchanged (`center 18%`).
- **Cut-out on the solo poster:** unchanged, 92 % of the height, at the bottom, centred.

## 3. Name on the cards (`nom-*`)

- A member with an Ascend account shows their Ascend name: the group roster's display name, or mine on the solo poster built from my games.
- A guest without an account keeps their LoL game name.
- Below the name, in small type, comes the Riot ID: `gameName#TAG`, or just `#TAG` when the name already is the game name. It is shown only where it fits (width estimate `monoTextFits`); nothing else in the layout changes.

## 4. Rank from Master up (`rang-*`)

- From Master up, the title carries the LP, « MAÎTRE · 212 LP », even with the stats hidden. The LP are no longer repeated in the details line. Below Master, nothing changes.
- The title shrinks if it would overflow its box.
- The unit test is in `tests/unit/lftCore.test.ts` (`lftRankLabel`, `lftPlayerName`).
