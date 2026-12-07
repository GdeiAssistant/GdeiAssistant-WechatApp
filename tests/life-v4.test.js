const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { setImmediate } = require('node:timers')

const { clearModule, freshRequire, stubModule } = require('./helpers/module.js')

const ROOT = path.resolve(__dirname, '..')
const FEATURES_MODULE = path.join(ROOT, 'constants/features.js')
const FEATURE_CONFIG_MODULE = path.join(ROOT, 'services/feature-config.js')
const DELIVERY_HANDLER_MODULE = path.join(ROOT, 'services/community/module-handlers/delivery.js')
const INDEX_MODULE = path.join(ROOT, 'pages/index/index.js')

// Every destination the pre-redesign home screen opened (SECTION_DEFS members), read from the committed baseline constants.
// Home entry destinations before the three-group redesign (constants/features.js on the
// phase-2a commit). Kept as a fixed list so the check stays meaningful after this change lands.
const BASELINE_HOME_DESTINATIONS = [
  '/pages/grade/grade',
  '/pages/schedule/schedule',
  '/subpackages/campus/cet/cet',
  '/subpackages/campus/graduateExam/graduateExam',
  '/pages/spare/spare',
  '/pages/card/card',
  '/subpackages/campus/evaluate/evaluate',
  '/subpackages/campus/pe/pe',
  '/subpackages/campus/collection/collection',
  '/subpackages/campus/data/data',
  '/pages/news/news',
  '/pages/communityList/communityList?module=marketplace',
  '/pages/communityList/communityList?module=lostandfound',
  '/pages/communityList/communityList?module=secret',
  '/pages/communityList/communityList?module=express',
  '/pages/communityList/communityList?module=topic',
  '/pages/communityList/communityList?module=delivery',
  '/pages/communityList/communityList?module=dating',
  '/pages/communityList/communityList?module=photograph'
]

// Emulates tapping every <navigator> in the home entry lists: resolves its WXML url/open-type
// binding against the page data and records what wx.navigateTo / wx.switchTab would receive.
function tapHomeEntries(page, wxml, wxApi) {
  const opened = []
  wxApi.navigateTo = (opts) => opened.push(opts.url)
  wxApi.switchTab = (opts) => opened.push(opts.url)
  const tags = wxml.match(/<navigator\b[^>]*>/g) || []
  const lists = {
    'group.items': page.data.entrySections.flatMap((section) => section.items),
    extraEntries: page.data.extraEntries
  }
  tags.forEach((tag) => {
    const attr = (name) => {
      const m = tag.match(new RegExp('\\s' + name + '="([^"]*)"'))
      return m ? m[1] : ''
    }
    const forExpr = (attr('wx:for').match(/^\{\{(.+)\}\}$/) || [])[1]
    if (!forExpr || !lists[forExpr]) return
    const itemName = attr('wx:for-item') || 'item'
    const urlMatch = attr('url').match(/^\{\{(\w+)\.(\w+)\}\}$/)
    assert.ok(urlMatch && urlMatch[1] === itemName, `navigator url must bind ${itemName}.*: ${tag}`)
    lists[forExpr].forEach((entry) => {
      const openType = attr('open-type') || 'navigate'
      const url = entry[urlMatch[2]]
      if (openType === 'switchTab') wxApi.switchTab({ url })
      else wxApi.navigateTo({ url })
    })
  })
  return opened
}

function extractDeliveryBranch(wxml, fileName) {
  const openTag = '<block wx:if="{{moduleId === \'delivery\'}}">'
  const start = wxml.indexOf(openTag)
  assert.notEqual(start, -1, `${fileName} missing delivery branch opening tag`)

  const tokenRe = /<block\b[^>]*>|<\/block>/g
  tokenRe.lastIndex = start
  let depth = 0
  let end = -1
  let match = null
  while ((match = tokenRe.exec(wxml)) !== null) {
    if (match[0].startsWith('</block')) {
      depth -= 1
      if (depth === 0) {
        end = match.index + match[0].length
        break
      }
    } else {
      depth += 1
    }
  }
  assert.notEqual(end, -1, `${fileName} has unclosed delivery <block> branch`)

  const deliveryBranch = wxml.slice(start, end)
  const remainder = wxml.slice(end)
  const elseStart = remainder.indexOf('<block wx:else>')
  assert.notEqual(elseStart, -1, `${fileName} missing <block wx:else> branch`)

  return {
    deliveryBranch,
    elseBranch: remainder.slice(elseStart)
  }
}

const HK_COLLOQUIAL_RE = /嘅|唔|咗|搵|睇|吓|邊度|打電話|而家|仲未|返|啦/
const FORMAL_WRITTEN_RE = /查獲|符合條件|之|進行|檢索|查詢|暫無|沒有符合|目前沒有|請檢查/

function assertColloquialCantonese(hkText, twText, label, expectedMarkerRe) {
  assert.notEqual(hkText, twText, `${label}: zh-HK must differ from zh-TW`)
  assert.match(
    hkText,
    expectedMarkerRe || HK_COLLOQUIAL_RE,
    `${label}: zh-HK must use colloquial Cantonese markers, got "${hkText}"`
  )
  assert.doesNotMatch(
    hkText,
    FORMAL_WRITTEN_RE,
    `${label}: zh-HK must not use formal written Chinese, got "${hkText}"`
  )
}

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8')
}

