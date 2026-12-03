/**
 * Completes the champion icon cache of the minimap reader for the calibration games only (03/12, user's go relayed by
 * the Chief: « complete. »). Same source and folder as electron/main/minimap/minimapIcons.ts:
 * ddragon.leagueoflegends.com/cdn/<version>/img/champion/<Name>.png → <userData>/minimap-icons/<version>/<Name>.png.
 * Only plain names (letters, digits), only a PNG under 512 KB is written. Usage:
 *   npx tsx scripts/minimap-fetch-icons.ts <db copy> <recordings dir> <icons dir> <version>
 */
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { recordedGames } from './lib/wardCalib'

const [dbPath, recDir, iconsDir, version] = process.argv.slice(2)
if (!dbPath || !recDir || !iconsDir || !/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('usage: minimap-fetch-icons.ts <db copy> <recordings dir> <icons dir> <version>')
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
/** match-v5 names whose Data Dragon id differs (the file keeps the match-v5 name, which the reader looks up). */
const DDRAGON_ID: Record<string, string> = { FiddleSticks: 'Fiddlesticks' }

async function main(): Promise<void> {
  const names = new Set<string>()
  for (const g of recordedGames(dbPath, recDir)) for (const p of g.match.info.participants) names.add(p.championName)
  let fetched = 0, had = 0
  const failed: string[] = []
  for (const name of [...names].sort()) {
    if (!/^[A-Za-z0-9]{1,40}$/.test(name)) { failed.push(`${name} (name)`); continue }
    const file = join(iconsDir, `${name}.png`)
    if (existsSync(file)) { had++; continue }
    const id = DDRAGON_ID[name] ?? name
    const r = await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${id}.png`)
    if (!r.ok) { failed.push(`${name} (${r.status})`); continue }
    const buf = Buffer.from(await r.arrayBuffer())
    if (buf.length > 512 * 1024 || !buf.subarray(0, 8).equals(PNG)) { failed.push(`${name} (not a PNG)`); continue }
    writeFileSync(file, buf)
    fetched++
  }
  console.log(`${names.size} champions in the calibration games: ${had} already cached, ${fetched} fetched, ${failed.length} failed${failed.length ? ': ' + failed.join(', ') : ''}`)
}
void main()
