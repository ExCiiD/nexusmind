/**
 * Riot lanes as the app says them (refonte v2 lot 3, review v2 V-16): « Mid », never MIDDLE; « ADC », never BOTTOM;
 * « Support », never UTILITY. One table for every screen that shows a raw Riot position.
 */
const LANE: Record<string, string> = { TOP: 'Top', JUNGLE: 'Jungle', MIDDLE: 'Mid', MID: 'Mid', BOTTOM: 'ADC', BOT: 'ADC', ADC: 'ADC', UTILITY: 'Support', SUPPORT: 'Support' }

export const laneLabel = (role: string | null | undefined): string | null => (role ? LANE[role.toUpperCase()] ?? role : null)
