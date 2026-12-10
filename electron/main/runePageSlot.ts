/**
 * « Fiches matchup », Cyber MB2 (10/12/2026): the id of the rune page Ascend last wrote into the League client, so the
 * next import replaces that page and nothing else. A small file of this PC (userData/matchup-rune-page.json), never
 * synced: client page ids mean nothing on another PC. A wrong or stale id is harmless: lcuRunesCore.importPlan also
 * requires the page to still carry Ascend's name, else it uses a free slot or says 'no-slot'.
 */
import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RunePageSlot } from './lcuRunesCore'

const file = () => join(app.getPath('userData'), 'matchup-rune-page.json')

export const runePageSlot: RunePageSlot = {
  get: () => {
    try {
      if (!existsSync(file())) return null
      const id = JSON.parse(readFileSync(file(), 'utf8'))?.id
      return Number.isSafeInteger(id) && id > 0 ? id : null
    } catch { return null }
  },
  set: (id) => {
    try { writeFileSync(file(), JSON.stringify({ id: id ?? null })) } catch { /* the next import uses a free slot */ }
  },
}
