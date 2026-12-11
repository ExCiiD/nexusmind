// The two link tokens of a new room (SPEC_DRAFTER 5.10). Pure, so it is tested without the Workers runtime.
import type { PresetLinks } from './auth'

/** The tokens made with the event when there are some, else two fresh ones. */
export function roomTokens(preset: PresetLinks | null, draw: () => string): PresetLinks {
  return preset ?? { adverse: draw(), spectator: draw() }
}