function flush() {
  return new Promise((done) => setImmediate(done))
}

function detectArchStyle(source) {
  const patterns = [
    /border-radius\s*:\s*[^;{}'"]*\b(?:50%|999\d*(?:px|rpx))\s+(?:50%|999\d*(?:px|rpx))\s+0(?:px|rpx|%)?(?:\s+0(?:px|rpx|%)?)?/i,
    /border-top-(?:left|right)-radius\s*:\s*[^;{}'"]*\b(?:50%|999\d*(?:px|rpx))/i,
    /<motif-art\b[^>]*\bname=["']arch["']/i
  ]
  return patterns.some((re) => re.test(source))
}

function setupLocaleRuntime(locale) {
  const storage = { locale: locale || 'zh-CN' }
  global.wx = {
    getStorageSync(key) {
      return storage[key]
    },
    setStorageSync(key, value) {
      storage[key] = value
    },
    getSystemInfoSync() {
      return { language: locale || 'zh-CN' }
    }
  }
  global.getApp = function () {
    return { globalData: { locale: locale || 'zh-CN' } }
  }
  return storage
}

test('all-features defines exactly three ordered groups with exact membership and keeps non-group entries reachable', () => {
  setupLocaleRuntime('zh-CN')
  const features = freshRequire(FEATURES_MODULE)
  const featureConfig = freshRequire(FEATURE_CONFIG_MODULE)

  assert.deepEqual(
    features.SECTION_DEFS.map((section) => section.id),
    ['study', 'life', 'social']
  )

  const sections = features.getFeatureSections()
  assert.equal(sections.length, 3)
  assert.deepEqual(
    sections.map((section) => section.title),
    ['学业', '生活服务', '校园社交']
  )
  assert.deepEqual(sections[0].featureIds, [
    'schedule',
    'grade',
    'cet',
    'graduateExam',
    'pe',
    'evaluate',
    'spare',
    'collection'
  ])
  assert.deepEqual(sections[1].featureIds, [
    'card',
    'data',
    'yellowPage',
    'delivery',
    'marketplace',
    'lostandfound'
  ])
  assert.deepEqual(sections[2].featureIds, ['topic', 'express', 'secret', 'dating', 'photograph'])

  const featureMap = features.getFeatureMap()
  assert.equal(featureMap.schedule.page, '/pages/schedule/schedule')
  assert.equal(featureMap.grade.page, '/pages/grade/grade')
  assert.equal(featureMap.cet.page, '/subpackages/campus/cet/cet')
  assert.equal(featureMap.graduateExam.page, '/subpackages/campus/graduateExam/graduateExam')
  assert.equal(featureMap.pe.page, '/subpackages/campus/pe/pe')
  assert.equal(featureMap.evaluate.page, '/subpackages/campus/evaluate/evaluate')
  assert.equal(featureMap.spare.page, '/pages/spare/spare')
  assert.equal(featureMap.collection.page, '/subpackages/campus/collection/collection')
  assert.equal(featureMap.card.page, '/pages/card/card')
  assert.equal(featureMap.data.page, '/subpackages/campus/data/data')
  assert.equal(featureMap.yellowPage.page, '/subpackages/campus/yellowPage/yellowPage')
  assert.equal(featureMap.yellowPage.title, '黄页')
  assert.equal(featureMap.delivery.page, '/pages/communityList/communityList?module=delivery')
  assert.equal(featureMap.marketplace.page, '/pages/communityList/communityList?module=marketplace')
  assert.equal(
    featureMap.lostandfound.page,
    '/pages/communityList/communityList?module=lostandfound'
  )
  assert.equal(featureMap.topic.page, '/pages/communityList/communityList?module=topic')
  assert.equal(featureMap.express.page, '/pages/communityList/communityList?module=express')
  assert.equal(featureMap.secret.page, '/pages/communityList/communityList?module=secret')
  assert.equal(featureMap.dating.page, '/pages/communityList/communityList?module=dating')
  assert.equal(featureMap.photograph.page, '/pages/communityList/communityList?module=photograph')

  // Extra entry (news) stays reachable and respects visibility config.
  const homeSections = featureConfig.getHomeSections()
  assert.deepEqual(
    homeSections.map((section) => section.id),
    ['study', 'life', 'social']
  )
  const extraFeatures = featureConfig.getExtraFeatures()
  assert.deepEqual(
    extraFeatures.map((item) => item.id),
    ['news']
  )
  assert.equal(extraFeatures[0].page, '/pages/news/news')

  // System actions stay unchanged.
  assert.deepEqual(
    features.getSystemActions().map((action) => action.id),
    ['appearance', 'settings', 'logout']
  )
})

test('home screen keeps every baseline entry destination reachable after the three groups and searchable', () => {
  setupLocaleRuntime('zh-CN')
  global.wx.setNavigationBarTitle = () => {}
  global.wx.navigateTo = () => {}
  global.wx.switchTab = () => {}

  // Ensure real constants, feature-config, checklist and i18n are loaded without stubs.
  clearModule(path.join(ROOT, 'utils/i18n.js'))
  clearModule(path.join(ROOT, 'utils/home-checklist.js'))
  clearModule(FEATURES_MODULE)
  clearModule(FEATURE_CONFIG_MODULE)

  stubModule(path.join(ROOT, 'utils/theme.js'), { applyTheme() {} })
  stubModule(path.join(ROOT, 'utils/tab-bar.js'), { syncTabBar() {} })
  stubModule(path.join(ROOT, 'services/auth.js'), {
    getSessionToken: () => '',
    logout: () => Promise.resolve(),
    clearSession() {}
  })
  stubModule(path.join(ROOT, 'services/data-source.js'), { isMockMode: () => true })
  stubModule(path.join(ROOT, 'services/apis/campus.js'), {
    getCardInfo: () => Promise.resolve({ success: false }),
    getSchedule: () => Promise.resolve({ success: false })
  })
  stubModule(path.join(ROOT, 'services/apis/messages.js'), {
    getUnreadCount: () => Promise.resolve({ success: false }),
    getAnnouncementList: () => Promise.resolve({ success: false })
  })
  stubModule(path.join(ROOT, 'services/apis/social.js'), {
    getUnread: () => Promise.resolve({ success: false })
  })
  stubModule(path.join(ROOT, 'services/social-realtime.js'), { ensureConnected() {} })
  stubModule(path.join(ROOT, 'services/apis/user.js'), {
    getAvatar: () => Promise.resolve({ success: false }),
    getProfile: () => Promise.resolve({ success: false })
  })
  stubModule(path.join(ROOT, 'services/apis/community.js'), {
    getCenter: () => Promise.resolve({ success: false })
  })

  let definition = null
  global.Page = (page) => {
    definition = page
  }
  clearModule(INDEX_MODULE)
  require(INDEX_MODULE)
  assert.ok(definition)

  const page = Object.create(definition)
  page.data = JSON.parse(JSON.stringify(definition.data))
  page.setData = function (patch) {
    Object.assign(this.data, patch)
  }

  page.onLoad()
  page.refreshI18n()
  page.loadHomeSections()

  const visibleGroupItems = page.data.entrySections.flatMap((section) => section.items)
  const allVisibleEntries = visibleGroupItems.concat(page.data.extraEntries)
  const reachableDestinations = new Set(
    tapHomeEntries(page, read('pages/index/index.wxml'), global.wx)
  )

  // Every destination the baseline list opened must still be opened by tapping a home entry.
  const baselineDestinations = BASELINE_HOME_DESTINATIONS
  const missingDestinations = baselineDestinations.filter(
    (dest) => !reachableDestinations.has(dest)
  )
  assert.deepEqual(missingDestinations, [], 'baseline destinations must stay reachable on home')
  assert.ok(
    reachableDestinations.has('/subpackages/campus/yellowPage/yellowPage'),
    'yellowPage destination must be reachable directly on home'
  )

  // Extra section (e.g. 信息中心) must be placed after the three groups in index.wxml.
  const indexWxml = read('pages/index/index.wxml')
  const groupsPos = indexWxml.indexOf('wx:for="{{entrySections}}"')
  const extraPos = indexWxml.indexOf('wx:if="{{extraEntries.length}}"')
  assert.ok(groupsPos !== -1 && extraPos !== -1 && extraPos > groupsPos)

  // Search must find every single reachable entry (both grouped and extra entries).
  allVisibleEntries.forEach((entry) => {
    page.onSearchInput({ detail: { value: entry.title } })
    const foundDestinations = page.data.entrySections
      .flatMap((section) => section.items)
      .concat(page.data.extraEntries)
      .map((item) => item.page)
    assert.equal(page.data.entriesEmpty, false, `search for "${entry.title}" must not be empty`)
    assert.ok(
      foundDestinations.includes(entry.page),
      `search for "${entry.title}" must find ${entry.page}`
    )
  })

  // Searching by description keywords for news/notices, electricity and yellow pages works too.
  ;[
    ['新闻', '/pages/news/news'],
    ['公告', '/pages/news/news'],
    ['电费', '/subpackages/campus/data/data'],
    ['黄页', '/subpackages/campus/yellowPage/yellowPage']
  ].forEach(([keyword, expectedPage]) => {
    page.onSearchInput({ detail: { value: keyword } })
    const foundDestinations = page.data.entrySections
      .flatMap((section) => section.items)
      .concat(page.data.extraEntries)
      .map((item) => item.page)
    assert.equal(page.data.entriesEmpty, false)
    assert.ok(
      foundDestinations.includes(expectedPage),
      `search for "${keyword}" must include ${expectedPage}`
    )
  })
})

// Resolves the element in `wxml` whose text is `innerExpr` (e.g. "{{t.call}}") and returns the
// handler name plus an event built from its data-* attributes, evaluated against `scope`.
function wxmlTap(wxml, innerExpr, scope) {
  const escaped = innerExpr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = wxml.match(new RegExp('<view\\b([^>]*?)>' + escaped + '</view>'))
  assert.ok(match, `wxml has no element with text ${innerExpr}`)
  const attrs = {}
  match[1].replace(/([\w:-]+)="([^"]*)"/g, (all, name, value) => {
    attrs[name] = value
    return all
  })
  const handler = attrs.bindtap || attrs.catchtap
  assert.ok(handler, `element ${innerExpr} has no tap binding`)
  const dataset = {}
  Object.keys(attrs)
    .filter((name) => name.startsWith('data-'))
    .forEach((name) => {
      const key = name.slice(5).replace(/-(\w)/g, (all, c) => c.toUpperCase())
      const expr = attrs[name].match(/^\{\{(\w+)\.(\w+)\}\}$/)
      dataset[key] = expr ? scope[expr[1]][expr[2]] : attrs[name]
    })
  return { handler, event: { currentTarget: { dataset } } }
}

