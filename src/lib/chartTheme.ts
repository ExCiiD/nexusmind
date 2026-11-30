/**
 * Chart colours are the theme's own (themes v3, B-2 of the final review): every series, axis and tooltip reads a token that
 * the derivation checks for contrast on each theme, light ones included. Never a fixed hex in a chart.
 * R11: at most 4 coloured series; the others fall back to a quiet grey.
 */
export const SERIES_TOKENS = ['var(--series-gold)', 'var(--series-teal)', 'var(--series-violet)', 'var(--series-rose)'] as const
export const SERIES_REST = 'var(--field)'

/** The colour of the i-th series (0-based): the first four coloured, the rest grey. */
export const seriesColor = (i: number): string => (i >= 0 && i < SERIES_TOKENS.length ? SERIES_TOKENS[i] : SERIES_REST)
/** The colour of `key` among the selected series, in selection order. */
export const seriesColorIn = (selected: readonly string[], key: string): string => seriesColor(selected.indexOf(key))

export const CHART_AXIS_TICK = { fill: 'var(--text-low)', fontSize: 11 } as const
export const CHART_GRID = 'var(--rule)'
export const CHART_TOOLTIP = { backgroundColor: 'var(--surface)', border: '1px solid var(--rule-strong)', borderRadius: 6, color: 'var(--text)' } as const
