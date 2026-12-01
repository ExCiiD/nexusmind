import { DEFAULT_APPEARANCE, appearanceVars } from '@/lib/appearance'

export const applyAppearanceVarsForTest = (solidColor: string): string => appearanceVars({ ...DEFAULT_APPEARANCE, imageOn: true, mode: 'color', solidColor })['--app-bg-color']
