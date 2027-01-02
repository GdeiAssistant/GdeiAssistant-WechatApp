// Which pages show machine translated text, and which of them the reader switched to the original.
// The state lives on the page instance: going back to a page finds it unchanged.
const STATE_KEY = '__translation'
const listeners = []
// Tab pages stay alive outside the page stack, so a new language is noticed by number.
let epoch = 0

function currentPage() {
  if (typeof getCurrentPages !== 'function') return null
  const pages = getCurrentPages()
  return pages[pages.length - 1] || null
}

function stateOf(page) {
  const fresh = { translated: false, original: false, view: 0, epoch: epoch }
  if (!page) return fresh
  if (!page[STATE_KEY] || page[STATE_KEY].epoch !== epoch) page[STATE_KEY] = fresh
  return page[STATE_KEY]
}

function notify(page) {
  listeners.slice().forEach(function (listener) {
    listener(page)
  })
}

/** Remembers the page a request belongs to; its answer may arrive when another page is open. */
function beginRequest() {
  const page = currentPage()
  return { page: page, view: stateOf(page).view, epoch: epoch }
}

/** The original is what Simplified Chinese gets. Writes keep messages in the user's language. */
function languageFor(scope, locale, readsContent) {
  return readsContent && stateOf(scope.page).original ? 'zh-CN' : locale
}

function noteResponse(scope, headers) {
  const name = Object.keys(headers || {}).find(function (key) {
    return key.toLowerCase() === 'x-machine-translated'
  })
  const state = stateOf(scope.page)
  if (!name || headers[name] !== 'true' || state.translated) return
  if (state.view !== scope.view || epoch !== scope.epoch) return
  state.translated = true
  notify(scope.page)
}

/** `reload` names the page method that fetches the texts again; most pages can use their retry. */
function toggleOriginal(page, reload) {
  const method = [reload, 'reloadContent', 'retryLoad'].find(function (name) {
    return name && page && typeof page[name] === 'function'
  })
  if (!method) return
  const state = stateOf(page)
  state.view += 1
  state.original = !state.original
  notify(page)
  page[method]()
}

/** Another language: what the pages knew about the old one no longer applies. */
function resetAll() {
  epoch += 1
}

function subscribe(listener) {
  listeners.push(listener)
  return function () {
    const index = listeners.indexOf(listener)
    if (index !== -1) listeners.splice(index, 1)
  }
}

module.exports = {
  currentPage,
  stateOf,
  beginRequest,
  languageFor,
  noteResponse,
  toggleOriginal,
  resetAll,
  subscribe
}
