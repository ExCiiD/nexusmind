/**
 * Champion square icons for the minimap reader (02/12): Data Dragon's public `img/champion/<Name>.png` (the same art the
 * app's screens load), kept in `<userData>/minimap-icons/<version>/`. Only champion names made of letters and digits
 * are accepted (no path can be built from anything else), and only a PNG under 512 KB is written.
 */
import { app } from 'electron'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getDataDragonVersion } from '../dataDragon'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47])
const SAFE = /^[A-Za-z0-9]{1,40}$/

export const isSafeChampionName = (name: unknown): name is string => typeof name === 'string' && SAFE.test(name)

/** Local path of a champion's icon, downloaded once; null when the name is not a plain champion key or the CDN fails. */
export async function championIconPath(name: string): Promise<string | null> {
  if (!isSafeChampionName(name)) return null
  const version = await getDataDragonVersion()
  if (!/^\d+\.\d+\.\d+$/.test(version)) return null
  const dir = join(app.getPath('userData'), 'minimap-icons', version)
  const file = join(dir, `${name}.png`)
  if (existsSync(file)) return file
  try {
    const r = await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${name}.png`)
    if (!r.ok) return null
    const buf = Buffer.from(await r.arrayBuffer())
    if (buf.length > 512 * 1024 || !buf.subarray(0, 4).equals(PNG)) return null
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, buf)
    return file
  } catch {
    return null
  }
}
