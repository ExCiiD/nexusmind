/**
 * Drafter lot 11 (SPEC_DRAFTER_11-12.md, 6.8): Draft Sim › Préparation, shared types and the window.api contract.
 * A preparation is the meeting with one opponent: its plans (scenarios), the row « Menaces de <adversaire> », the plan
 * switch, and whether it counts in the draft room (« Actif en salle »). Answers and synergies are never stored here: they
 * come from the team library (draft_answers, lot 7).
 *
 * The plans keep the database's jsonb shape (our_picks, their_bans, scenario_id…) so that what the app writes is what
 * the validators of 20261217000000_draft_preps.sql check, without a mapping layer.
 * Pure: no Supabase, no React. The logic (simulation steps, room matching, plan switch) is in draftPrepCore.ts.
 */

export type PrepLane = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT'
export type PrepSide = 'blue' | 'red' | 'any'
export type PrepMode = 'simulation' | 'free'
export type PrepTeam = 'us' | 'them'
export type PrepKind = 'ban' | 'pick'
export type PrepFreeList = 'our_picks' | 'their_picks' | 'our_bans' | 'their_bans'

export const PREP_LANES: readonly PrepLane[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
export const MAX_PLANS = 8
export const MAX_THREATS = 10
export const MAX_SWITCH_CASES = 8
export const MAX_OPEN_SUGGESTIONS = 10
export const PLAN_NAME_MAX = 60
export const PLAN_NOTE_MAX = 200
export const PREP_NAME_MAX = 80
/** Data Dragon id, the pattern of the database validators. */
export const CHAMPION_KEY = /^[A-Za-z0-9]{1,32}$/

/** One of the 20 steps of DRAFT_SEQUENCE, from our point of view. */
export interface PrepAction { step: number; kind: PrepKind; team: PrepTeam; champion: string | null }
export interface PrepPickSlot { champion: string; lane?: PrepLane | null }

export interface PrepScenario {
  id: string
  name: string
  note?: string | null
  side: PrepSide
  mode: PrepMode
  /** Simulation: always 20 steps. */
  actions?: PrepAction[]
  /** Free draft: 5 slots at most each, a slot may be null. */
  our_picks?: (PrepPickSlot | null)[]
  their_picks?: (PrepPickSlot | null)[]
  our_bans?: (string | null)[]
  their_bans?: (string | null)[]
}

export interface PrepThreat { champion: string; role?: PrepLane | null; priority: 1 | 2 | 3; note?: string | null }

/** « À son pick <index>, selon ce que <adversaire> choisit : <champion> → plan, …, autre → plan ». */
export interface PrepSwitch {
  at: { team: 'them'; kind: 'pick'; index: number }
  cases: { champion: string; scenario_id: string }[]
  otherwise?: string | null
}

export interface DraftPrep {
  id: string
  groupId: string
  name: string
  note: string | null
  position: number
  opponentKey: string | null
  opponentName: string | null
  eventId: string | null
  active: boolean
  threats: PrepThreat[]
  scenarios: PrepScenario[]
  switch: PrepSwitch | null
  /** Copied once from an old team_drafts row (shown « Ancienne draft »). */
  legacy: boolean
  updatedBy: string | null
  updatedAt: string
  createdAt: string
}

/** What the staff writes (insert or update). */
export interface DraftPrepInput {
  name: string
  note: string | null
  opponentKey: string | null
  opponentName: string | null
  eventId: string | null
  active: boolean
  threats: PrepThreat[]
  scenarios: PrepScenario[]
  switch: PrepSwitch | null
}

export type PrepPickTarget = { scenario_id: string; step: number } | { scenario_id: string; list: PrepFreeList; index: number }
export type PrepSuggestionInput =
  | { kind: 'pick'; payload: PrepPickTarget & { champion: string } }
  | { kind: 'scenario'; payload: { scenario: PrepScenario } }
  | { kind: 'threat'; payload: PrepThreat }
export type PrepSuggestion = PrepSuggestionInput & { id: string; groupId: string; prepId: string; createdBy: string; createdAt: string }

/** A calendar event a preparation can be tied to (scrims and tournaments of the group). */
export interface PrepEventOption { id: string; kind: string; title: string; startsAt: string; opponentName: string | null }


export interface DraftPrepApi {
  /** Every preparation of the group, most recently changed first. */
  draftPrepList: (groupId: string) => Promise<DraftPrep[]>
  /** Staff. */
  draftPrepCreate: (groupId: string, input: DraftPrepInput) => Promise<DraftPrep>
  /** Staff. `expectedUpdatedAt`: refused with CONFLICT when someone saved in between. */
  draftPrepUpdate: (id: string, input: DraftPrepInput, expectedUpdatedAt: string) => Promise<DraftPrep>
  /** Staff: « Actif en salle ». */
  draftPrepSetActive: (id: string, active: boolean) => Promise<DraftPrep>
  /** Staff. */
  draftPrepDelete: (id: string) => Promise<void>
  draftPrepSuggestions: (groupId: string) => Promise<PrepSuggestion[]>
  /** Any member: proposes (shown greyed until the staff keeps it). */
  draftPrepSuggest: (groupId: string, prepId: string, input: PrepSuggestionInput) => Promise<PrepSuggestion>
  /** Staff: keep (RPC keep_prep_suggestion), returns the preparation as it now is. */
  draftPrepKeepSuggestion: (id: string) => Promise<DraftPrep>
  /** Staff refuses, or the author withdraws. */
  draftPrepDropSuggestion: (id: string) => Promise<void>
  /** Scrims and tournaments of the group from 7 days ago on. */
  draftPrepEvents: (groupId: string) => Promise<PrepEventOption[]>
}

// ── Rows ─────────────────────────────────────────────────────────────────

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

export function rowToPrep(r: Record<string, any>): DraftPrep {
  return {
    id: r.id, groupId: r.group_id, name: r.name, note: r.note ?? null, position: r.position ?? 0,
    opponentKey: r.opponent_key ?? null, opponentName: r.opponent_name ?? null, eventId: r.event_id ?? null,
    active: !!r.active, threats: arr<PrepThreat>(r.threats), scenarios: arr<PrepScenario>(r.scenarios),
    switch: r.switch && typeof r.switch === 'object' ? (r.switch as PrepSwitch) : null,
    legacy: !!r.legacy_draft_id, updatedBy: r.updated_by ?? null, updatedAt: r.updated_at, createdAt: r.created_at,
  }
}

export function prepToRow(input: DraftPrepInput): Record<string, unknown> {
  return {
    name: input.name.trim(), note: input.note?.trim() || null,
    opponent_key: input.opponentKey, opponent_name: input.opponentName?.trim() || null, event_id: input.eventId,
    active: input.active, threats: input.threats, scenarios: input.scenarios, switch: input.switch,
  }
}

export function rowToSuggestion(r: Record<string, any>): PrepSuggestion {
  return { id: r.id, groupId: r.group_id, prepId: r.prep_id, kind: r.kind, payload: r.payload, createdBy: r.created_by, createdAt: r.created_at } as PrepSuggestion
}

export function prepInputOf(p: DraftPrep): DraftPrepInput {
  return { name: p.name, note: p.note, opponentKey: p.opponentKey, opponentName: p.opponentName, eventId: p.eventId, active: p.active, threats: p.threats, scenarios: p.scenarios, switch: p.switch }
}

/**
 * Pick labels by side (decision 11/12): B1…B5 on the blue side, R1…R5 on the red side, by pick order of that side. A
 * plan on side `any` reads as blue for us.
 */
export function pickLabel(side: 'blue' | 'red', index: number): string {
  return `${side === 'red' ? 'R' : 'B'}${index + 1}`
}