function mountYellowPage({ locale = 'zh-CN', getYellowPage }) {
  setupLocaleRuntime(locale)
  const phoneCalls = []
  const copied = []
  const toasts = []
  const topTips = []
  let definition = null

  const context = {
    Page: (page) => {
      definition = page
    },
    wx: {
      setNavigationBarTitle() {},
      showNavigationBarLoading() {},
      hideNavigationBarLoading() {},
      makePhoneCall(opts) {
        phoneCalls.push(opts.phoneNumber)
      },
      setClipboardData(opts) {
        copied.push(opts.data)
        if (typeof opts.success === 'function') opts.success()
      },
      showToast(opts) {
        toasts.push(opts.title)
      }
    },
    require: (moduleName) => {
      if (moduleName.includes('services/apis/data')) {
        return { getYellowPage }
      }
      if (moduleName.includes('utils/page')) {
        return {
          runWithNavigationLoading: (page, task) => {
            page.setData({ loading: true })
            return Promise.resolve()
              .then(task)
              .finally(() => {
                page.setData({ loading: false })
              })
          },
          showTopTips(page, message) {
            topTips.push(message)
            page.setData({ errorMessage: message })
          }
        }
      }
      if (moduleName.includes('utils/theme')) return { applyTheme() {} }
      if (moduleName.includes('utils/i18n')) return freshRequire(path.join(ROOT, 'utils/i18n.js'))
      return {}
    }
  }

  vm.runInNewContext(read('subpackages/campus/yellowPage/yellowPage.js'), context)
  const page = {
    ...definition,
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch) {
      Object.assign(this.data, patch)
    }
  }

  return { page, phoneCalls, copied, toasts, topTips }
}

