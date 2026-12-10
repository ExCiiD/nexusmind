/* global chrome, window */
/**
 * Ascend — import de bracket (DECISIONS 06/12/2026 « Import de brackets sans payer »).
 * Runs only when the staff clicks the toolbar button (activeTab: the click grants this tab, nothing else, for that
 * moment). It injects reader.js into the tab, which reads the bracket shown and returns an ascend:// link; the tab is
 * pointed at that link, so the browser asks to open Ascend. No network call, no storage, no other permission.
 */
const t = (key) => chrome.i18n.getMessage(key) || key
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || typeof tab.id !== 'number') return
  const say = (message) => chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (m) => { window.alert(m) }, args: [message] }).catch(() => {})
  if (!/^https:\/\//.test(tab.url || '')) { await say(t('needHttps')); return }
  let result
  try {
    const [first] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['reader.js'] })
    result = first && first.result
  } catch {
    await say(t('cannotRead'))
    return
  }
  if (!result || !result.ok) {
    await say(t(result && result.reason === 'too_large' ? 'tooLarge' : 'noBracket'))
    return
  }
  // Only our own scheme is ever opened.
  if (typeof result.link !== 'string' || !result.link.startsWith('ascend://bracket-import?d=')) return
  await chrome.tabs.update(tab.id, { url: result.link })
})
