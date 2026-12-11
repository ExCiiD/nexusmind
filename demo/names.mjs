/**
 * Site demo (docs/contracts/site-demo.md § 2): the harness samples carry real names (the publisher's Riot ID,
 * real teams, real players). The demo build rewrites them in the source of every mock module (vite plugin in
 * vite.config.ts), and check-bundle.mjs refuses a build that still prints one.
 *
 * Longest first: « Aegis Academy » before « Aegis ».
 */
export const REPLACEMENTS = [
  ['ExCiiD#AIGRI', 'Sora#DEMO'],
  ['ExCiiD', 'Sora'],
  ['AIGRI', 'DEMO'],
  ['Karmine Academy', 'Nébuleuse Academy'],
  ['karmine academy', 'nébuleuse academy'],
  ['Karmine', 'Nébuleuse'],
  ['KCorp Blue Stars', 'Marée Haute'],
  ['KCorp', 'Marée'],
  ['Solary Academy', 'Brasier Academy'],
  ['Solary', 'Brasier'],
  ['Aegis Academy', 'Orée Academy'],
  ['Aegis Gaming', 'Orée Gaming'],
  ['Aegis', 'Orée'],
  ['Open Tour', 'Coupe Démo'],
  ['Faker2', 'Pixel2'],
  ['Njörd', 'Fjell'],
  ['Njord', 'Fjell'],
  ['AYURA', 'ILYRA'],
  ['Ayura', 'Ilyra'],
  ['Topinambour', 'Panais'],
  ['Legacy', 'Lierre'],
  ['Saken', 'Sarn'],
  ['Ascend Esport', 'Lucioles'],
  ['ascend-esport', 'lucioles'],
  // ids and keys in lower case
  ['exciid', 'sora'],
  ['karmine', 'nebuleuse'],
  ['kcorp', 'maree'],
  ['solary', 'brasier'],
  ['aegis', 'oree'],
  ['AEGIS', 'OREE'],
  ['_SLY_', '_BRA_'],
  ['_KCA_', '_NEB_'],
  ['njord', 'fjell'],
  ['ayura', 'ilyra'],
]

/**
 * What the app itself prints, the same in the desktop build: the publisher named in the legal texts (src/legal) and
 * the Riot ID field's placeholder (i18n). Not demo data.
 */
export const ALLOWED = [/(édité|publiée?|published) par ExCiiD|published by ExCiiD/g, /gameNamePlaceholder:"Faker"/g, /placeholder:"Faker"/g]

/** Names that must never reach the demo bundle (case-insensitive, whole words), outside ALLOWED. */
export const DENYLIST = ['ExCiiD', 'AIGRI', 'Karmine', 'KCorp', 'Solary', 'Aegis', 'Open Tour', 'Faker', 'Njord', 'Njörd', 'Ayura', 'Topinambour', 'Saken']

/** Every Riot ID in a sample becomes Name#DEMO (no tag of a real account), also inside op.gg links. */
const RIOT_ID = /([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 ]{0,22})#([A-Za-z0-9]{3,5})(?![A-Za-z0-9])/g
const RIOT_ID_URL = /%23[A-Za-z0-9]{3,5}(?![A-Za-z0-9])/g

export function rewriteNames(code) {
  let out = code
  for (const [from, to] of REPLACEMENTS) out = out.split(from).join(to)
  // A colour (« '#D4A24C' », « bg-[#F3DE8C] ») never has a letter or digit right before its #, so it is left alone.
  return out.replace(RIOT_ID, (_m, name) => `${name}#DEMO`).replace(RIOT_ID_URL, '%23DEMO')
}