test('yellow pages supports search, category filtering, keyword no-results copy, and secondary phone call/copy', async () => {
  const yellowPagePayload = {
    type: [
      { typeCode: 1, typeName: '教务服务' },
      { typeCode: 2, typeName: '后勤服务' }
    ],
    data: [
      {
        typeCode: 1,
        section: '教务处值班室',
        majorPhone: '020-00000001',
        minorPhone: '',
        address: '示例楼栋 302',
        email: 'service@example.test',
        website: ''
      },
      {
        typeCode: 1,
        section: '考务办公室',
        majorPhone: '020-00000002',
        minorPhone: '020-00000003',
        address: '示例楼栋 306',
        email: 'exam@example.test',
        website: ''
      },
      {
        typeCode: 2,
        section: '宿舍报修',
        majorPhone: '020-00000004',
        minorPhone: '020-00000005',
        address: '示例后勤楼 1 层',
        email: '',
        website: ''
      }
    ]
  }

  const { page, phoneCalls, copied, toasts } = mountYellowPage({
    locale: 'zh-CN',
    getYellowPage: () => Promise.resolve({ success: true, data: yellowPagePayload })
  })

  page.onShow()
  page.onLoad()
  await flush()

  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loaded, true)
  assert.equal(page.data.groupedYellowPages.length, 2)
  assert.equal(page.data.filteredGroups.length, 2)

  // Filter by category
  page.selectCategory({ currentTarget: { dataset: { typeCode: '2' } } })
  assert.equal(page.data.filteredGroups.length, 1)
  assert.equal(page.data.filteredGroups[0].typeCode, 2)
  assert.equal(page.data.filteredGroups[0].items[0].section, '宿舍报修')

  // Search query with no match names the keyword, then resetFilter restores all
  page.onSearchInput({ detail: { value: '  不存在的部门  ' } })
  assert.equal(page.data.filteredGroups.length, 0)
  assert.equal(page.data.trimmedSearchQuery, '不存在的部门')
  assert.ok(
    page.data.noResultsText.includes('不存在的部门'),
    `no-results copy must name the searched keyword, got "${page.data.noResultsText}"`
  )

  // Keywords are shown literally, including $ sequences that String.replace would interpret
  ;['$&', '$$', "$'"].forEach((keyword) => {
    page.onSearchInput({ detail: { value: keyword } })
    assert.equal(page.data.filteredGroups.length, 0)
    assert.equal(
      page.data.noResultsText,
      `没有找到与\u201c${keyword}\u201d匹配的结果`,
      `no-results copy must show "${keyword}" literally`
    )
  })

  page.resetFilter()
  assert.equal(page.data.activeTypeCode, '')
  assert.equal(page.data.searchQuery, '')
  assert.equal(page.data.trimmedSearchQuery, '')
  assert.equal(page.data.noResultsText, '')
  assert.equal(page.data.filteredGroups.length, 2)

  const ypWxml = read('subpackages/campus/yellowPage/yellowPage.wxml')

  // Search by primary phone number matches through majorPhone and acts on the primary number
  page.onSearchInput({ detail: { value: '00000001' } })
  assert.equal(page.data.filteredGroups.length, 1)
  const matchedDuty = page.data.filteredGroups[0].items[0]
  assert.equal(matchedDuty.section, '教务处值班室')
  assert.equal(matchedDuty.actionPhone, '020-00000001')

  // Search by secondary phone number uses the shown secondary number for call and copy
  page.onSearchInput({ detail: { value: '00000003' } })
  assert.equal(page.data.filteredGroups.length, 1)
  const matchedExamOffice = page.data.filteredGroups[0].items[0]
  assert.equal(matchedExamOffice.section, '考务办公室')
  assert.equal(matchedExamOffice.actionPhone, '020-00000003')
  assert.ok(
    matchedExamOffice.displayPhone.startsWith('020-00000003'),
    `displayPhone should lead with matched secondary number, got "${matchedExamOffice.displayPhone}"`
  )

  // Drive the call and copy buttons through their own WXML data bindings
  const callTap = wxmlTap(ypWxml, '{{t.call}}', { item: matchedExamOffice })
  const copyTap = wxmlTap(ypWxml, '{{t.copy}}', { item: matchedExamOffice })
  page[callTap.handler](callTap.event)
  page[copyTap.handler](copyTap.event)
  assert.deepEqual(phoneCalls, ['020-00000003'])
  assert.deepEqual(copied, ['020-00000003'])
  assert.equal(toasts.length, 1)

  // Clearing search restores primary phone as the default action number
  page.clearSearch()
  const resetExamOffice = page.data.filteredGroups[0].items.find(
    (item) => item.section === '考务办公室'
  )
  assert.equal(resetExamOffice.actionPhone, '020-00000002')
  assert.ok(resetExamOffice.displayPhone.startsWith('020-00000002'))
})

