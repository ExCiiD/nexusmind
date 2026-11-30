/**
 * Site demo, before any app module: the language comes from the page that opened the demo (?lang=fr|en), so the
 * app's language detector (src/i18n/config.ts, localStorage `nexusmind_lang`) starts on it.
 */
const asked = new URLSearchParams(location.search).get('lang')
export const DEMO_LANG: 'fr' | 'en' = asked === 'en' || asked === 'fr' ? asked : navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en'
try { localStorage.setItem('nexusmind_lang', DEMO_LANG) } catch { /* storage blocked: the detector falls back on the browser */ }
document.documentElement.lang = DEMO_LANG
