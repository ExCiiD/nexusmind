import { useEffect, useMemo, useState } from 'react'
import { DDRAGON_BASE } from '@/lib/ddragon'
import { useDdragonVersion } from '@/hooks/useChampionIconUrl'
import { useAllChampions } from '@/hooks/useAllChampions'
import { championDisplayName } from '@/lib/championDisplay'
import { getChampionRoles } from '@/lib/championRoles'
import type { Role } from '@/lib/championRoles'
import topIcon from '@/assets/roles/top.svg'
import jungleIcon from '@/assets/roles/jungle.svg'
import midIcon from '@/assets/roles/mid.svg'
import botIcon from '@/assets/roles/bot.svg'
import supportIcon from '@/assets/roles/support.svg'
import topGold from '@/assets/roles/top-gold.svg'
import jungleGold from '@/assets/roles/jungle-gold.svg'
import midGold from '@/assets/roles/mid-gold.svg'
import botGold from '@/assets/roles/bot-gold.svg'
import supportGold from '@/assets/roles/support-gold.svg'
import { LANES } from './derive'

export const ROLE_ICON: Record<string, string> = { TOP: topIcon, JUNGLE: jungleIcon, MID: midIcon, ADC: botIcon, SUPPORT: supportIcon }
export const ROLE_ICON_GOLD: Record<string, string> = { TOP: topGold, JUNGLE: jungleGold, MID: midGold, ADC: botGold, SUPPORT: supportGold }
export const LANE_LIST = LANES as readonly Role[]

export interface Assets {
  icon: (key: string) => string
  art: (key: string) => string
  name: (key: string | null | undefined) => string
  roles: (key: string) => Role[]
}

/** Data Dragon images (the CSP of the web app already allows the host) and the display names of the champions. */
export function useAssets(): Assets {
  const version = useDdragonVersion()
  const { champions } = useAllChampions()
  return useMemo(() => {
    const tags = new Map(champions.map((c) => [c.key, c.tags]))
    return {
      icon: (key) => `${DDRAGON_BASE}/cdn/${version}/img/champion/${key}.png`,
      art: (key) => `${DDRAGON_BASE}/cdn/img/champion/centered/${key}_0.jpg`,
      name: (key) => championDisplayName(key),
      roles: (key) => getChampionRoles(key, tags.get(key) ?? []),
    }
    // champions is a new array once loaded: that is what refreshes the names
  }, [version, champions])
}

/** A ticking clock for the timer: re-renders every `ms` while `active`. */
export function useNow(active: boolean, ms = 250): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const h = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(h)
  }, [active, ms])
  return now
}

/** True under 1180 px wide (the compact layout). */
export function useNarrow(): boolean {
  const [n, setN] = useState(() => typeof matchMedia === 'function' && matchMedia('(max-width: 1180px)').matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const m = matchMedia('(max-width: 1180px)')
    const f = () => setN(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return n
}

export function usePrefersReducedMotion(): boolean {
  const [r, setR] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const m = matchMedia('(prefers-reduced-motion: reduce)')
    const f = () => setR(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return r
}

export function initials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean)
  if (w.length === 0) return '?'
  if (w.length === 1) return w[0].slice(0, 2).toUpperCase()
  return (w[0][0] + w[1][0]).toUpperCase()
}

/** Folds case and accents so « kaisa » finds « Kai'Sa » and « leblanc » finds « LeBlanc ». */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’.\s]/g, '')
}