test('yellow pages shows error state with retry on failure and never falls into no-results state', async () => {
  let attempt = 0
  const { page } = mountYellowPage({
    locale: 'zh-CN',
    getYellowPage: () => {
      attempt += 1
      if (attempt === 1) {
        return Promise.reject(new Error('网络异常'))
      }
      if (attempt === 2) {
        return Promise.resolve({ success: false, message: '服务暂不可用' })
      }
      return Promise.resolve({
        success: true,
        data: {
          type: [{ typeCode: 1, typeName: '教务服务' }],
          data: [
            {
              typeCode: 1,
              section: '教务处值班室',
              majorPhone: '020-00000001',
              minorPhone: ''
            }
          ]
        }
      })
    }
  })

  page.onShow()
  page.onLoad()
  await flush()

  // Attempt 1 (rejected): error state active, never loaded/no-results
  assert.equal(page.data.loading, false)
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loaded, false)
  assert.equal(page.data.loadErrorText, '网络异常')
  assert.equal(page.data.trimmedSearchQuery, '')
  assert.equal(page.data.filteredGroups.length, 0)

  // The retry button actually rendered in the error state, driven through its WXML binding
  const ypWxml = read('subpackages/campus/yellowPage/yellowPage.wxml')
  const errorStart = ypWxml.indexOf('wx:if="{{loadFailed && !loading}}"')
  const errorEnd = ypWxml.indexOf('<block wx:elif', errorStart)
  assert.ok(errorStart !== -1 && errorEnd > errorStart, 'yellowPage.wxml error state not found')
  const retryTap = wxmlTap(ypWxml.slice(errorStart, errorEnd), '{{t.retry}}', {})
  const retry = () => page[retryTap.handler](retryTap.event)

  // Attempt 2 (success: false): still error state, never no-results
  retry()
  await flush()
  assert.equal(page.data.loading, false)
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loaded, false)
  assert.equal(page.data.loadErrorText, '服务暂不可用')

  // Attempt 3 (retry succeeds): clears error state and displays directory
  retry()
  await flush()
  assert.equal(page.data.loading, false)
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loaded, true)
  assert.equal(page.data.filteredGroups.length, 1)
  assert.equal(page.data.filteredGroups[0].items[0].section, '教务处值班室')
})

test('yellow pages does not show keyword no-results state when directory is empty without a query', async () => {
  const { page } = mountYellowPage({
    locale: 'zh-CN',
    getYellowPage: () => Promise.resolve({ success: true, data: { type: [], data: [] } })
  })

  page.onShow()
  page.onLoad()
  await flush()

  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loaded, true)
  assert.equal(page.data.filteredGroups.length, 0)
  assert.equal(page.data.trimmedSearchQuery, '')
  assert.equal(page.data.noResultsText, '')
})

