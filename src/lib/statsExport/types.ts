/**
 * Export des stats (DECISIONS 12/12, notes/export-stats/README.md): what a stats screen hands to the one export system.
 * Pure types: a screen builds an ExportSource from the data it ALREADY shows (no extra call, same rights as the screen),
 * and the shared code turns it into a card (PNG), a PDF report, or raw data (CSV, JSON, TSV) and lone charts (SVG/PNG)
 * for the analysts who make their own visuals.
 */
export type ExportLang = 'fr' | 'en'

/**
 * The screens that may export. A closed list on purpose (rule 2: no draft preparation in an export): Draft Prep, the
 * answers, the comps and the opponent dossiers have no id here, so no source can be built for them.
 */
export const EXPORT_SCREENS = ['collective', 'personal', 'progress', 'weeklyReport', 'history', 'sessionSheet', 'followup', 'teamSessions', 'draftStats', 'trials'] as const
export type ExportScreen = typeof EXPORT_SCREENS[number]

export type CellKind = 'text' | 'int' | 'num1' | 'num2' | 'pct' | 'date' | 'duration' | 'bool'
export type Cell = string | number | boolean | null

export interface Column {
  key: string
  label: string
  kind: CellKind
  /** An opponent's name (team or Riot ID): hidden in a public image unless the person ticks « Pseudos adverses ». */
  opponent?: boolean
}

/** One table of raw rows at one grain (« une ligne par partie », « une ligne par joueur »…). */
export interface Dataset {
  id: string
  label: string
  /** What one row is, said to the person (« Une ligne par partie »). */
  grain: string
  columns: Column[]
  rows: Array<Record<string, Cell>>
}

export interface Kpi {
  label: string
  value: string
  sub?: string
  /** Signed text (« +0,6 ») and its direction; null without a value before. */
  delta?: { text: string; up: boolean } | null
}

/** A sober bar series (week by week, by source…): no curve. */
export interface BarSeries {
  id: string
  title: string
  /** The axis starts here (said under the chart when it is not 0). */
  min?: number
  max?: number
  points: Array<{ label: string; value: number | null; text?: string; note?: string }>
  /** The last bar in gold (« cette semaine »). */
  highlightLast?: boolean
  caption?: string
}

/** One postable block, already laid out by the card renderer (square or landscape). */
export interface CardSpec {
  id: string
  /** Shown in the block picker. */
  label: string
  kicker: string
  title: string
  titleSub?: string
  /** Team tag (« AE ») or role icon key (« jungle »). */
  tag?: string
  role?: string
  hero?: { value: string; label: string; sub?: string; delta?: { text: string; up: boolean } | null }
  /** Up to 4. The person may pick which ones (DECISIONS 12/12 « pas un préfait uniquement »). */
  kpis?: Kpi[]
  table?: { columns: string[]; rows: Array<{ name: string; sub?: string; role?: string; cells: string[]; best?: number[]; opponent?: boolean }> }
  bars?: BarSeries
  /** Win / loss strip, in order. */
  strip?: boolean[]
  /** Champion squares: key (DDragon id) and a line under the name. */
  champions?: Array<{ key: string; name: string; line: string }>
  foot?: string
}

export interface ExportSource {
  screen: ExportScreen
  /** File names and the PDF title. */
  title: string
  subtitle?: string
  subject: { kind: 'player' | 'team'; name: string; tag?: string }
  period: string
  filters: Array<{ label: string; value: string }>
  kpis: Kpi[]
  /** The first one is the screen's own table (the default CSV). */
  datasets: Dataset[]
  charts: BarSeries[]
  cards: CardSpec[]
  /** Text the caption builder may use (« 54 % de victoires sur 63 parties »). */
  captionFacts?: string[]
  /** Who exports (« Coach », a display name), printed on the PDF. */
  exportedBy?: string
}
