/**
 * Champion display names (« Lee Sin », « Jarvan IV », « Kai'Sa », « Wukong »): the one place screens turn Riot's
 * internal id (`LeeSin`, `JarvanIV`, `MonkeyKing`) into what the player knows. Names come from Data Dragon once
 * loaded (useAllChampions fills this map); before that, or for an id it does not know, a readable guess is used.
 */
const names = new Map<string, string>()

/** Called with the Data Dragon list when it loads. */
export function setChampionNames(list: ReadonlyArray<{ key: string; name: string }>): void {
  for (const c of list) names.set(c.key, c.name)
}

const SPECIAL: Record<string, string> = {
  MonkeyKing: 'Wukong', Kaisa: "Kai'Sa", Khazix: "Kha'Zix", Chogath: "Cho'Gath", Velkoz: "Vel'Koz", Reksai: "Rek'Sai",
  KogMaw: "Kog'Maw", Belveth: "Bel'Veth", KSante: "K'Sante", Leblanc: 'LeBlanc', DrMundo: 'Dr. Mundo', FiddleSticks: 'Fiddlesticks',
  Nunu: 'Nunu & Willump', RenataGlasc: 'Renata Glasc', JarvanIV: 'Jarvan IV',
}

/** A readable name from the id alone: a space before each capital (« LeeSin » → « Lee Sin »), the known exceptions fixed. */
export function prettyChampionKey(key: string): string {
  return SPECIAL[key] ?? key.replace(/([a-z])([A-Z])/g, '$1 $2')
}

/** The display name for a Data Dragon id, or an empty string for no id. */
export function championDisplayName(key: string | null | undefined): string {
  if (!key) return ''
  return names.get(key) ?? prettyChampionKey(key)
}
