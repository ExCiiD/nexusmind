import fs from 'fs'
function rw(f, fn) { let s = fs.readFileSync(f, 'utf8'); const c = s.includes('\r\n'); s = fn(s.replace(/\r\n/g, '\n')); if (c) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(f, s) }
function rep(s, a, b) { if (!s.includes(a)) throw new Error('miss: ' + a.slice(0, 80)); return s.replace(a, b) }
rw('src/lib/themeV4.ts', (s) => {
  s = rep(s, "  field: string; behind: string; link: string; sidebarTextHi: string; sidebarTextLow: string\n}", "  field: string; behind: string; link: string; sidebarTextHi: string; sidebarTextLow: string\n  /** Player status in the team tables and the pool row (02/12): titulaire, sub, essai. Lc 60 on ground, surface and raised, distinct from each other and from win / grave. */\n  statusStarter: string; statusSub: string; statusTrial: string\n}")
  s = rep(s, "function extras(t: PaletteSource & Pick<ThemeTokens, 'sidebarText'>): Pick<ThemeTokens, 'field' | 'behind' | 'link' | 'sidebarTextHi' | 'sidebarTextLow'> {", `const okDist = (a: string, b: string) => { const [L1, C1, H1] = oklch(a), [L2, C2, H2] = oklch(b); const r = Math.PI / 180; return Math.hypot(L1 - L2, C1 * Math.cos(H1 * r) - C2 * Math.cos(H2 * r), C1 * Math.sin(H1 * r) - C2 * Math.sin(H2 * r)) }
/** Status colours: starter = the accent, trial = a violet (H 310), sub = the blue; when the blue is too close to the accent or the trial violet
 *  (Solarized: accent and blue are the same), sub takes the first of teal / amber-green that is. All brought to Lc 60 on the three grounds. */
function statusColors(t: PaletteSource & { accent: string }, base: string[]): Pick<ThemeTokens, 'statusStarter' | 'statusSub' | 'statusTrial'> {
  const dark = oklch(t.ground)[0] < 0.6
  const at = (h: number) => reach(fromOklch(dark ? 0.76 : 0.5, 0.13, h), base, TH.data)
  const starter = reach(t.accent, base, TH.data)
  const trial = [310, 330, 290].map(at).find((c) => okDist(c, starter) >= 0.08) ?? at(310)
  const others = [starter, trial, t.win, t.grave]
  const cands = [reach(t.blue, base, TH.data), at(235), at(195), at(120)]
  const sub = cands.find((c) => others.every((o) => okDist(c, o) >= 0.07)) ?? cands[0]
  return { statusStarter: starter, statusSub: sub, statusTrial: trial }
}

function extras(t: PaletteSource & Pick<ThemeTokens, 'sidebarText'>): Pick<ThemeTokens, 'field' | 'behind' | 'link' | 'sidebarTextHi' | 'sidebarTextLow' | 'statusStarter' | 'statusSub' | 'statusTrial'> {`)
  s = rep(s, "    link: reach(t.blue, base, TH.data),\n", "    link: reach(t.blue, base, TH.data),\n    ...statusColors(t, base),\n")
  s = rep(s, "    '--wr-high': t.win,", "    '--status-starter': t.statusStarter, '--status-sub': t.statusSub, '--status-trial': t.statusTrial,\n    '--wr-high': t.win,")
  return s
})
rw('src/index.css', (s) => rep(s, "  --win: #75D78D;\n", "  --win: #75D78D;\n  /* Player status (02/12), the defaults of Cendre et or; every theme sets its own (themeV4 statusColors). */\n  --status-starter: var(--accent);\n  --status-sub: var(--blue);\n  --status-trial: #C79BEF;\n"))
