const path = require('node:path')
const test = require('node:test')
const assert = require('node:assert/strict')

const { clearModule, stubModule } = require('./helpers/module.js')

const ROOT = path.resolve(__dirname, '..')
const REQUEST_MODULE = path.join(ROOT, 'services/request.js')
const translation = require('../utils/machine-translation.js')

let pages = []
let sent = []
let headers = {}
let answer = null

function setup() {
  pages = [
    {
      route: 'pages/news/news',
      reloads: 0,
      reloadContent() {
        this.reloads += 1
      }
    }
  ]
  sent = []
  headers = { 'x-machine-translated': 'true' }
  answer = (options) =>
    options.success({ statusCode: 200, header: headers, data: { success: true, data: [] } })
  global.getCurrentPages = () => pages
  global.getApp = () => ({ globalData: { locale: 'en' } })
  global.wx = {
    getDeviceInfo: () => ({ deviceId: 'test-device-id' }),
    getStorageSync: () => '',
    setStorageSync: () => {},
    request: (options) => {
      sent.push(options.header['Accept-Language'])
      answer(options)
    }
  }
  stubModule(path.join(ROOT, 'config/index.js'), {
    resourceDomain: 'https://test.example.com/',
    requestTimeout: 5000
  })
  stubModule(path.join(ROOT, 'services/auth.js'), {
    getSessionToken: () => '',
    buildAuthHeader: () => ({})
  })
  stubModule(path.join(ROOT, 'services/data-source.js'), { isMockMode: () => false })
  clearModule(REQUEST_MODULE)
  return require(REQUEST_MODULE).request
}

test('only a response that says so marks its page as machine translated', async () => {
  const request = setup()
  headers = {}
  await request({ url: '/api/information/news/1' })
  assert.equal(translation.stateOf(pages[0]).translated, false)
  headers = { 'X-Machine-Translated': 'true' }
  await request({ url: '/api/information/news/1' })
  assert.equal(translation.stateOf(pages[0]).translated, true)
  pages.push({ route: 'pages/settings/settings' })
  assert.equal(translation.stateOf(pages[1]).translated, false)
})

test('the switch loads the page in the original and back; writes keep the language', async () => {
  const request = setup()
  const page = pages[0]
  translation.toggleOriginal(page)
  assert.equal(page.reloads, 1)
  await request({ url: '/api/information/news/1' })
  await request({ url: '/api/card/query', method: 'POST', readsContent: true })
  await request({ url: '/api/information/message/1/read', method: 'POST' })
  translation.toggleOriginal(page)
  await request({ url: '/api/information/news/1' })
  assert.deepEqual(sent, ['zh-CN', 'zh-CN', 'en', 'en'])
})

test('an answer counts for the page that asked, and not after the switch', async () => {
  setup()
  const first = pages[0]
  const scope = translation.beginRequest()
  pages.push({ route: 'pages/newsDetail/newsDetail' })
  translation.noteResponse(scope, headers)
  assert.equal(translation.stateOf(first).translated, true)
  assert.equal(translation.stateOf(pages[1]).translated, false)

  const second = setup() && pages[0]
  const early = translation.beginRequest()
  translation.toggleOriginal(second)
  translation.noteResponse(early, headers)
  assert.equal(translation.stateOf(second).translated, false)
})

test('a failed switch goes back to what the page still shows', async () => {
  const request = setup()
  const url = '/api/information/news/1'
  const state = translation.stateOf(pages[0])
  await request({ url })
  const succeed = answer

  translation.toggleOriginal(pages[0])
  answer = (options) => options.fail()
  await assert.rejects(request({ url }))
  assert.equal(state.original, false)

  translation.toggleOriginal(pages[0])
  answer = (options) =>
    options.success({ statusCode: 200, header: {}, data: { success: false, message: 'x' } })
  await request({ url }).catch(() => {})
  assert.equal(state.original, false)

  translation.toggleOriginal(pages[0])
  answer = (options) => options.fail()
  await assert.rejects(request({ url: '/api/other' }))
  assert.equal(state.original, true)
  answer = succeed
  headers = {}
  await request({ url })
  answer = (options) => options.fail()
  await assert.rejects(request({ url }))
  assert.equal(state.original, true)
})

test('when a switched page is refreshed at once, only the newer load decides', async () => {
  const request = setup()
  const url = '/api/information/news/1'
  const state = translation.stateOf(pages[0])
  await request({ url })
  const waiting = []
  answer = (options) => waiting.push(options)
  const succeed = (options) =>
    options.success({ statusCode: 200, header: {}, data: { success: true, data: [] } })

  translation.toggleOriginal(pages[0])
  let loads = [request({ url }), request({ url })]
  waiting[0].fail()
  await assert.rejects(loads[0])
  succeed(waiting[1])
  await loads[1]
  assert.equal(state.original, true)

  waiting.length = 0
  translation.toggleOriginal(pages[0])
  loads = [request({ url }), request({ url })]
  succeed(waiting[0])
  await loads[0]
  waiting[1].fail()
  await assert.rejects(loads[1])
  assert.equal(state.original, true)
})

test('a switched page keeps its language when the reader leaves before the request', async () => {
  const request = setup()
  await request({ url: '/api/information/news/1' })
  translation.toggleOriginal(pages[0])
  pages.push({ route: 'pages/settings/settings' })
  sent = []
  await request({ url: '/api/information/news/1' })
  await request({ url: '/api/other' })
  assert.deepEqual(sent, ['zh-CN', 'en'])
})

test('a new language clears the state of pages that stay alive', async () => {
  const request = setup()
  await request({ url: '/api/information/news/1' })
  translation.toggleOriginal(pages[0])
  translation.resetAll()
  assert.equal(translation.stateOf(pages[0]).translated, false)
  assert.equal(translation.stateOf(pages[0]).original, false)
})

test('the switch uses the named method, then reloadContent, then the retry', () => {
  setup()
  const calls = []
  const page = {
    loadEditorialSummary: () => calls.push('named'),
    retryLoad: () => calls.push('retry')
  }
  translation.toggleOriginal(page, 'loadEditorialSummary')
  translation.toggleOriginal(page, '')
  page.reloadContent = () => calls.push('reload')
  translation.toggleOriginal(page, '')
  assert.deepEqual(calls, ['named', 'retry', 'reload'])

  const plain = {}
  translation.toggleOriginal(plain, '')
  assert.equal(translation.stateOf(plain).original, false)
})
