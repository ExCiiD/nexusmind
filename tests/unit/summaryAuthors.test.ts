import { describe, expect, it } from 'vitest'
import { listTeamSummaryAuthors } from '@/lib/analystCore'

// A minimal Supabase client: from(table).select(cols).eq(col, v) resolves to { data, error }.
const sbOf = (result: { data: unknown; error: unknown }) => ({ from: () => ({ select: () => ({ eq: async () => result }) }) }) as never

describe('listTeamSummaryAuthors (migration 20261203150000)', () => {
  it('maps the author and the source of each game', async () => {
    const rows = await listTeamSummaryAuthors(sbOf({ data: [
      { id: 'g1', timeline_summary_by: 'u1', positions: 'minimap' },
      { id: 'g2', timeline_summary_by: null, positions: 'timeline' },
      { id: 'g3', timeline_summary_by: null, positions: null },
    ], error: null }), 's1')
    expect(rows).toEqual([
      { gameId: 'g1', by: 'u1', source: 'minimap' }, { gameId: 'g2', by: null, source: 'timeline' }, { gameId: 'g3', by: null, source: null },
    ])
  })
  it('null while the column does not exist (the staff block stays hidden)', async () => {
    expect(await listTeamSummaryAuthors(sbOf({ data: null, error: { code: '42703', message: 'column team_session_games.timeline_summary_by does not exist' } }), 's1')).toBeNull()
  })
})
