/**
 * The tournament cards' pieces (src/assets/cards-tournament, built by scripts/build-tournament-card-assets.mjs), by
 * name: « mvp/cadre-A », « participant/fond », « staff/rare-lisere »…
 */
import type { StaffCardRole, StaffRarity } from '@/lib/tournamentCardsCore'
import topIcon from '@/assets/roles/top-gold.svg'
import jungleIcon from '@/assets/roles/jungle-gold.svg'
import midIcon from '@/assets/roles/mid-gold.svg'
import botIcon from '@/assets/roles/bot-gold.svg'
import supportIcon from '@/assets/roles/support-gold.svg'

const PIECES = Object.fromEntries(Object.entries(import.meta.glob('../../assets/cards-tournament/**/*.webp', { eager: true, import: 'default' }) as Record<string, string>)
  .map(([p, url]) => [p.replace(/^.*cards-tournament\//, '').replace(/\.webp$/, ''), url])) as Record<string, string>

export const piece = (name: string): string | undefined => PIECES[name]

export const LANE_ICON: Record<string, string> = { TOP: topIcon, JUNGLE: jungleIcon, MID: midIcon, ADC: botIcon, SUPPORT: supportIcon }

export const STAFF_EMBLEM: Record<StaffCardRole, string> = {
  owner: 'staff/embleme-owner', coach: 'staff/embleme-coach', assistant_coach: 'staff/embleme-assistant-coach',
  analyst: 'staff/embleme-analyste', manager: 'staff/embleme-manager',
}

/** Each rarity's frame and its accent (hierarchie.html): slate, patinated bronze, silver and blue, living obsidian. */
export const STAFF_LOOK: Record<StaffRarity, { frame: string; accent: string }> = {
  commune: { frame: 'staff/commune-cadre', accent: '#8A93A6' },
  rare: { frame: 'staff/rare-cadre', accent: '#C08A4E' },
  epique: { frame: 'staff/epique-cadre', accent: '#4DA3FF' },
  mythique: { frame: 'staff/mythique-cadre', accent: '#E5A93C' },
}
export const PARTICIPANT_ACCENT = '#8A93A6'
