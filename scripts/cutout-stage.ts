/**
 * Builds the next hosted cut-out pack from the current one and the reviewed fixes (05/12/2026), without touching
 * the live folder:
 *
 *   npm run cutout:stage -- --plan D:\DEV\NexusMind\cutout-audit\plan.json
 *
 * plan.json:
 *   { "remove":   ["Braum_33", ...],          hosted cut-outs shown wrong and not replaced
 *     "replace":  ["Braum_24", ...],          hosted cut-outs replaced by <fix>/<key>.webp
 *     "add":      ["Gragas_7", ...],          new cut-outs from <fix>/<key>.webp
 *     "reviewed": ["Annie_3", ...],           kept although the check cannot prove them: a person looked
 *     "manual":   ["Braum_33", ...],          cut out by hand (../cutout-manual/<key>.webp + .json), looked at
 *     "loading":  ["Shen_6", ...] }            cut from Riot's loading art (../cutout-fix-loading, group splashes), looked at
 *
 * Every key of replace / add must be "kept" in <fix>/fix.json (it passed the check). Output: ../cutout-pack-hosted-next
 * (a full copy, manifest included), then run `npm run cutout:verify -- --dir ..\cutout-pack-hosted-next`: it must
 * pass before the folder replaces cutout-pack-hosted and the Worker is deployed (with the user's approval).
 */
import { copyFileSync, cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { join, resolve } from 'path'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const ROOT = resolve(join(__dirname, '..', '..'))
const LIVE = join(ROOT, 'cutout-pack-hosted')
const FIX = resolve(arg('fix') ?? join(ROOT, 'cutout-fix'))
const NEXT = resolve(arg('out') ?? join(ROOT, 'cutout-pack-hosted-next'))

const MANUAL = resolve(arg('manual') ?? join(ROOT, 'cutout-manual'))
const LOADING = resolve(arg('loading') ?? join(ROOT, 'cutout-fix-loading'))

interface Plan { remove: string[]; replace: string[]; add: string[]; reviewed: string[]; manual?: string[]; loading?: string[] }
interface Entry { champion: string; w: number; h: number; proof?: 'reviewed'; source?: 'loading' }

function main(): void {
  const plan = JSON.parse(readFileSync(resolve(arg('plan') ?? join(ROOT, 'cutout-audit', 'plan.json')), 'utf8')) as Plan
  const fix = JSON.parse(readFileSync(join(FIX, 'fix.json'), 'utf8')) as { entries: Record<string, { kept: boolean; w?: number; h?: number; name?: string }> }
  const live = JSON.parse(readFileSync(join(LIVE, 'manifest.json'), 'utf8')) as { skins: Record<string, Entry> } & Record<string, unknown>
  const championOf = (key: string): string => {
    const known = live.skins[key]?.champion
    if (known) return known
    const name = (JSON.parse(readFileSync(join(ROOT, 'cutout-pack', 'manifest.json'), 'utf8')) as { skins: Record<string, { champion: string }> }).skins[key]?.champion
    if (!name) throw new Error(`champion inconnu pour ${key}`)
    return name
  }

  if (existsSync(NEXT)) rmSync(NEXT, { recursive: true })
  cpSync(LIVE, NEXT, { recursive: true })
  const skins: Record<string, Entry> = { ...live.skins }

  for (const key of plan.remove) {
    if (!skins[key]) throw new Error(`remove : ${key} n'est pas hébergé`)
    delete skins[key]
    rmSync(join(NEXT, `${key}.webp`))
  }
  for (const [list, mustBeHosted] of [[plan.replace, true], [plan.add, false]] as const) {
    for (const key of list) {
      const f = fix.entries[key]
      if (!f?.kept || !f.w || !f.h) throw new Error(`${key} n'a pas de détouré refait qui passe le contrôle`)
      if (mustBeHosted !== Boolean(live.skins[key])) throw new Error(`${key} : ${mustBeHosted ? 'replace mais pas hébergé' : 'add mais déjà hébergé'}`)
      copyFileSync(join(FIX, `${key}.webp`), join(NEXT, `${key}.webp`))
      skins[key] = { champion: championOf(key), w: f.w, h: f.h }
    }
  }
  // Cut out by hand on columns chosen by a person (Braum_24, Braum_33), looked at by a person: always "reviewed".
  for (const key of plan.manual ?? []) {
    const meta = JSON.parse(readFileSync(join(MANUAL, `${key}.json`), 'utf8')) as { w: number; h: number }
    copyFileSync(join(MANUAL, `${key}.webp`), join(NEXT, `${key}.webp`))
    skins[key] = { champion: championOf(key), w: meta.w, h: meta.h, proof: 'reviewed' }
  }
  // Cut from Riot's loading art of the skin (06/12, group splashes, the user's choice), looked at by a person.
  const fromLoading = plan.loading?.length ? (JSON.parse(readFileSync(join(LOADING, 'fix.json'), 'utf8')) as { entries: Record<string, { kept: boolean; w?: number; h?: number }> }).entries : {}
  for (const key of plan.loading ?? []) {
    const f = fromLoading[key]
    if (!f?.kept || !f.w || !f.h) throw new Error(`${key} n'a pas de détouré tiré de l'art de chargement`)
    copyFileSync(join(LOADING, `${key}.webp`), join(NEXT, `${key}.webp`))
    skins[key] = { champion: championOf(key), w: f.w, h: f.h, proof: 'reviewed', source: 'loading' }
  }
  for (const key of plan.reviewed) {
    if (!skins[key]) throw new Error(`reviewed : ${key} n'est pas dans le pack`)
    skins[key] = { ...skins[key], proof: 'reviewed' }
  }

  const sorted = Object.fromEntries(Object.entries(skins).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })))
  writeFileSync(join(NEXT, 'manifest.json'), JSON.stringify({ ...live, stagedAt: new Date().toISOString(), skins: sorted }))
  // A corrected file keeps its address: a week of "immutable" cache would keep showing the old picture.
  writeFileSync(join(NEXT, '_headers'), readFileSync(join(LIVE, '_headers'), 'utf8').replace('max-age=604800, immutable', 'max-age=86400'))
  console.log(`${Object.keys(live.skins).length} → ${Object.keys(sorted).length} détourés (−${plan.remove.length}, ${plan.replace.length} remplacés, +${plan.add.length}) → ${NEXT}`)
}

main()