test('delivery handler exposes v4 status tones and badges across list, center and detail statuses', () => {
  setupLocaleRuntime('zh-CN')
  const delivery = freshRequire(DELIVERY_HANDLER_MODULE)

  const pending = delivery.normalizeItem({
    orderId: 1,
    pickupLocation: '菜鸟驿站',
    deliveryAddress: '北区 5 栋',
    price: 4.5,
    state: 0,
    remarks: '两件快递',
    orderTime: '2026-12-07 10:00'
  })
  const delivering = delivery.normalizeItem({
    orderId: 2,
    pickupLocation: '第二食堂',
    deliveryAddress: '教学楼 A',
    price: 3,
    state: 1
  })
  const completed = delivery.normalizeItem({
    orderId: 3,
    pickupLocation: '行政楼',
    deliveryAddress: '图书馆',
    price: 5,
    state: 2
  })

  assert.equal(pending.statusTone, 'kapok')
  assert.equal(delivering.statusTone, 'jade')
  assert.equal(completed.statusTone, 'muted')
  assert.equal(pending.badgeText, '待接单')
  assert.equal(delivering.badgeText, '配送中')
  assert.equal(completed.badgeText, '已完成')

  const center = delivery.normalizeCenterData(
    {
      published: [
        { orderId: 11, pickupLocation: '驿站', deliveryAddress: '北区', price: 4, state: 0 }
      ],
      accepted: [
        { orderId: 12, pickupLocation: '食堂', deliveryAddress: '南区', price: 5, state: 1 }
      ]
    },
    (item, opts) => opts
  )
  assert.equal(center.published[0].badgeText, '待接单')
  assert.equal(center.published[0].statusTone, 'kapok')
  assert.equal(center.accepted[0].badgeText, '配送中')
  assert.equal(center.accepted[0].statusTone, 'jade')

  const detailAccepted = delivery.buildDetailView({
    order: {
      pickupLocation: '菜鸟驿站',
      deliveryAddress: '北区 5 栋 512',
      pickupCode: '8-2-1042',
      contactPhone: '13800138000',
      price: 4.5,
      state: 1
    },
    detailType: 0,
    trade: { tradeId: 901 }
  })
  assert.equal(detailAccepted.badgeText, '配送中')
  assert.equal(detailAccepted.statusTone, 'jade')
  assert.equal(detailAccepted.canFinish, true)
  assert.equal(detailAccepted.canAccept, false)
})

