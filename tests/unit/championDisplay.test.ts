import { describe, expect, it } from 'vitest'
import { championDisplayName, prettyChampionKey, setChampionNames } from '@/lib/championDisplay'

describe('champion display names', () => {
  it('turns internal ids into readable names before Data Dragon loads', () => {
    expect(prettyChampionKey('LeeSin')).toBe('Lee Sin')
    expect(prettyChampionKey('JarvanIV')).toBe('Jarvan IV')
    expect(prettyChampionKey('MonkeyKing')).toBe('Wukong')
    expect(prettyChampionKey('Kaisa')).toBe("Kai'Sa")
    expect(prettyChampionKey('Ahri')).toBe('Ahri')
  })
  it('prefers the Data Dragon name once loaded, and is empty without an id', () => {
    setChampionNames([{ key: 'Kaisa', name: "Kai'Sa" }, { key: 'Zyra', name: 'Zyra' }])
    expect(championDisplayName('Kaisa')).toBe("Kai'Sa")
    expect(championDisplayName(null)).toBe('')
  })
})
