// 10/12 (DECISIONS: « Aide et tutoriel à refaire » — « les images sont trop zoomées et ce n'est pas très informatif »):
// one fiche per sidebar page. Each fiche shows the whole page as the app draws it at 1440 × 900 (captures and zone
// rectangles from .harness/_helpshots.mjs), numbered markers on its key zones, and short texts: what the page is for,
// what each zone does, what else it can do (hidden options, shortcuts), where it leads, and what changes with the role.
// Texts: help.pages.<key> (title, purpose, can[], roles[]) and help.shots.<shot>.zones[] ({ t, d }), same order as the
// zones in helpZones.json.
import {
  LayoutDashboard, ListTodo, ScrollText, Swords, Film, FileSearch, ClipboardList, TrendingUp, AlertTriangle, FolderInput,
  Shield, Briefcase, GraduationCap, Users, History as HistoryIcon, ShieldAlert, CalendarDays, UserCircle, Settings, HelpCircle,
  UserPlus,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import ZONES from './helpZones.json'

export type ShotName =
  | 'dashboard' | 'plan' | 'bilan' | 'matchups' | 'session' | 'record' | 'player' | 'review' | 'history' | 'stats'
  | 'mistakes' | 'external' | 'team-space' | 'management' | 'coaching' | 'team' | 'team-sessions' | 'team-lab'
  | 'planning' | 'join' | 'profile' | 'settings' | 'help'

/** A zone and its badge centre (bx, by), all in % of the capture; badge spots are picked on empty pixels by .harness/_helpbadges.mjs. */
export interface Zone { x: number; y: number; w: number; h: number; bx?: number; by?: number }

/** The capture's size (css px of the main column at 1440 × 900): the frame keeps this ratio, never zoomed nor cropped. */
export const SHOT_W = 1208
export const SHOT_H = 864

export function zonesOf(shot: ShotName): Zone[] {
  return ((ZONES as Record<string, Zone[]>)[shot] ?? []).filter((z) => z.w > 0 && z.h > 0)
}

export type HelpSection = 'practice' | 'analysis' | 'team' | 'account'

export interface HelpFiche {
  key: string
  section: HelpSection
  icon: LucideIcon
  /** The page « Essayer » opens. */
  to: string
  /** One capture per view of the page (several when the page has two faces, e.g. the list and the player). */
  shots: ShotName[]
  /** Fiches this page leads to (keys). */
  links: string[]
}

export const FICHES: HelpFiche[] = [
  { key: 'dashboard', section: 'practice', icon: LayoutDashboard, to: '/', shots: ['dashboard'], links: ['review', 'stats', 'session', 'planning', 'mistakes'] },
  { key: 'plan', section: 'practice', icon: ListTodo, to: '/plan', shots: ['plan', 'bilan'], links: ['session', 'profile', 'coaching'] },
  { key: 'matchups', section: 'practice', icon: ScrollText, to: '/matchups', shots: ['matchups'], links: ['record', 'review'] },
  { key: 'session', section: 'practice', icon: Swords, to: '/session', shots: ['session'], links: ['plan', 'review', 'history'] },
  { key: 'record', section: 'practice', icon: Film, to: '/record', shots: ['record', 'player'], links: ['review', 'matchups', 'settings'] },
  { key: 'review', section: 'analysis', icon: FileSearch, to: '/review?tab=review', shots: ['review'], links: ['record', 'coaching', 'mistakes'] },
  { key: 'history', section: 'analysis', icon: ClipboardList, to: '/history', shots: ['history'], links: ['review', 'stats', 'teamSessions'] },
  { key: 'stats', section: 'analysis', icon: TrendingUp, to: '/stats', shots: ['stats'], links: ['plan', 'history', 'mistakes'] },
  { key: 'mistakes', section: 'analysis', icon: AlertTriangle, to: '/stats/mistakes', shots: ['mistakes'], links: ['record', 'plan', 'teamLab'] },
  { key: 'external', section: 'analysis', icon: FolderInput, to: '/external', shots: ['external'], links: ['teamStats', 'coaching'] },
  { key: 'lobby', section: 'team', icon: Shield, to: '/team-space', shots: ['team-space'], links: ['planning', 'profile', 'management'] },
  { key: 'management', section: 'team', icon: Briefcase, to: '/management', shots: ['management'], links: ['planning', 'coaching', 'lobby'] },
  { key: 'coaching', section: 'team', icon: GraduationCap, to: '/coaching', shots: ['coaching'], links: ['review', 'planning', 'teamStats'] },
  { key: 'teamStats', section: 'team', icon: Users, to: '/team', shots: ['team'], links: ['teamSessions', 'teamLab', 'external'] },
  { key: 'teamSessions', section: 'team', icon: HistoryIcon, to: '/team-sessions', shots: ['team-sessions'], links: ['planning', 'teamStats', 'record'] },
  { key: 'teamLab', section: 'team', icon: ShieldAlert, to: '/team-lab', shots: ['team-lab'], links: ['mistakes', 'record', 'teamStats'] },
  { key: 'planning', section: 'team', icon: CalendarDays, to: '/planning', shots: ['planning'], links: ['teamSessions', 'management', 'lobby'] },
  { key: 'join', section: 'team', icon: UserPlus, to: '/team', shots: ['join'], links: ['settings', 'lobby'] },
  { key: 'profile', section: 'account', icon: UserCircle, to: '/profile', shots: ['profile'], links: ['plan', 'lobby'] },
  { key: 'settings', section: 'account', icon: Settings, to: '/settings', shots: ['settings'], links: ['record', 'profile'] },
  { key: 'help', section: 'account', icon: HelpCircle, to: '/help', shots: ['help'], links: ['dashboard'] },
]

export const SECTIONS: HelpSection[] = ['practice', 'analysis', 'team', 'account']

/** The progression cycle: each step happens on a page, shown with its annotated capture. */
export const CYCLE: Array<{ key: string; icon: LucideIcon; to: string; shot: ShotName; fiche: string }> = [
  { key: 'bilan', icon: ListTodo, to: '/plan/bilan', shot: 'bilan', fiche: 'plan' },
  { key: 'session', icon: Swords, to: '/session', shot: 'session', fiche: 'session' },
  { key: 'record', icon: Film, to: '/record', shot: 'player', fiche: 'record' },
  { key: 'review', icon: FileSearch, to: '/review?tab=review', shot: 'review', fiche: 'review' },
  { key: 'stats', icon: TrendingUp, to: '/stats', shot: 'stats', fiche: 'stats' },
]
