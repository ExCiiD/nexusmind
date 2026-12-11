// 10/12 « fonds de mauvaise qualité et étirés » (v2.0 feedback): the 06/12 backgrounds were upscaled from the
// 1456×816 Midjourney originals to 2560 px and then compressed hard (70–300 KB), which blurred and blocked them.
// This re-exports every catalog background from its PNG original at its NATIVE size (never enlarged), high quality.
// Each current file is matched to its original by a small grayscale fingerprint, so no id→file table is needed.
//   node scripts/build-backgrounds-10-12.cjs          → dry run (prints the matches)
//   node scripts/build-backgrounds-10-12.cjs --write  → writes src/assets/backgrounds/<id>.webp
// CPU only (sharp). The originals live in assets/sources/midjourney-06-12 (gitignored).
const sharp = require('sharp')
const fs = require('fs')
const path = require('path')
sharp.cache(false) // otherwise Windows keeps the read file open and the overwrite fails (EPERM)

const ROOT = path.resolve(__dirname, '..')
const OUT = path.join(ROOT, 'src/assets/backgrounds')
const SRC = path.join(ROOT, 'assets/sources/midjourney-06-12')
const QUALITY = 90

const print = async (file) => sharp(file).resize(48, 27, { fit: 'fill' }).greyscale().raw().toBuffer()
const mse = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s / a.length }

;(async () => {
  const write = process.argv.includes('--write')
  const sources = fs.readdirSync(SRC).filter((f) => f.endsWith('.png'))
  const srcPrints = await Promise.all(sources.map(async (f) => ({ f, p: await print(path.join(SRC, f)) })))
  const outs = fs.readdirSync(OUT).filter((f) => f.endsWith('.webp') && !f.endsWith('-thumb.webp'))
  for (const o of outs) {
    const file = path.join(OUT, o)
    const meta = await sharp(file).metadata()
    const p = await print(file)
    const best = srcPrints.map((s) => ({ ...s, d: mse(p, s.p) })).sort((a, b) => a.d - b.d)
    const [m, second] = best
    const ok = m.d < 60 && second.d > m.d * 2
    const src = await sharp(path.join(SRC, m.f)).metadata()
    console.log(`${o.padEnd(20)} ${meta.width}x${meta.height} → ${ok ? m.f.slice(-48) : 'NO CONFIDENT MATCH'} (${src.width}x${src.height}) d=${m.d.toFixed(1)} next=${second.d.toFixed(1)}`)
    if (!ok || !write) continue
    // Native size: the originals are the largest pictures there are; the browser's cover scaling does the rest.
    fs.writeFileSync(file, await sharp(path.join(SRC, m.f)).webp({ quality: QUALITY, smartSubsample: true, effort: 6 }).toBuffer())
    console.log(`   wrote ${Math.round(fs.statSync(file).size / 1024)} KB`)
  }
})()