test('all restyled phase-2b-1 life-service templates preserve fields/actions, isolate delivery, and contain no arch shapes', () => {
  const restyledFiles = [
    'pages/index/index.wxml',
    'pages/index/index.wxss',
    'pages/card/card.wxml',
    'pages/card/card.wxss',
    'subpackages/campus/bill/bill.wxml',
    'subpackages/campus/bill/bill.wxss',
    'subpackages/campus/cardLost/cardLost.wxml',
    'subpackages/campus/cardLost/cardLost.wxss',
    'subpackages/campus/data/data.wxml',
    'subpackages/campus/data/data.wxss',
    'pages/electricity/electricity.wxml',
    'pages/electricity/electricity.wxss',
    'subpackages/campus/yellowPage/yellowPage.wxml',
    'subpackages/campus/yellowPage/yellowPage.wxss',
    'pages/communityList/communityList.wxml',
    'pages/communityList/communityList.wxss',
    'pages/communityDetail/communityDetail.wxml',
    'pages/communityDetail/communityDetail.wxss',
    'pages/communityPublish/communityPublish.wxml',
    'pages/communityPublish/communityPublish.wxss',
    'pages/communityCenter/communityCenter.wxml',
    'pages/communityCenter/communityCenter.wxss',
    'styles/v4.wxss'
  ]

  restyledFiles.forEach((file) => {
    const content = read(file)
    assert.equal(detectArchStyle(content), false, `arch-shaped style detected in ${file}`)
    if (file.endsWith('.wxml')) {
      assert.doesNotMatch(content, /<motif-art\b/, `extra motif-art found in ${file}`)
    }
  })

  // Campus card fields and actions
  const cardWxml = read('pages/card/card.wxml')
  ;[
    '<surface-card>',
    '<section-title',
    '/subpackages/campus/bill/bill',
    '/subpackages/campus/cardLost/cardLost',
    'card.name',
    'card.number',
    'card.cardNumber',
    'card.cardBalance',
    'card.cardInterimBalance',
    'card.cardFreezeState',
    'card.cardLostState'
  ].forEach((token) => assert.ok(cardWxml.includes(token), `card.wxml missing ${token}`))

  // Card bill fields and actions
  const billWxml = read('subpackages/campus/bill/bill.wxml')
  ;[
    'bindDateChange',
    'bindtap="submit"',
    'bindtap="reset"',
    '<empty-state category="life">',
    'item.merchantName',
    'item.tradeName',
    'item.tradePrice'
  ].forEach((token) => assert.ok(billWxml.includes(token), `bill.wxml missing ${token}`))

  // Card lost fields and actions
  const cardLostWxml = read('subpackages/campus/cardLost/cardLost.wxml')
  ;['catchsubmit="setCardLost"', 'name="password"', 'formType="submit"', 't.warning'].forEach(
    (token) => assert.ok(cardLostWxml.includes(token), `cardLost.wxml missing ${token}`)
  )

  // Data hub entries
  const dataWxml = read('subpackages/campus/data/data.wxml')
  ;['/pages/electricity/electricity', '/subpackages/campus/yellowPage/yellowPage'].forEach(
    (token) => assert.ok(dataWxml.includes(token), `data.wxml missing ${token}`)
  )

  // Electricity fields and actions
  const elecWxml = read('pages/electricity/electricity.wxml')
  ;[
    'handlePickerChange',
    'data-field="name"',
    'data-field="number"',
    'submitQuery',
    'resetQuery',
    'result.year',
    'result.buildingNumber',
    'result.roomNumber',
    'result.peopleNumber',
    'result.department',
    'result.usedElectricAmount',
    'result.freeElectricAmount',
    'result.feeBasedElectricAmount',
    'result.electricPrice',
    'result.totalElectricBill',
    'result.averageElectricBill'
  ].forEach((token) => assert.ok(elecWxml.includes(token), `electricity.wxml missing ${token}`))

  // Yellow pages search, categories, error/retry, keyword no-results and actionPhone bindings
  const ypWxml = read('subpackages/campus/yellowPage/yellowPage.wxml')
  ;[
    'onSearchInput',
    'clearSearch',
    'selectCategory',
    'handleItemTap',
    'copyPhone',
    'resetFilter',
    'bindtap="retryLoad"',
    'wx:if="{{loadFailed && !loading}}"',
    '<empty-state category="error">',
    'wx:elif="{{loaded && !loading && trimmedSearchQuery}}"',
    '<empty-state category="no-results">',
    '{{noResultsText}}',
    'data-phone="{{item.actionPhone}}"',
    'data-value="{{item.actionPhone}}"',
    '{{item.displayPhone}}'
  ].forEach((token) => assert.ok(ypWxml.includes(token), `yellowPage.wxml missing ${token}`))
  assert.equal(
    ypWxml.includes('item.majorPhone'),
    false,
    'yellowPage.wxml must bind call/copy/display to item.actionPhone / item.displayPhone, never hardcoded item.majorPhone'
  )

  // Delivery v4 screens keep every field/action strictly inside the rendered delivery branch
  // and isolate non-delivery modules inside wx:else.
  const listBranches = extractDeliveryBranch(
    read('pages/communityList/communityList.wxml'),
    'communityList.wxml'
  )
  ;[
    'v4-underline-tabs',
    'v4-fab',
    'bindtap="openCenter"',
    'bindtap="openPublish"',
    'bindtap="openDetail"'
  ].forEach((token) =>
    assert.ok(
      listBranches.deliveryBranch.includes(token),
      `communityList.wxml delivery branch missing ${token}`
    )
  )
  ;[
    'wx:if="{{moduleId === \'marketplace\'}}"',
    'wx:if="{{moduleId === \'lostandfound\'}}"'
  ].forEach((token) =>
    assert.ok(
      listBranches.elseBranch.includes(token),
      `communityList.wxml else branch missing ${token}`
    )
  )

  const detailBranches = extractDeliveryBranch(
    read('pages/communityDetail/communityDetail.wxml'),
    'communityDetail.wxml'
  )
  ;[
    'bindtap="callPhone"',
    'bindtap="acceptDelivery"',
    'bindtap="finishDelivery"',
    'detail.pickupCodeText',
    'detail.sensitiveHint'
  ].forEach((token) =>
    assert.ok(
      detailBranches.deliveryBranch.includes(token),
      `communityDetail.wxml delivery branch missing ${token}`
    )
  )
  assert.equal(
    detailBranches.deliveryBranch.includes('detail_card'),
    false,
    'delivery branch extraction must not include the legacy else branch'
  )
  // Guard: mutating the rendered acceptDelivery binding must fail the branch check even though
  // the legacy wx:else branch still contains an unrendered acceptDelivery button.
  const brokenDetailWxml = read('pages/communityDetail/communityDetail.wxml').replace(
    'bindtap="acceptDelivery"',
    'bindtap="brokenAcceptHandler"'
  )
  const brokenDetailBranches = extractDeliveryBranch(brokenDetailWxml, 'communityDetail.wxml')
  assert.equal(
    brokenDetailBranches.deliveryBranch.includes('bindtap="acceptDelivery"'),
    false,
    'mutating the rendered delivery acceptDelivery binding must be detected by the delivery-branch check'
  )

  const publishBranches = extractDeliveryBranch(
    read('pages/communityPublish/communityPublish.wxml'),
    'communityPublish.wxml'
  )
  ;[
    'data-field="pickupAddress"',
    'data-field="pickupCode"',
    'data-field="deliveryAddress"',
    'data-field="contactPhone"',
    'data-field="reward"',
    'data-field="description"',
    'bindtap="submitPublish"'
  ].forEach((token) =>
    assert.ok(
      publishBranches.deliveryBranch.includes(token),
      `communityPublish.wxml delivery branch missing ${token}`
    )
  )
  assert.equal(
    publishBranches.deliveryBranch.includes('publish_card'),
    false,
    'delivery publish branch must exclude the legacy else branch'
  )

  const centerBranches = extractDeliveryBranch(
    read('pages/communityCenter/communityCenter.wxml'),
    'communityCenter.wxml'
  )
  ;[
    'v4-underline-tabs',
    'bindtap="switchTab"',
    'bindtap="openDetail"',
    'bindtap="loadMoreCenter"',
    'bindtap="openPublish"'
  ].forEach((token) =>
    assert.ok(
      centerBranches.deliveryBranch.includes(token),
      `communityCenter.wxml delivery branch missing ${token}`
    )
  )
  assert.equal(
    centerBranches.deliveryBranch.includes('center_card'),
    false,
    'delivery center branch must exclude the legacy else branch'
  )

  // Copy tone check: zh-CN / zh-TW formal written Chinese, zh-HK colloquial Cantonese
  const zhCN = JSON.parse(read('locales/zh-CN.json'))
  const zhTW = JSON.parse(read('locales/zh-TW.json'))
  const zhHK = JSON.parse(read('locales/zh-HK.json'))

  assert.equal(zhCN.features.sections.study, '学业')
  assert.equal(zhCN.features.sections.life, '生活服务')
  assert.equal(zhCN.features.sections.social, '校园社交')
  assert.equal(zhTW.features.sections.study, '學業')
  assert.equal(zhTW.features.sections.life, '生活服務')
  assert.equal(zhTW.features.sections.social, '校園社交')

  assertColloquialCantonese(
    zhHK.features.yellowPage.desc,
    zhTW.features.yellowPage.desc,
    'features.yellowPage.desc',
    /搵.*嘅|邊度/
  )
  assertColloquialCantonese(
    zhHK.dataPage.electricityDesc,
    zhTW.dataPage.electricityDesc,
    'dataPage.electricityDesc',
    /睇/
  )
  assertColloquialCantonese(
    zhHK.dataPage.yellowPageDesc,
    zhTW.dataPage.yellowPageDesc,
    'dataPage.yellowPageDesc',
    /搵/
  )
  assertColloquialCantonese(
    zhHK.yellowPagePage.searchPlaceholder,
    zhTW.yellowPagePage.searchPlaceholder,
    'yellowPagePage.searchPlaceholder',
    /搵/
  )
  assertColloquialCantonese(
    zhHK.yellowPagePage.call,
    zhTW.yellowPagePage.call,
    'yellowPagePage.call',
    /^打電話$/
  )
  assertColloquialCantonese(
    zhHK.yellowPagePage.copiedToast,
    zhTW.yellowPagePage.copiedToast,
    'yellowPagePage.copiedToast',
    /咗/
  )
  assertColloquialCantonese(
    zhHK.yellowPagePage.emptyTitle,
    zhTW.yellowPagePage.emptyTitle,
    'yellowPagePage.emptyTitle',
    /搵唔到/
  )
  assertColloquialCantonese(
    zhHK.yellowPagePage.noResultsWithKeyword,
    zhTW.yellowPagePage.noResultsWithKeyword,
    'yellowPagePage.noResultsWithKeyword',
    /搵唔到.*嘅/
  )
  assert.ok(zhHK.yellowPagePage.noResultsWithKeyword.includes('{{keyword}}'))
  assertColloquialCantonese(
    zhHK.yellowPagePage.emptyHint,
    zhTW.yellowPagePage.emptyHint,
    'yellowPagePage.emptyHint',
    /轉返|試吓/
  )
  assertColloquialCantonese(
    zhHK.yellowPagePage.clearFilter,
    zhTW.yellowPagePage.clearFilter,
    'yellowPagePage.clearFilter',
    /咗/
  )
  assertColloquialCantonese(
    zhHK.yellowPagePage.loadFailedTitle,
    zhTW.yellowPagePage.loadFailedTitle,
    'yellowPagePage.loadFailedTitle',
    /唔/
  )
  assertColloquialCantonese(
    zhHK.yellowPagePage.loadFailedHint,
    zhTW.yellowPagePage.loadFailedHint,
    'yellowPagePage.loadFailedHint',
    /吓|啦/
  )
  assertColloquialCantonese(
    zhHK.yellowPagePage.directoryEmptyHint,
    zhTW.yellowPagePage.directoryEmptyHint,
    'yellowPagePage.directoryEmptyHint',
    /而家|仲未|睇|嘅/
  )
  assertColloquialCantonese(
    zhHK.home.entriesEmpty,
    zhTW.home.entriesEmpty,
    'home.entriesEmpty',
    /搵唔到.*嘅/
  )
  assertColloquialCantonese(
    zhHK.home.entriesEmptyHint,
    zhTW.home.entriesEmptyHint,
    'home.entriesEmptyHint',
    /咗|睇返/
  )
  assertColloquialCantonese(
    zhHK.home.clearSearchBtn,
    zhTW.home.clearSearchBtn,
    'home.clearSearchBtn',
    /咗/
  )

  // Guard: verify the tone checker actually fails on formal written Chinese replacements.
  assert.throws(() =>
    assertColloquialCantonese('未能查獲符合條件之資料', zhTW.yellowPagePage.emptyTitle, 'guard')
  )
  assert.throws(() =>
    assertColloquialCantonese('撥打電話', zhTW.yellowPagePage.call, 'guard', /^打電話$/)
  )
})

test('tReplace inserts values literally, including $ replacement patterns', () => {
  setupLocaleRuntime('zh-CN')
  const i18n = freshRequire(path.join(ROOT, 'utils/i18n.js'))
  ;['$&', '$$', "$'", '$`', '$1'].forEach((keyword) => {
    assert.equal(
      i18n.tReplace('yellowPagePage.noResultsWithKeyword', { keyword }),
      `没有找到与\u201c${keyword}\u201d匹配的结果`
    )
  })
})
