const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { URLSearchParams } = require('node:url')
const vm = require('node:vm')
const { setImmediate } = require('node:timers')

const { clearModule, freshRequire, stubModule } = require('./helpers/module.js')

const ROOT = path.resolve(__dirname, '..')
const COMMUNITY_CONSTANTS = path.join(ROOT, 'constants/community.js')
const PROFILE_CONSTANTS = path.join(ROOT, 'constants/profile.js')
const COMMUNITY_API = path.join(ROOT, 'services/apis/community.js')
const REQUEST_SERVICE = path.join(ROOT, 'services/request.js')
const REQUEST_FORM_SERVICE = path.join(ROOT, 'services/request-form.js')
const USER_API = path.join(ROOT, 'services/apis/user.js')
const UPLOAD_SERVICE = path.join(ROOT, 'services/upload.js')
const SOCIAL_AVATAR = path.join(ROOT, 'services/social-avatar.js')
const MOCK_INDEX = path.join(ROOT, 'mock/index.js')
const MOCK_COMMUNITY = path.join(ROOT, 'mock/community.js')
const MOCK_DATA = path.join(ROOT, 'mock/mock-data.js')
const PAGE_UTILS = path.join(ROOT, 'utils/page.js')
const THEME_UTIL = path.join(ROOT, 'utils/theme.js')
const LIST_PAGE = path.join(ROOT, 'pages/communityList/communityList.js')
const DETAIL_PAGE = path.join(ROOT, 'pages/communityDetail/communityDetail.js')
const PUBLISH_PAGE = path.join(ROOT, 'pages/communityPublish/communityPublish.js')
const CENTER_PAGE = path.join(ROOT, 'pages/communityCenter/communityCenter.js')
const MARKETPLACE_HANDLER = path.join(ROOT, 'services/community/module-handlers/marketplace.js')
const LOSTANDFOUND_HANDLER = path.join(ROOT, 'services/community/module-handlers/lostandfound.js')
const SECRET_HANDLER = path.join(ROOT, 'services/community/module-handlers/secret.js')

const HK_COLLOQUIAL_RE = /嘅|唔|咗|搵|睇|吓|邊度|打電話|而家|仲未|返|啦|撳|呢度/
const FORMAL_WRITTEN_RE = /查獲|符合條件|之|進行|檢索|查詢|暫無|沒有符合|目前沒有|請檢查/

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8')
}

function flush() {
  return new Promise((done) => setImmediate(done))
}

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function detectArchStyle(source) {
  const patterns = [
    /border-radius\s*:\s*[^;{}'"]*\b(?:50%|999\d*(?:px|rpx))\s+(?:50%|999\d*(?:px|rpx))\s+0(?:px|rpx|%)?(?:\s+0(?:px|rpx|%)?)?/i,
    /border-top-(?:left|right)-radius\s*:\s*[^;{}'"]*\b(?:50%|999\d*(?:px|rpx))/i,
    /<motif-art\b[^>]*\bname=["']arch["']/i
  ]
  return patterns.some((re) => re.test(source))
}

function extractBlockBranch(wxml, openTag, label) {
  const start = wxml.indexOf(openTag)
  assert.notEqual(start, -1, `${label} missing opening tag ${openTag}`)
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
  assert.notEqual(end, -1, `${label} has unclosed <block> for ${openTag}`)
  return wxml.slice(start, end)
}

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

function extractLoadMoreHandler(branch, label) {
  const match = branch.match(/bindtap="(\w+)"\s*>\{\{t\.loadMore\}\}<\/view>/)
  assert.ok(match, `${label} must bind a tap handler on the load-more button`)
  return match[1]
}

function extractRetryBanner(branch, label) {
  const start = branch.indexOf('class="trade_v4_retry_banner"')
  assert.notEqual(start, -1, `${label} must render the retry banner`)
  const end = branch.indexOf('{{t.retry}}</view>', start)
  assert.notEqual(end, -1, `${label} retry banner must contain its retry button`)
  const banner = branch.slice(start, end)
  const cond = banner.match(/wx:if="\{\{([^}]+)\}\}"/)
  assert.ok(cond, `${label} retry banner must be conditional`)
  const handler = banner.match(/<view\s+class="trade_v4_retry_btn"[^>]*?bindtap="(\w+)"[^>]*>$/)
  assert.ok(handler, `${label} retry banner button must bind a tap handler`)
  return { start, condition: cond[1], handler: handler[1] }
}

function evalCondition(expression, data) {
  return Boolean(vm.runInNewContext(expression, data))
}

function setupWx(locale) {
  const storage = { locale: locale || 'zh-CN' }
  const calls = {
    navigateTo: [],
    redirectTo: [],
    navigateBack: [],
    previewImage: [],
    clipboard: [],
    phoneCall: [],
    toasts: [],
    modals: [],
    topTips: [],
    stopPullDownRefresh: 0,
    showNavLoading: 0,
    hideNavLoading: 0
  }

  global.wx = {
    getStorageSync(key) {
      return storage[key]
    },
    setStorageSync(key, value) {
      storage[key] = value
    },
    removeStorageSync(key) {
      delete storage[key]
    },
    getSystemInfoSync() {
      return { language: locale || 'zh-CN' }
    },
    setNavigationBarTitle() {},
    showNavigationBarLoading() {
      calls.showNavLoading += 1
    },
    hideNavigationBarLoading() {
      calls.hideNavLoading += 1
    },
    stopPullDownRefresh() {
      calls.stopPullDownRefresh += 1
    },
    navigateTo(opts) {
      calls.navigateTo.push(opts.url)
    },
    redirectTo(opts) {
      calls.redirectTo.push(opts.url)
    },
    navigateBack(opts) {
      calls.navigateBack.push(opts)
    },
    previewImage(opts) {
      calls.previewImage.push(opts)
    },
    setClipboardData(opts) {
      calls.clipboard.push(opts.data)
      if (typeof opts.success === 'function') opts.success()
    },
    makePhoneCall(opts) {
      calls.phoneCall.push(opts.phoneNumber)
    },
    showToast(opts) {
      calls.toasts.push(opts)
    },
    showModal(opts) {
      calls.modals.push(opts)
    },
    chooseImage(opts) {
      if (typeof opts.success === 'function') {
        opts.success({
          tempFilePaths: ['/tmp/photo-1.jpg'],
          tempFiles: [{ path: '/tmp/photo-1.jpg' }]
        })
      }
    }
  }
  global.getApp = function () {
    return { globalData: { locale: locale || 'zh-CN' } }
  }
  global.getCurrentPages = function () {
    return [{ route: 'pages/communityList/communityList' }, { route: 'pages/current' }]
  }

  return calls
}

function mountPage(pagePath, overrides) {
  const opts = overrides || {}
  const calls = setupWx(opts.locale || 'zh-CN')

  clearModule(path.join(ROOT, 'utils/i18n.js'))
  clearModule(COMMUNITY_CONSTANTS)
  clearModule(MARKETPLACE_HANDLER)
  clearModule(LOSTANDFOUND_HANDLER)
  clearModule(SECRET_HANDLER)
  clearModule(path.join(ROOT, 'services/community/registry.js'))
  clearModule(COMMUNITY_API)
  clearModule(REQUEST_SERVICE)
  clearModule(REQUEST_FORM_SERVICE)

  stubModule(PROFILE_CONSTANTS, {
    ...freshRequire(PROFILE_CONSTANTS),
    fetchProfileOptions: () => Promise.resolve(null)
  })
  stubModule(THEME_UTIL, { applyTheme() {} })
  stubModule(PAGE_UTILS, {
    showTopTips(page, content) {
      calls.topTips.push(content)
      page.setData({ errorMessage: content })
    },
    runWithNavigationLoading(page, task) {
      page.setData({ loading: true })
      return Promise.resolve()
        .then(() => task())
        .finally(() => {
          page.setData({ loading: false })
        })
    }
  })

  if (opts.requestService) {
    stubModule(REQUEST_SERVICE, opts.requestService)
  }
  if (opts.requestFormService) {
    stubModule(REQUEST_FORM_SERVICE, opts.requestFormService)
  }
  if (opts.communityApi) {
    stubModule(COMMUNITY_API, opts.communityApi)
  }
  if (opts.userApi) {
    stubModule(USER_API, opts.userApi)
  }
  if (opts.uploadService) {
    stubModule(UPLOAD_SERVICE, opts.uploadService)
  }
  if (opts.socialAvatar) {
    stubModule(SOCIAL_AVATAR, opts.socialAvatar)
  }

  let definition = null
  global.Page = function (config) {
    definition = config
  }
  clearModule(pagePath)
  require(pagePath)
  assert.ok(definition, `Page() must register ${pagePath}`)

  const page = Object.create(definition)
  page.data = JSON.parse(JSON.stringify(definition.data))
  page.setData = function (patch) {
    Object.assign(this.data, patch)
  }
  return { page, calls }
}

test('backend category, itemType and lostType ranges match 12/12/2 with exact order and labels', async () => {
  setupWx('zh-CN')
  clearModule(path.join(ROOT, 'utils/i18n.js'))
  const constants = freshRequire(COMMUNITY_CONSTANTS)
  const marketplace = freshRequire(MARKETPLACE_HANDLER)
  const lostandfound = freshRequire(LOSTANDFOUND_HANDLER)

  // Marketplace list tabs: All (-1) + 12 backend categories (0..11)
  const marketTabs = marketplace.buildListTabs()
  assert.equal(marketTabs.length, 13)
  assert.deepEqual(
    marketTabs.map((item) => item.value),
    [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  )
  assert.deepEqual(
    marketTabs.map((item) => item.label),
    [
      '全部',
      '校园代步',
      '手机',
      '电脑',
      '数码配件',
      '数码',
      '电器',
      '运动健身',
      '衣物伞帽',
      '图书教材',
      '租赁',
      '生活娱乐',
      '其他'
    ]
  )
  assert.deepEqual(
    constants
      .getSecondhandCategoryOptions()
      .slice(1)
      .map((item) => item.value),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  )

  // Lost and found lostType tabs: exactly 2 backend modes (0..1)
  const lostModeTabs = lostandfound.buildListTabs()
  assert.equal(lostModeTabs.length, 2)
  assert.deepEqual(
    lostModeTabs.map((item) => item.value),
    [0, 1]
  )
  assert.deepEqual(
    lostModeTabs.map((item) => item.label),
    ['寻物启事', '失物招领']
  )

  // Lost and found itemType chips: All (-1) + 12 backend item types (0..11)
  const lostItemChips = lostandfound.buildItemTypeOptions()
  assert.equal(lostItemChips.length, 13)
  assert.deepEqual(
    lostItemChips.map((item) => item.value),
    [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  )
  assert.deepEqual(
    lostItemChips.map((item) => item.label),
    [
      '全部物品',
      '手机',
      '校园卡',
      '身份证',
      '银行卡',
      '书',
      '钥匙',
      '包包',
      '衣帽',
      '校园代步',
      '运动健身',
      '数码配件',
      '其他'
    ]
  )

  // Publish page populates exact 12 marketplace categories, 2 lostType modes and 12 itemType options
  const { page: publishPage } = mountPage(PUBLISH_PAGE, {
    communityApi: { publish: () => Promise.resolve({ success: true }) },
    uploadService: {
      uploadLocalFileByPresignedUrl: () => Promise.resolve('k'),
      uploadLocalFilesByPresignedUrl: () => Promise.resolve(['k'])
    }
  })
  publishPage.onLoad({ module: 'marketplace' })
  await flush()
  assert.equal(publishPage.data.secondhandTypeOptions.length, 12)
  assert.deepEqual(
    publishPage.data.secondhandTypeOptions.map((item) => item.value),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  )
  assert.equal(publishPage.data.lostFoundModeOptions.length, 2)
  assert.deepEqual(
    publishPage.data.lostFoundModeOptions.map((item) => item.value),
    [0, 1]
  )
  assert.equal(publishPage.data.lostFoundItemOptions.length, 12)
  assert.deepEqual(
    publishPage.data.lostFoundItemOptions.map((item) => item.value),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  )
})

test('marketplace list: fast category switch, search switch and refresh keep latest response (never overwritten by stale)', async () => {
  const requests = []
  const { page } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        const deferred = createDeferred()
        requests.push({ moduleId, options, deferred })
        return deferred.promise
      }
    }
  })

  page.onLoad({ module: 'marketplace' })
  await flush()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].options.type, null)

  // Switch rapidly from All -> category 2 (电脑) -> category 8 (图书教材) while initial load is still in-flight
  page.switchTab({ currentTarget: { dataset: { index: 3 } } })
  page.switchTab({ currentTarget: { dataset: { index: 9 } } })
  assert.equal(requests.length, 3)
  assert.equal(requests[1].options.type, 2)
  assert.equal(requests[2].options.type, 8)

  // Latest request (index 2, books) resolves first
  requests[2].deferred.resolve({
    success: true,
    data: [{ id: 801, name: '高数教材', price: 12, type: 8, location: '图书馆' }]
  })
  await flush()
  assert.equal(page.data.items.length, 1)
  assert.equal(page.data.items[0].id, 801)
  assert.equal(page.data.loading, false)
  assert.equal(page.data.loadFailed, false)

  // Earlier requests resolve and reject out of order; neither may overwrite the newer results or set loadFailed
  requests[1].deferred.resolve({
    success: true,
    data: [{ id: 201, name: '旧电脑', price: 1200, type: 2, location: '北区' }]
  })
  requests[0].deferred.reject(new Error('stale timeout'))
  await flush()
  assert.equal(page.data.items.length, 1)
  assert.equal(page.data.items[0].id, 801)
  assert.equal(page.data.loadFailed, false)

  // Fast search switching: search A (slow) -> search B (fast)
  page.handleSearchInput({ detail: { value: '键盘' } })
  page.submitSearch()
  page.handleSearchInput({ detail: { value: '台灯' } })
  page.submitSearch()
  assert.equal(requests.length, 5)
  assert.equal(requests[3].options.keyword, '键盘')
  assert.equal(requests[4].options.keyword, '台灯')

  requests[4].deferred.resolve({
    success: true,
    data: [{ id: 802, name: '宿舍台灯', price: 35, type: 8, location: '南苑' }]
  })
  await flush()
  assert.equal(page.data.items[0].id, 802)

  requests[3].deferred.resolve({
    success: true,
    data: [{ id: 803, name: '机械键盘', price: 168, type: 8, location: '南苑' }]
  })
  await flush()
  assert.equal(page.data.items[0].id, 802)

  // Pull-to-refresh while a request is in-flight still starts a fresh request and wins
  page.clearSearch()
  assert.equal(requests.length, 6)
  page.onPullDownRefresh()
  assert.equal(requests.length, 7)

  requests[6].deferred.resolve({
    success: true,
    data: [{ id: 901, name: '最新刷新商品', price: 20, type: 8, location: '东苑' }]
  })
  await flush()
  assert.equal(page.data.items[0].id, 901)

  requests[5].deferred.resolve({
    success: true,
    data: [{ id: 900, name: '旧商品', price: 10, type: 8, location: '东苑' }]
  })
  await flush()
  assert.equal(page.data.items[0].id, 901)

  // Unload invalidates any pending request
  page.onPullDownRefresh()
  assert.equal(requests.length, 8)
  page.onUnload()
  requests[7].deferred.resolve({
    success: true,
    data: [{ id: 999, name: '卸载后响应', price: 1, type: 8, location: '西苑' }]
  })
  await flush()
  assert.equal(page.data.items[0].id, 901)
})

test('marketplace & lostandfound list: failed load shows error with retry, never no-results; empty search shows no-results and clearFilter recovers', async () => {
  let nextResponse = () => Promise.reject(new Error('network down'))
  const { page, calls } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        return nextResponse(moduleId, options)
      }
    }
  })

  page.onLoad({ module: 'marketplace' })
  await flush()

  // Failure must enter error state, NEVER no-results/empty state
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loaded, false)
  assert.equal(page.data.finished, false)
  assert.equal(page.data.items.length, 0)
  assert.equal(page.data.loadErrorText, 'network down')

  // Retry succeeds with 10 items (page 1 full -> not finished)
  const page1 = Array.from({ length: 10 }, (_, idx) => ({
    id: idx + 1,
    name: `商品 ${idx + 1}`,
    price: 10 + idx,
    type: idx % 12,
    location: '海珠校区'
  }))
  nextResponse = () => Promise.resolve({ success: true, data: page1 })
  await page.retryLoad()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loaded, true)
  assert.equal(page.data.finished, false)
  assert.equal(page.data.items.length, 10)

  // Pagination failure on page 2 keeps page 1 items and exposes loadMoreFailed + retryLoadMore
  nextResponse = () => Promise.resolve({ success: false, message: 'page 2 failed' })
  await page.onReachBottom()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loadMoreFailed, true)
  assert.equal(page.data.items.length, 10)

  // Retry page 2 appends and marks finished when < pageSize
  nextResponse = () =>
    Promise.resolve({
      success: true,
      data: [{ id: 11, name: '商品 11', price: 21, type: 1, location: '海珠校区' }]
    })
  await page.retryLoadMore()
  assert.equal(page.data.loadMoreFailed, false)
  assert.equal(page.data.items.length, 11)
  assert.equal(page.data.finished, true)

  // Empty search shows no-results with literal keyword (including $ replacement sequences)
  nextResponse = () => Promise.resolve({ success: true, data: [] })
  page.handleSearchInput({ detail: { value: '$$100不存在' } })
  page.submitSearch()
  await flush()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loaded, true)
  assert.equal(page.data.hasActiveFilter, true)
  assert.equal(page.data.items.length, 0)
  assert.ok(page.data.noResultsText.includes('$$100不存在'))

  // resetFilter clears keyword and category and reloads
  nextResponse = () => Promise.resolve({ success: true, data: [page1[0]] })
  page.resetFilter()
  await flush()
  assert.equal(page.data.searchKeyword, '')
  assert.equal(page.data.activeTabIndex, 0)
  assert.equal(page.data.hasActiveFilter, false)
  assert.equal(page.data.items.length, 1)

  // Navigation entries (openDetail, openPublish, openCenter, onShareAppMessage) stay intact
  page.openDetail({ currentTarget: { dataset: { index: 0 } } })
  page.openPublish()
  page.openCenter()
  assert.deepEqual(calls.navigateTo, [
    '/pages/communityDetail/communityDetail?module=marketplace&id=1',
    '/pages/communityPublish/communityPublish?module=marketplace',
    '/pages/communityCenter/communityCenter?module=marketplace'
  ])
  assert.equal(
    page.onShareAppMessage().path,
    '/pages/communityList/communityList?module=marketplace'
  )
})

test('lostandfound list: lostType switch race, 12 itemType filter chips, recovered state badge and resetFilter', async () => {
  const requests = []
  const { page } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        const deferred = createDeferred()
        requests.push({ moduleId, options, deferred })
        return deferred.promise
      }
    }
  })

  page.onLoad({ module: 'lostandfound' })
  await flush()
  assert.equal(page.data.tabs.length, 2)
  assert.equal(page.data.itemTypeOptions.length, 13)
  assert.equal(requests[0].options.mode, 0)

  // Switch to 失物招领 (mode 1) while mode 0 is in-flight
  page.switchTab({ currentTarget: { dataset: { index: 1 } } })
  assert.equal(requests.length, 2)
  assert.equal(requests[1].options.mode, 1)

  requests[1].deferred.resolve({
    success: true,
    data: [
      { id: 201, name: '蓝色校园卡', lostType: 1, itemType: 1, state: 0, location: '图书馆' },
      { id: 202, name: '宿舍钥匙', lostType: 1, itemType: 5, state: 1, location: '体育馆' }
    ]
  })
  await flush()
  assert.equal(page.data.items.length, 2)
  assert.equal(page.data.items[0].statusTone, 'jade')
  assert.equal(page.data.items[1].statusTone, 'muted')
  assert.equal(page.data.items[1].stateLabel, '已找回')

  // Stale mode 0 response arrives later and must not overwrite mode 1 items
  requests[0].deferred.resolve({
    success: true,
    data: [{ id: 199, name: '过期寻物', lostType: 0, itemType: 0, state: 0, location: '一饭' }]
  })
  await flush()
  assert.deepEqual(
    page.data.items.map((item) => item.id),
    [201, 202]
  )

  // Filter by itemType = 5 (钥匙)
  page.selectItemType({ currentTarget: { dataset: { value: 5 } } })
  assert.equal(page.data.activeItemType, 5)
  assert.equal(page.data.hasActiveFilter, true)
  assert.deepEqual(
    page.data.items.map((item) => item.id),
    [202]
  )

  // Filter by itemType = 3 (银行卡) -> 0 matches -> no-results (not error)
  page.selectItemType({ currentTarget: { dataset: { value: 3 } } })
  assert.equal(page.data.items.length, 0)
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.hasActiveFilter, true)

  // Back to All (-1) restores both items immediately
  page.selectItemType({ currentTarget: { dataset: { value: -1 } } })
  assert.equal(page.data.items.length, 2)
  assert.equal(page.data.hasActiveFilter, false)
})

test('detail screen: preserves image preview, copy/call contact, author profile, share, error retry and latest-request-wins', async () => {
  const requests = []
  const { page, calls } = mountPage(DETAIL_PAGE, {
    communityApi: {
      getDetail(moduleId, id) {
        const deferred = createDeferred()
        requests.push({ moduleId, id, deferred })
        return deferred.promise
      },
      getComments: () => Promise.resolve({ success: true, data: [] })
    },
    socialAvatar: {
      resolve: (url) => Promise.resolve(url)
    }
  })

  page.onLoad({ module: 'lostandfound', id: '201' })
  await flush()
  assert.equal(requests.length, 1)

  // First load fails -> error state with retry
  requests[0].deferred.resolve({ success: false, message: 'server error' })
  await flush()
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loadErrorText, 'server error')

  // Trigger two retries back-to-back -> latest wins
  page.retryLoad()
  page.retryLoad()
  assert.equal(requests.length, 3)

  requests[2].deferred.resolve({
    success: true,
    data: {
      item: {
        id: 201,
        name: '蓝色校园卡',
        description: '图书馆三楼捡到',
        location: '图书馆三楼',
        lostType: 1,
        itemType: 1,
        state: 0,
        qq: '12345678',
        wechat: 'wx_finder',
        phone: '13800138000',
        publishTime: '2026-03-15 08:20',
        pictureURL: ['/img/1.png', '/img/2.png']
      },
      profile: {
        nickname: '陈同学',
        avatarURL: '/img/avatar.png',
        authorId: 'u_901'
      }
    }
  })
  await flush()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.detail.title, '蓝色校园卡')
  assert.equal(page.data.detail.typeLabel, '校园卡')
  assert.equal(page.data.detail.badgeText, '失物招领')
  assert.equal(page.data.detail.qq, '12345678')
  assert.equal(page.data.detail.wechat, 'wx_finder')
  assert.equal(page.data.detail.phone, '13800138000')
  // Masked display values are defined, masked and differ from the raw contact values
  for (const [textKey, rawKey] of [
    ['qqText', 'qq'],
    ['wechatText', 'wechat'],
    ['phoneText', 'phone']
  ]) {
    const masked = page.data.detail[textKey]
    assert.ok(masked, `detail.${textKey} must be defined`)
    assert.notEqual(masked, page.data.detail[rawKey], `${textKey} must differ from raw ${rawKey}`)
    assert.ok(masked.includes('*'), `${textKey} must be masked`)
  }

  // Stale retry response resolves later and must not overwrite newer detail
  requests[1].deferred.resolve({
    success: true,
    data: {
      item: { id: 201, name: '旧标题', lostType: 0, itemType: 0, pictureURL: [] },
      profile: { nickname: '旧用户' }
    }
  })
  await flush()
  assert.equal(page.data.detail.title, '蓝色校园卡')

  // Exercise every detail action
  page.handleImageSwiperChange({ detail: { current: 1 } })
  assert.equal(page.data.imageSwiperIndex, 1)

  page.previewImages({ currentTarget: { dataset: { index: 1 } } })
  assert.deepEqual(calls.previewImage, [
    { current: '/img/2.png', urls: ['/img/1.png', '/img/2.png'] }
  ])

  // Drive copy through the WXML binding: each copy button must bind the raw value
  const detailWxml = read('pages/communityDetail/communityDetail.wxml')
  const copyButtonFor = (field) => {
    const re = new RegExp(
      `<view[^>]*?data-value="\\{\\{detail\\.${field}\\}\\}"[^>]*?bindtap="copyValue"[^>]*>`
    )
    const match = detailWxml.match(re)
    assert.ok(match, `copy button must bind data-value="{{detail.${field}}}"`)
    return match[0]
  }
  const dataFromBinding = (tag) => {
    const expr = tag.match(/data-value="\{\{([^}]+)\}\}"/)[1]
    return {
      currentTarget: { dataset: { value: vm.runInNewContext(expr, { detail: page.data.detail }) } }
    }
  }
  page.copyValue(dataFromBinding(copyButtonFor('qq')))
  page.copyValue(dataFromBinding(copyButtonFor('wechat')))
  assert.deepEqual(calls.clipboard, ['12345678', 'wx_finder'])
  assert.equal(calls.toasts.length, 2)

  page.callPhone()
  assert.deepEqual(calls.phoneCall, ['13800138000'])

  page.openAuthorProfile({ currentTarget: { dataset: { authorId: 'u_901' } } })
  assert.deepEqual(calls.navigateTo, ['/subpackages/social/userProfile/userProfile?id=u_901'])

  assert.equal(
    page.onShareAppMessage().path,
    '/pages/communityDetail/communityDetail?module=lostandfound&id=201'
  )
})

test('publish & edit forms: marketplace and lostandfound keep every field, category/mode picker, image upload/preview/remove, validation and edit error recovery', async () => {
  const published = []
  const updated = []
  let centerFailOnce = true

  const apiStub = {
    publish(moduleId, payload) {
      published.push({ moduleId, payload })
      return Promise.resolve({ success: true })
    },
    updateSecondhandItem(id, payload) {
      updated.push({ moduleId: 'marketplace', id, payload })
      return Promise.resolve({ success: true })
    },
    updateLostAndFoundItem(id, payload) {
      updated.push({ moduleId: 'lostandfound', id, payload })
      return Promise.resolve({ success: true })
    },
    getCenter(moduleId) {
      if (centerFailOnce) {
        centerFailOnce = false
        return Promise.resolve({ success: false, message: 'edit load failed' })
      }
      if (moduleId === 'marketplace') {
        return Promise.resolve({
          success: true,
          data: {
            doing: [
              {
                id: 101,
                name: '台灯',
                description: '九成新',
                price: 35,
                location: '北区 5 栋',
                type: 5,
                qq: '123456',
                phone: '13800138000',
                pictureURL: ['/img/lamp.png']
              }
            ],
            sold: [],
            off: []
          }
        })
      }
      return Promise.resolve({
        success: true,
        data: {
          lost: [
            {
              id: 201,
              name: '校园卡',
              description: '蓝色卡套',
              location: '图书馆',
              lostType: 0,
              itemType: 1,
              qq: '123456',
              wechat: 'wx_1',
              phone: '13800138000',
              pictureURL: ['/img/card.png']
            }
          ],
          found: [],
          didfound: []
        }
      })
    }
  }
  const uploadStub = {
    uploadLocalFileByPresignedUrl: () => Promise.resolve('upload/1.jpg'),
    uploadLocalFilesByPresignedUrl: (files) =>
      Promise.resolve(files.map((_, i) => `upload/${i}.jpg`))
  }

  // 1. Lost and found create: mode switch + itemType picker + images + validation + submit
  const { page: lfCreate, calls: lfCalls } = mountPage(PUBLISH_PAGE, {
    communityApi: apiStub,
    uploadService: uploadStub
  })
  lfCreate.onLoad({ module: 'lostandfound' })
  await flush()

  // Validation rejects empty form
  lfCreate.submitPublish()
  assert.equal(published.length, 0)
  assert.ok(lfCalls.topTips.length > 0)

  // Switch lostType to 1 (失物招领) via segmented pills and pick itemType 11 (其他)
  lfCreate.selectLostFoundMode({ currentTarget: { dataset: { index: 1 } } })
  lfCreate.handlePickerChange({
    currentTarget: { dataset: { field: 'lostFoundItemIndex' } },
    detail: { value: 11 }
  })
  lfCreate.setFieldValue({
    currentTarget: { dataset: { field: 'name' } },
    detail: { value: '折叠伞' }
  })
  lfCreate.setFieldValue({
    currentTarget: { dataset: { field: 'location' } },
    detail: { value: '二教 A301' }
  })
  lfCreate.setFieldValue({
    currentTarget: { dataset: { field: 'wechat' } },
    detail: { value: 'wx_umbrella' }
  })
  lfCreate.setFieldValue({
    currentTarget: { dataset: { field: 'description' } },
    detail: { value: '黑色折叠伞' }
  })

  // Upload, preview, remove, and re-upload image
  lfCreate.chooseImages()
  assert.equal(lfCreate.data.images.length, 1)
  lfCreate.previewUploadImage({ currentTarget: { dataset: { index: 0 } } })
  assert.equal(lfCalls.previewImage.length, 1)
  lfCreate.removeImage({ currentTarget: { dataset: { index: 0 } } })
  assert.equal(lfCreate.data.images.length, 0)
  lfCreate.chooseImages()
  assert.equal(lfCreate.data.images.length, 1)

  lfCreate.submitPublish()
  await flush()
  assert.equal(published.length, 1)
  assert.equal(published[0].moduleId, 'lostandfound')
  assert.equal(published[0].payload.lostType, 1)
  assert.equal(published[0].payload.itemType, 11)
  assert.deepEqual(published[0].payload.imageKeys, ['upload/0.jpg'])

  // 2. Marketplace edit: initial fetch fails -> retryLoadEdit recovers -> edit saves via updateSecondhandItem
  const { page: mkEdit } = mountPage(PUBLISH_PAGE, {
    communityApi: apiStub,
    uploadService: uploadStub
  })
  mkEdit.onLoad({ module: 'marketplace', mode: 'edit', id: '101' })
  await flush()
  assert.equal(mkEdit.data.loadEditFailed, true)

  await mkEdit.retryLoadEdit()
  assert.equal(mkEdit.data.loadEditFailed, false)
  assert.equal(mkEdit.data.form.name, '台灯')
  assert.equal(mkEdit.data.secondhandTypeIndex, 5)
  assert.equal(mkEdit.data.images.length, 1)

  // Change category to 8 (图书教材) and save
  mkEdit.handlePickerChange({
    currentTarget: { dataset: { field: 'secondhandTypeIndex' } },
    detail: { value: 8 }
  })
  mkEdit.submitPublish()
  await flush()
  assert.equal(updated.length, 1)
  assert.equal(updated[0].moduleId, 'marketplace')
  assert.equal(updated[0].id, '101')
  assert.equal(updated[0].payload.type, 8)
})

test('my posts center: preserves every state tab and action for marketplace and lostandfound, plus error retry and latest-request-wins', async () => {
  const requests = []
  const stateChanges = []
  const markedFound = []

  const { page, calls } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId) {
        const deferred = createDeferred()
        requests.push({ moduleId, deferred })
        return deferred.promise
      },
      updateSecondhandState(id, state) {
        stateChanges.push({ id, state })
        return Promise.resolve({ success: true })
      },
      markLostAndFoundDone(id) {
        markedFound.push(id)
        return Promise.resolve({ success: true })
      }
    },
    userApi: {
      getProfile: () =>
        Promise.resolve({
          success: true,
          data: { nickname: '陈同学', introduction: '计科 23 级', avatar: '/img/a.png' }
        })
    }
  })

  page.onLoad({ module: 'marketplace' })
  assert.deepEqual(
    page.data.tabs.map((t) => t.key),
    ['doing', 'sold', 'off']
  )

  // Initial load fails -> error state (not empty state)
  requests[0].deferred.resolve({ success: false, message: 'center offline' })
  await flush()
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loadErrorText, 'center offline')

  // Two overlapping retries -> latest wins
  page.retryLoad()
  page.retryLoad()
  assert.equal(requests.length, 3)

  requests[2].deferred.resolve({
    success: true,
    data: {
      doing: [
        { id: 101, name: '在售键盘', price: 168, location: '南苑', publishTime: '2026-03-13' }
      ],
      sold: [{ id: 104, name: '已售雨伞', price: 18, location: 'A 栋', publishTime: '2026-03-09' }],
      off: [{ id: 103, name: '下架风扇', price: 25, location: '北苑', publishTime: '2026-03-10' }]
    }
  })
  await flush()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.summaryProfile.nickname, '陈同学')
  assert.equal(page.data.activeTabKey, 'doing')
  assert.deepEqual(
    page.data.activeItems[0].actions.map((a) => a.id),
    ['edit', 'state:0', 'state:2']
  )

  // Stale retry resolves later and must not overwrite newer center items
  requests[1].deferred.resolve({
    success: true,
    data: { doing: [{ id: 999, name: '过期数据', price: 1 }], sold: [], off: [] }
  })
  await flush()
  assert.equal(page.data.activeItems[0].id, 101)

  // Actions on doing: edit, off-shelf (state:0), mark sold (state:2)
  page.handleAction({ currentTarget: { dataset: { action: 'edit', id: 101 } } })
  assert.equal(
    calls.navigateTo[0],
    '/pages/communityPublish/communityPublish?module=marketplace&mode=edit&id=101'
  )
  page.handleAction({ currentTarget: { dataset: { action: 'state:0', id: 101 } } })
  page.handleAction({ currentTarget: { dataset: { action: 'state:2', id: 101 } } })
  await flush()
  assert.deepEqual(stateChanges, [
    { id: 101, state: 0 },
    { id: 101, state: 2 }
  ])

  // Switch to off-shelf tab -> relist (state:1) and detail blocked (canOpenDetail: false)
  page.switchTab({ currentTarget: { dataset: { key: 'off' } } })
  assert.deepEqual(
    page.data.activeItems[0].actions.map((a) => a.id),
    ['edit', 'state:1']
  )
  const navBefore = calls.navigateTo.length
  page.openDetail({ currentTarget: { dataset: { id: 103, index: 0 } } })
  assert.equal(calls.navigateTo.length, navBefore)
  page.handleAction({ currentTarget: { dataset: { action: 'state:1', id: 103 } } })
  await flush()
  assert.equal(stateChanges[2].state, 1)

  // Lost and found center: lost, found, didfound tabs + edit & didfound actions
  const { page: lfCenter } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter: () =>
        Promise.resolve({
          success: true,
          data: {
            lost: [{ id: 201, name: '校园卡', location: '一饭', publishTime: '2026-03-15' }],
            found: [{ id: 202, name: '身份证', location: '图书馆', publishTime: '2026-03-14' }],
            didfound: [{ id: 203, name: '双肩包', location: 'B 栋', publishTime: '2026-03-11' }]
          }
        }),
      markLostAndFoundDone(id) {
        markedFound.push(id)
        return Promise.resolve({ success: true })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } }) }
  })
  lfCenter.onLoad({ module: 'lostandfound' })
  await flush()
  assert.deepEqual(
    lfCenter.data.tabs.map((t) => t.key),
    ['lost', 'found', 'didfound']
  )
  assert.deepEqual(
    lfCenter.data.activeItems[0].actions.map((a) => a.id),
    ['edit', 'didfound']
  )
  lfCenter.handleAction({ currentTarget: { dataset: { action: 'didfound', id: 201 } } })
  await flush()
  assert.deepEqual(markedFound, [201])
})

test('rendered v4 trade templates preserve every field/action/state, isolate social modules, contain no arch shapes or extra motifs, and keep 6-locale tone', () => {
  const tradeFiles = [
    'pages/communityList/communityList.wxml',
    'pages/communityList/communityList.wxss',
    'pages/communityDetail/communityDetail.wxml',
    'pages/communityDetail/communityDetail.wxss',
    'pages/communityPublish/communityPublish.wxml',
    'pages/communityPublish/communityPublish.wxss',
    'pages/communityCenter/communityCenter.wxml',
    'pages/communityCenter/communityCenter.wxss'
  ]

  tradeFiles.forEach((file) => {
    const content = read(file)
    assert.equal(detectArchStyle(content), false, `arch-shaped style detected in ${file}`)
    if (file.endsWith('.wxml')) {
      assert.doesNotMatch(content, /<motif-art\b/, `extra motif-art found in ${file}`)
    }
  })

  // 1. communityList.wxml rendered branches
  const listWxml = read('pages/communityList/communityList.wxml')
  const marketListBranch = extractBlockBranch(
    listWxml,
    '<block wx:elif="{{moduleId === \'marketplace\'}}">',
    'communityList marketplace'
  )
  ;[
    'v4-plaque',
    'bindtap="openCenter"',
    'bindinput="handleSearchInput"',
    'bindconfirm="submitSearch"',
    'bindtap="clearSearch"',
    'bindtap="submitSearch"',
    'trade_v4_chips_scroll',
    'bindtap="switchTab"',
    'trade_v4_retry_banner',
    'wx:if="{{!loading && loadFailed && items.length}}"',
    'trade_v4_goods_grid',
    'bindtap="openDetail"',
    'ds-num',
    '<empty-state category="error">',
    'bindtap="retryLoad"',
    'wx:elif="{{loaded && !finished && !items.length}}"',
    'wx:elif="{{loaded && finished && !items.length && hasActiveFilter}}"',
    '<empty-state category="no-results">',
    'bindtap="resetFilter"',
    '<empty-state category="life">',
    'bindtap="retryLoadMore"',
    'v4-fab',
    'bindtap="openPublish"'
  ].forEach((token) =>
    assert.ok(marketListBranch.includes(token), `marketplace list branch missing ${token}`)
  )

  const lostListBranch = extractBlockBranch(
    listWxml,
    '<block wx:elif="{{moduleId === \'lostandfound\'}}">',
    'communityList lostandfound'
  )
  function assertLostListBranch(branch) {
    ;[
      'v4-plaque',
      'bindtap="openCenter"',
      'bindinput="handleSearchInput"',
      'bindconfirm="submitSearch"',
      'bindtap="clearSearch"',
      'bindtap="submitSearch"',
      'v4-underline-tabs',
      'bindtap="switchTab"',
      'itemTypeOptions',
      'bindtap="selectItemType"',
      'trade_v4_retry_banner',
      'wx:if="{{!loading && loadFailed && items.length}}"',
      'ds-list',
      'ds-list-row',
      'bindtap="openDetail"',
      'item.stateLabel',
      '<empty-state category="error">',
      'bindtap="retryLoad"',
      'wx:elif="{{loaded && !finished && !items.length}}"',
      'wx:elif="{{loaded && finished && !items.length && hasActiveFilter}}"',
      '<empty-state category="no-results">',
      'bindtap="resetFilter"',
      'bindtap="retryLoadMore"',
      'v4-fab',
      'bindtap="openPublish"'
    ].forEach((token) =>
      assert.ok(branch.includes(token), `lostandfound list branch missing ${token}`)
    )
  }
  assertLostListBranch(lostListBranch)

  // Mutation guards: removing search submit bindings or itemType filter must fail the template test
  assert.throws(
    () => assertLostListBranch(lostListBranch.replace('bindconfirm="submitSearch"', '')),
    /bindconfirm="submitSearch"/
  )
  assert.throws(
    () => assertLostListBranch(lostListBranch.replace('bindtap="submitSearch"', '')),
    /bindtap="submitSearch"/
  )
  assert.throws(
    () =>
      assertLostListBranch(
        lostListBranch
          .replace('bindconfirm="submitSearch"', '')
          .replace('bindtap="submitSearch"', '')
      ),
    /submitSearch/
  )
  assert.throws(
    () =>
      assertLostListBranch(
        lostListBranch.replace('bindtap="selectItemType"', 'bindtap="brokenHandler"')
      ),
    /selectItemType/
  )

  // Social modules stay isolated in wx:else untouched
  const listElseBranch = extractBlockBranch(listWxml, '<block wx:else>', 'communityList else')
  ;['secret', 'express', 'topic', 'dating', 'photograph'].forEach((socialId) => {
    assert.ok(
      listElseBranch.includes(`'${socialId}'`),
      `social module ${socialId} must remain in legacy wx:else branch`
    )
  })

  // 2. communityDetail.wxml rendered trade branch
  const detailWxml = read('pages/communityDetail/communityDetail.wxml')
  const tradeDetailBranch = extractBlockBranch(
    detailWxml,
    "<block wx:elif=\"{{moduleId === 'marketplace' || moduleId === 'lostandfound'}}\">",
    'communityDetail trade'
  )
  ;[
    'bindtap="previewImages"',
    'bindchange="handleImageSwiperChange"',
    'ds-num',
    'detail.typeLabel',
    'detail.badgeText',
    'detail.stateLabel',
    'bindtap="openAuthorProfile"',
    '<section-title',
    'bindtap="copyValue"',
    'bindtap="callPhone"',
    'open-type="share"',
    '<empty-state category="error">',
    'bindtap="retryLoad"'
  ].forEach((token) =>
    assert.ok(tradeDetailBranch.includes(token), `trade detail branch missing ${token}`)
  )
  assert.equal(tradeDetailBranch.includes('detail_card'), false)

  // 3. communityPublish.wxml rendered marketplace & lostandfound branches
  const publishWxml = read('pages/communityPublish/communityPublish.wxml')
  const marketPublishBranch = extractBlockBranch(
    publishWxml,
    '<block wx:elif="{{moduleId === \'marketplace\'}}">',
    'communityPublish marketplace'
  )
  ;[
    'secondhandTypeOptions',
    'data-field="secondhandTypeIndex"',
    'data-field="name"',
    'data-field="price"',
    'data-field="location"',
    'data-field="qq"',
    'data-field="phone"',
    'data-field="description"',
    'bindtap="chooseImages"',
    'bindtap="previewUploadImage"',
    'catchtap="removeImage"',
    'bindtap="submitPublish"',
    'bindtap="retryLoadEdit"'
  ].forEach((token) =>
    assert.ok(marketPublishBranch.includes(token), `marketplace publish branch missing ${token}`)
  )

  const lostPublishBranch = extractBlockBranch(
    publishWxml,
    '<block wx:elif="{{moduleId === \'lostandfound\'}}">',
    'communityPublish lostandfound'
  )
  ;[
    'lostFoundModeOptions',
    'bindtap="selectLostFoundMode"',
    'lostFoundItemOptions',
    'data-field="lostFoundItemIndex"',
    'data-field="name"',
    'data-field="location"',
    'data-field="qq"',
    'data-field="wechat"',
    'data-field="phone"',
    'data-field="description"',
    'bindtap="chooseImages"',
    'bindtap="previewUploadImage"',
    'catchtap="removeImage"',
    'bindtap="submitPublish"',
    'bindtap="retryLoadEdit"'
  ].forEach((token) =>
    assert.ok(lostPublishBranch.includes(token), `lostandfound publish branch missing ${token}`)
  )

  // 4. communityCenter.wxml rendered trade branch
  const centerWxml = read('pages/communityCenter/communityCenter.wxml')
  const tradeCenterBranch = extractBlockBranch(
    centerWxml,
    "<block wx:elif=\"{{moduleId === 'marketplace' || moduleId === 'lostandfound'}}\">",
    'communityCenter trade'
  )
  ;[
    '<surface-card>',
    'v4-underline-tabs',
    'bindtap="switchTab"',
    'ds-list-row',
    'bindtap="openDetail"',
    'catchtap="handleAction"',
    'bindtap="loadMoreCenter"',
    'v4-fab',
    'bindtap="openPublish"',
    '<empty-state category="error">',
    'bindtap="retryLoad"'
  ].forEach((token) =>
    assert.ok(tradeCenterBranch.includes(token), `trade center branch missing ${token}`)
  )

  // 5. Copy tone check across all 6 locales (zh-CN/zh-TW formal, zh-HK colloquial Cantonese)
  const zhCN = JSON.parse(read('locales/zh-CN.json'))
  const zhTW = JSON.parse(read('locales/zh-TW.json'))
  const zhHK = JSON.parse(read('locales/zh-HK.json'))

  assertColloquialCantonese(
    zhHK.community.list.noResultsWithKeyword,
    zhTW.community.list.noResultsWithKeyword,
    'community.list.noResultsWithKeyword',
    /搵唔到.*嘅/
  )
  assert.ok(zhHK.community.list.noResultsWithKeyword.includes('{{keyword}}'))
  assertColloquialCantonese(
    zhHK.community.list.noResultsTitle,
    zhTW.community.list.noResultsTitle,
    'community.list.noResultsTitle',
    /搵唔到/
  )
  assertColloquialCantonese(
    zhHK.community.list.noResultsHint,
    zhTW.community.list.noResultsHint,
    'community.list.noResultsHint',
    /轉返|試吓/
  )
  assertColloquialCantonese(
    zhHK.community.list.clearFilter,
    zhTW.community.list.clearFilter,
    'community.list.clearFilter',
    /咗/
  )
  assertColloquialCantonese(
    zhHK.community.list.loadFailedTitle,
    zhTW.community.list.loadFailedTitle,
    'community.list.loadFailedTitle',
    /唔/
  )
  assertColloquialCantonese(
    zhHK.community.list.loadFailedHint,
    zhTW.community.list.loadFailedHint,
    'community.list.loadFailedHint',
    /吓|啦/
  )
  assertColloquialCantonese(
    zhHK.community.list.loadMoreFailed,
    zhTW.community.list.loadMoreFailed,
    'community.list.loadMoreFailed',
    /唔|撳|吓/
  )
  assertColloquialCantonese(
    zhHK.community.detail.copiedToast,
    zhTW.community.detail.copiedToast,
    'community.detail.copiedToast',
    /咗/
  )
  assertColloquialCantonese(
    zhHK.community.detail.loadFailedTitle,
    zhTW.community.detail.loadFailedTitle,
    'community.detail.loadFailedTitle',
    /唔/
  )
  assert.equal(zhCN.community.list.allItems, '全部物品')
  assert.equal(zhTW.community.list.allItems, '全部物品')
})

test('my posts handlers propagate request failure to communityCenter error state with retry (never empty list)', async () => {
  for (const moduleId of ['marketplace', 'lostandfound']) {
    let requestResponses = [{ success: false, data: null }]
    const { page } = mountPage(CENTER_PAGE, {
      requestService: {
        request() {
          const next = requestResponses.shift()
          return Promise.resolve(next || { success: false, data: null })
        }
      },
      userApi: {
        getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } })
      }
    })

    page.onLoad({ module: moduleId })
    await flush()

    assert.equal(
      page.data.loadFailed,
      true,
      `${moduleId} must show error state on {success:false,data:null}`
    )
    assert.equal(page.data.loading, false)
    assert.equal(page.data.activeItems.length, 0)
    assert.ok(page.data.loadErrorText.length > 0)

    // Multi-page failure on page 2 must also fail instead of returning partial success
    requestResponses = [
      {
        success: true,
        data:
          moduleId === 'marketplace'
            ? {
                doing: [{ id: 1, name: '键盘', price: 10 }],
                sold: [],
                off: [],
                hasMore: true,
                nextStart: 10
              }
            : {
                lost: [{ id: 1, name: '校园卡' }],
                found: [],
                didfound: [],
                hasMore: true,
                nextStart: 10
              }
      },
      { success: false, data: null, message: 'page 2 down' }
    ]
    await page.retryLoad()
    assert.equal(page.data.loadFailed, true)
    assert.equal(page.data.loadErrorText, 'page 2 down')

    // Retry succeeds -> clears error state and populates items
    requestResponses = [
      {
        success: true,
        data:
          moduleId === 'marketplace'
            ? { doing: [{ id: 101, name: '机械键盘', price: 168 }], sold: [], off: [] }
            : { lost: [{ id: 201, name: '校园卡', location: '一饭' }], found: [], didfound: [] }
      }
    ]
    await page.retryLoad()
    assert.equal(page.data.loadFailed, false)
    assert.equal(page.data.activeItems.length, 1)
  }
})

test('marketplace keyword + category and lostandfound itemType do not show no-results while more pages exist', async () => {
  // 1. Marketplace keyword + category: page 1 (10 items) all in other category, page 2 has a match
  const starts = []
  let feedImpl = (moduleId, options) => {
    starts.push(options.start)
    if (options.start === 0) {
      return Promise.resolve({
        success: true,
        data: Array.from({ length: 10 }, (_, idx) => ({
          id: idx + 1,
          name: `其他分类商品 ${idx + 1}`,
          price: 20 + idx,
          type: 2,
          location: '南苑'
        }))
      })
    }
    return Promise.resolve({
      success: true,
      data: [{ id: 808, name: '高数真题教材', price: 15, type: 8, location: '图书馆' }]
    })
  }

  const { page } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        return feedImpl(moduleId, options)
      }
    }
  })

  page.onLoad({ module: 'marketplace' })
  await flush()
  starts.length = 0

  // Select category 8 (tab index 9 = 图书教材) and search with keyword
  page.switchTab({ currentTarget: { dataset: { index: 9 } } })
  await flush()
  starts.length = 0

  page.handleSearchInput({ detail: { value: '高数' } })
  page.submitSearch()
  await flush()

  assert.deepEqual(starts, [0, 10])
  assert.equal(page.data.items.length, 1)
  assert.equal(page.data.items[0].id, 808)
  assert.equal(page.data.finished, true)
  assert.equal(page.data.loaded, true)

  // 2. When non-matching pages exceed auto-load cap (finished stays false), template must show loadMore and NOT no-results
  starts.length = 0
  feedImpl = (moduleId, options) => {
    starts.push(options.start)
    if (options.start < 60) {
      return Promise.resolve({
        success: true,
        data: Array.from({ length: 10 }, (_, idx) => ({
          id: options.start + idx + 1,
          name: `电脑配件 ${options.start + idx + 1}`,
          price: 50,
          type: 2,
          location: '北区'
        }))
      })
    }
    return Promise.resolve({
      success: true,
      data: [{ id: 909, name: '第7页匹配教材', price: 18, type: 8, location: '图书馆' }]
    })
  }

  page.handleSearchInput({ detail: { value: '教材' } })
  page.submitSearch()
  await flush()

  assert.equal(page.data.items.length, 0)
  assert.equal(page.data.finished, false)
  assert.equal(page.data.loaded, true)

  const listWxml = read('pages/communityList/communityList.wxml')
  const marketBranch = extractBlockBranch(
    listWxml,
    '<block wx:elif="{{moduleId === \'marketplace\'}}">',
    'marketplace'
  )
  const noResultsCond = marketBranch.match(
    /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="no-results">/
  )
  assert.ok(noResultsCond, 'marketplace must guard no-results state')
  assert.equal(
    vm.runInNewContext(noResultsCond[1], page.data),
    false,
    'no-results must not render while finished=false'
  )
  const moreActionsCond = marketBranch.match(
    /class="trade_v4_state trade_v4_more_actions" wx:elif="\{\{([^}]+)\}\}"/
  )
  assert.ok(
    moreActionsCond,
    'marketplace must provide load-more action when !finished and 0 filtered items'
  )
  assert.equal(vm.runInNewContext(moreActionsCond[1], page.data), true)

  // Tapping the load-more button (through its WXML binding) loads page 7 and reveals the match
  const loadMoreHandler = extractLoadMoreHandler(marketBranch, 'marketplace')
  assert.equal(typeof page[loadMoreHandler], 'function')
  await page[loadMoreHandler]({ currentTarget: { dataset: {} } })
  assert.equal(page.data.items.length, 1)
  assert.equal(page.data.items[0].id, 909)
  assert.equal(page.data.finished, true)

  const lfBranch = extractBlockBranch(
    listWxml,
    '<block wx:elif="{{moduleId === \'lostandfound\'}}">',
    'lostandfound'
  )
  assert.equal(extractLoadMoreHandler(lfBranch, 'lostandfound'), loadMoreHandler)

  // 3. Lost-and-found itemType filter while more pages exist auto-loads until match found
  const lfStarts = []
  const { page: lfPage } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        lfStarts.push(options.start)
        if (options.start === 0) {
          return Promise.resolve({
            success: true,
            data: Array.from({ length: 10 }, (_, idx) => ({
              id: 300 + idx,
              name: `手机 ${idx}`,
              lostType: 0,
              itemType: 0,
              state: 0,
              location: '一饭'
            }))
          })
        }
        return Promise.resolve({
          success: true,
          data: [
            { id: 350, name: '宿舍钥匙', lostType: 0, itemType: 5, state: 0, location: '南苑' }
          ]
        })
      }
    }
  })
  lfPage.onLoad({ module: 'lostandfound' })
  await flush()
  assert.equal(lfPage.data.finished, false)
  lfPage.selectItemType({ currentTarget: { dataset: { value: 5 } } })
  await flush()
  assert.deepEqual(lfStarts, [0, 10])
  assert.equal(lfPage.data.items.length, 1)
  assert.equal(lfPage.data.items[0].id, 350)
})

test('pull-down refresh is enabled per page json (not globally) and stops indicator on load end', async () => {
  const appJson = JSON.parse(read('app.json'))
  assert.notEqual(
    appJson.window && appJson.window.enablePullDownRefresh,
    true,
    'enablePullDownRefresh must not be enabled globally in app.json'
  )

  const batchPages = [
    'pages/communityList/communityList',
    'pages/communityCenter/communityCenter',
    'pages/communityDetail/communityDetail',
    'pages/communityPublish/communityPublish'
  ]
  for (const base of batchPages) {
    const js = read(`${base}.js`)
    const pageJson = JSON.parse(read(`${base}.json`))
    if (/onPullDownRefresh\s*:/.test(js)) {
      assert.equal(
        pageJson.enablePullDownRefresh,
        true,
        `${base}.json must enable enablePullDownRefresh because ${base}.js implements onPullDownRefresh`
      )
    }
  }

  // communityList stops the indicator only after the request finishes, on success and failure
  let listDeferred = null
  let listDeferredEnabled = false
  const { page: listPage, calls: listCalls } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed() {
        if (!listDeferredEnabled) {
          return Promise.resolve({
            success: true,
            data: [{ id: 1, name: '键盘', price: 100, type: 2 }]
          })
        }
        listDeferred = createDeferred()
        return listDeferred.promise
      }
    }
  })
  listPage.onLoad({ module: 'marketplace' })
  await flush()
  listDeferredEnabled = true
  for (const outcome of [
    { success: true, data: [{ id: 1, name: '键盘', price: 100, type: 2 }] },
    { success: false, message: 'refresh error' }
  ]) {
    const before = listCalls.stopPullDownRefresh
    const pending = listPage.onPullDownRefresh()
    assert.equal(
      listCalls.stopPullDownRefresh,
      before,
      'list must not stop the indicator before the request finishes'
    )
    listDeferred.resolve(outcome)
    await pending
    assert.equal(listCalls.stopPullDownRefresh, before + 1)
  }

  // communityCenter stops the indicator only after the request finishes, on success and failure
  let centerDeferred = null
  let centerDeferredEnabled = false
  const { page: centerPage, calls: centerCalls } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter() {
        if (!centerDeferredEnabled) {
          return Promise.resolve({ success: true, data: { doing: [], sold: [], off: [] } })
        }
        centerDeferred = createDeferred()
        return centerDeferred.promise
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } }) }
  })
  centerPage.onLoad({ module: 'marketplace' })
  await flush()
  centerDeferredEnabled = true
  for (const outcome of [
    { success: true, data: { doing: [], sold: [], off: [] } },
    { success: false, message: 'center refresh error' }
  ]) {
    const before = centerCalls.stopPullDownRefresh
    const pending = centerPage.onPullDownRefresh()
    assert.equal(
      centerCalls.stopPullDownRefresh,
      before,
      'center must not stop the indicator before the request finishes'
    )
    centerDeferred.resolve(outcome)
    await pending
    assert.equal(centerCalls.stopPullDownRefresh, before + 1)
  }
})

test('communityCenter pull-down leaves social modules untouched (stops indicator only)', async () => {
  const requests = []
  const { page, calls } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        requests.push(options.start)
        return Promise.resolve({
          success: true,
          data: Array.from({ length: options.start === 0 ? 20 : 5 }, (_, idx) => ({
            id: options.start * 10 + idx + 1,
            type: 0,
            content: `树洞内容 ${options.start}-${idx + 1}`,
            publishTime: '2026-03-15 10:00',
            timer: 0
          }))
        })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })

  page.onLoad({ module: 'secret' })
  await flush()
  await page.loadMoreCenter()
  assert.deepEqual(requests, [0, 20])
  assert.equal(page.data.activeItems.length, 25)
  const idsBefore = page.data.activeItems.map((item) => item.id)
  const pageStartBefore = page.data.pageStart
  const hasMoreBefore = page.data.hasMore

  const stopsBefore = calls.stopPullDownRefresh
  const navLoadingBefore = calls.showNavLoading
  await page.onPullDownRefresh()

  assert.deepEqual(requests, [0, 20], 'secret pull-down must not issue a request')
  assert.equal(calls.stopPullDownRefresh, stopsBefore + 1)
  assert.equal(calls.showNavLoading, navLoadingBefore)
  assert.deepEqual(
    page.data.activeItems.map((item) => item.id),
    idsBefore
  )
  assert.equal(page.data.pageStart, pageStartBefore)
  assert.equal(page.data.hasMore, hasMoreBefore)
  assert.equal(page.data.loading, false)
})

test('refresh failure while items are already shown keeps items and shows visible retry banner that reloads', async () => {
  const listWxml = read('pages/communityList/communityList.wxml')

  for (const moduleId of ['marketplace', 'lostandfound']) {
    const initialItems = Array.from({ length: 10 }, (_, idx) =>
      moduleId === 'marketplace'
        ? { id: idx + 1, name: `商品 ${idx + 1}`, price: 20 + idx, type: 2, location: '南苑' }
        : {
            id: idx + 1,
            name: `失物 ${idx + 1}`,
            lostType: 0,
            itemType: 1,
            state: 0,
            location: '一饭'
          }
    )
    let mode = 'initial'
    const { page } = mountPage(LIST_PAGE, {
      communityApi: {
        getFeed() {
          if (mode === 'initial') {
            return Promise.resolve({ success: true, data: initialItems })
          }
          if (mode === 'fail') {
            return Promise.resolve({ success: false, message: 'refresh offline' })
          }
          return Promise.resolve({
            success: true,
            data: [
              moduleId === 'marketplace'
                ? { id: 99, name: '刷新后的商品', price: 88, type: 2, location: '北区' }
                : {
                    id: 99,
                    name: '刷新后的失物',
                    lostType: 0,
                    itemType: 1,
                    state: 0,
                    location: '图书馆'
                  }
            ]
          })
        }
      }
    })

    page.onLoad({ module: moduleId })
    await flush()
    assert.equal(page.data.items.length, 10)

    mode = 'fail'
    await page.onPullDownRefresh()
    assert.equal(
      page.data.items.length,
      10,
      `${moduleId} must keep existing items on refresh failure`
    )
    assert.equal(page.data.loadFailed, true)
    assert.equal(page.data.loadMoreFailed, false)
    assert.equal(page.data.loading, false)
    assert.equal(page.data.loadErrorText, 'refresh offline')

    const branch = extractBlockBranch(
      listWxml,
      `<block wx:elif="{{moduleId === '${moduleId}'}}">`,
      moduleId
    )
    const banner = extractRetryBanner(branch, moduleId)
    assert.equal(banner.handler, 'retryLoad', `${moduleId} banner must bind retryLoad`)
    assert.equal(evalCondition(banner.condition, page.data), true)
    const contentCond = branch.match(
      /class="(?:trade_v4_goods_grid|ds-list)"\s+wx:if="\{\{([^}]+)\}\}"/
    )
    assert.ok(contentCond, `${moduleId} must render the item list`)
    assert.equal(evalCondition(contentCond[1], page.data), true, `${moduleId} list stays visible`)
    const fullPageError = branch.match(
      /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="error">/
    )
    assert.ok(fullPageError, `${moduleId} must keep a full-page error branch`)
    assert.equal(
      evalCondition(fullPageError[1], page.data),
      false,
      `${moduleId} full-page error must not replace existing items`
    )

    mode = 'recover'
    await page[banner.handler]()
    assert.equal(page.data.loadFailed, false)
    assert.equal(page.data.items.length, 1)
    assert.equal(page.data.items[0].id, 99)
    assert.equal(evalCondition(banner.condition, page.data), false)
  }

  // Also verify communityCenter keeps loaded items and shows retry banner when refresh fails
  const centerWxml = read('pages/communityCenter/communityCenter.wxml')
  const tradeCenterBranch = extractBlockBranch(
    centerWxml,
    "<block wx:elif=\"{{moduleId === 'marketplace' || moduleId === 'lostandfound'}}\">",
    'communityCenter trade'
  )
  const centerBanner = extractRetryBanner(tradeCenterBranch, 'communityCenter')
  assert.equal(centerBanner.handler, 'retryLoad')
  const centerLoadingCond = tradeCenterBranch.match(
    /<view class="trade_v4_state" wx:if="\{\{([^}]+)\}\}">/
  )
  const centerErrorCond = tradeCenterBranch.match(
    /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="error">/
  )
  const centerEmptyCond = tradeCenterBranch.match(
    /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="life">/
  )
  assert.ok(centerLoadingCond && centerErrorCond && centerEmptyCond)
  const elseStart = tradeCenterBranch.indexOf('<block wx:else>')
  assert.ok(elseStart !== -1 && elseStart < centerBanner.start, 'banner lives with the content')
  // index of the chain branch actually rendered; -1 means the wx:else content block
  const centerRenderedBranch = (data) =>
    [centerLoadingCond[1], centerErrorCond[1], centerEmptyCond[1]].findIndex((expr) =>
      evalCondition(expr, data)
    )
  let centerShouldFail = false
  const { page: centerPage } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter: () =>
        centerShouldFail
          ? Promise.resolve({ success: false, message: 'center refresh offline' })
          : Promise.resolve({
              success: true,
              data: {
                doing: [{ id: 101, name: '键盘', price: 100, location: '南苑' }],
                sold: [],
                off: []
              }
            })
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } }) }
  })
  centerPage.onLoad({ module: 'marketplace' })
  await flush()
  assert.equal(centerPage.data.activeItems.length, 1)
  centerShouldFail = true
  await centerPage.onPullDownRefresh()
  assert.equal(centerPage.data.activeItems.length, 1)
  assert.equal(centerPage.data.loadFailed, true)
  assert.equal(
    centerRenderedBranch(centerPage.data),
    -1,
    'center must render the content block, not a full-page state, when items exist'
  )
  assert.equal(evalCondition(centerBanner.condition, centerPage.data), true)
  centerShouldFail = false
  await centerPage[centerBanner.handler]()
  assert.equal(centerPage.data.loadFailed, false)
  assert.equal(evalCondition(centerBanner.condition, centerPage.data), false)
})

test('marketplace keyword + category refresh keeps shown items until every follow-up page succeeds', async () => {
  const otherCategory = (start) =>
    Array.from({ length: 10 }, (_, idx) => ({
      id: start + idx + 1,
      name: `其他分类商品 ${start + idx + 1}`,
      price: 20,
      type: 2,
      location: '南苑'
    }))
  const matchBook = { id: 101, name: '高数教材', price: 15, type: 8, location: '图书馆' }
  let mode = 'initial'
  const starts = []
  const { page } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        starts.push(options.start)
        if (mode === 'initial') {
          return Promise.resolve({ success: true, data: [matchBook] })
        }
        if (options.start === 0) {
          return Promise.resolve({ success: true, data: otherCategory(0) })
        }
        if (mode === 'fail-second') {
          return Promise.resolve({ success: false, message: 'second page offline' })
        }
        if (mode === 'throw-second') {
          return Promise.reject(new Error('second page network error'))
        }
        return Promise.resolve({ success: true, data: [{ ...matchBook, id: 202 }] })
      }
    }
  })

  page.onLoad({ module: 'marketplace' })
  await flush()
  page.switchTab({ currentTarget: { dataset: { index: 9 } } })
  await flush()
  page.handleSearchInput({ detail: { value: '高数' } })
  page.submitSearch()
  await flush()
  assert.deepEqual(
    page.data.items.map((item) => item.id),
    [101]
  )

  const listWxml = read('pages/communityList/communityList.wxml')
  const branch = extractBlockBranch(
    listWxml,
    '<block wx:elif="{{moduleId === \'marketplace\'}}">',
    'marketplace'
  )
  const banner = extractRetryBanner(branch, 'marketplace')
  const fullPageError = branch.match(/wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="error">/)

  for (const failMode of ['fail-second', 'throw-second']) {
    mode = failMode
    starts.length = 0
    await page.onPullDownRefresh()
    assert.deepEqual(starts, [0, 10])
    assert.deepEqual(
      page.data.items.map((item) => item.id),
      [101],
      `${failMode} keeps old items`
    )
    assert.equal(page.data.loadFailed, true)
    assert.equal(evalCondition(banner.condition, page.data), true)
    assert.equal(evalCondition(fullPageError[1], page.data), false)
  }

  mode = 'recover'
  await page[banner.handler]()
  assert.deepEqual(
    page.data.items.map((item) => item.id),
    [202]
  )
  assert.equal(page.data.loadFailed, false)
})

test('my posts refresh failure restores paging so load more never re-appends the same items', async () => {
  let mode = 'initial'
  const starts = []
  const { page } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        starts.push(options.start)
        if (mode === 'fail') {
          return Promise.resolve({ success: false, message: 'center offline' })
        }
        if (mode === 'throw') {
          return Promise.reject(new Error('center network error'))
        }
        return Promise.resolve({
          success: true,
          data: {
            doing: [{ id: 101, name: '键盘', price: 100, location: '南苑' }],
            sold: [],
            off: []
          }
        })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } }) }
  })

  page.onLoad({ module: 'marketplace' })
  await flush()
  assert.deepEqual(
    page.data.activeItems.map((item) => item.id),
    [101]
  )
  const pagingBefore = { pageStart: page.data.pageStart, hasMore: page.data.hasMore }
  assert.equal(pagingBefore.hasMore, false)

  for (const failMode of ['fail', 'throw']) {
    mode = failMode
    await page.onPullDownRefresh()
    assert.equal(page.data.loadFailed, true)
    assert.equal(page.data.hasMore, pagingBefore.hasMore, `${failMode} restores hasMore`)
    assert.equal(page.data.pageStart, pagingBefore.pageStart, `${failMode} restores pageStart`)
  }

  starts.length = 0
  mode = 'initial'
  await page.loadMoreCenter()
  assert.deepEqual(starts, [], 'load more must not request when there are no more pages')
  assert.deepEqual(
    page.data.activeItems.map((item) => item.id),
    [101]
  )

  // Even if the server returns an already shown id, appending dedupes by id
  page.setData({ hasMore: true })
  await page.loadMoreCenter()
  assert.deepEqual(
    page.data.activeItems.map((item) => item.id),
    [101]
  )
})

test('shared communityCenter preserves secret module pagination after leaving and returning during loadMore', async () => {
  const requests = []
  const { page } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        const deferred = createDeferred()
        requests.push({ moduleId, start: options.start, size: options.size, deferred })
        return deferred.promise
      }
    },
    userApi: {
      getProfile: () => Promise.resolve({ success: true, data: {} })
    }
  })

  const makeSecrets = (prefix, count) =>
    Array.from({ length: count }, (_, idx) => ({
      id: prefix * 100 + idx + 1,
      type: 0,
      content: `树洞内容 ${prefix}-${idx + 1}`,
      publishTime: '2026-03-15 10:00',
      timer: 0
    }))

  // 1. Initial load (start: 0) + initial onShow
  page.onLoad({ module: 'secret' })
  page.onShow()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].start, 0)
  requests[0].deferred.resolve({ success: true, data: makeSecrets(1, 20) })
  await flush()
  assert.equal(page.data.activeItems.length, 20)
  assert.equal(page.data.pageStart, 20)
  assert.equal(page.data.hasMore, true)
  assert.equal(page.data.loadingMore, false)

  // 2. Start loading page 2 (start: 20)
  page.loadMoreCenter()
  assert.equal(requests.length, 2)
  assert.equal(requests[1].start, 20)
  assert.equal(page.data.loadingMore, true)

  // 3. Leave and return -> onShow reloads page 1 (start: 0)
  page.onShow()
  assert.equal(requests.length, 3)
  assert.equal(requests[2].start, 0)
  requests[2].deferred.resolve({ success: true, data: makeSecrets(2, 20) })
  await flush()
  assert.equal(page.data.activeItems.length, 20)
  assert.equal(page.data.loadingMore, false)

  // 4. Stale page 2 response arrives later -> must NOT leave loadingMore stuck or append stale items
  requests[1].deferred.resolve({ success: true, data: makeSecrets(9, 20) })
  await flush()
  assert.equal(page.data.loadingMore, false)
  assert.equal(page.data.activeItems.length, 20)
  assert.equal(page.data.activeItems[0].id, 201)

  // 5. Tapping load more again MUST issue start: 20 and append page 2
  page.loadMoreCenter()
  assert.deepEqual(
    requests.map((r) => r.start),
    [0, 20, 0, 20]
  )
  requests[3].deferred.resolve({ success: true, data: makeSecrets(3, 5) })
  await flush()
  assert.equal(page.data.activeItems.length, 25)
  assert.equal(page.data.loadingMore, false)
  assert.equal(page.data.hasMore, false)
})

test('communityCenter summaryProfile is written only by the latest load (stale profile response cannot overwrite newer)', async () => {
  const centerRequests = []
  const profileRequests = []

  const { page } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter() {
        const deferred = createDeferred()
        centerRequests.push(deferred)
        return deferred.promise
      }
    },
    userApi: {
      getProfile() {
        const deferred = createDeferred()
        profileRequests.push(deferred)
        return deferred.promise
      }
    }
  })

  page.onLoad({ module: 'marketplace' })
  page.retryLoad()
  assert.equal(centerRequests.length, 2)
  assert.equal(profileRequests.length, 2)

  // Load #2 resolves first with newer nickname
  centerRequests[1].resolve({ success: true, data: { doing: [], sold: [], off: [] } })
  profileRequests[1].resolve({
    success: true,
    data: { nickname: '新昵称', introduction: '最新简介', avatar: '/img/new.png' }
  })
  await flush()
  assert.equal(page.data.summaryProfile.nickname, '新昵称')

  // Stale load #1 resolves afterwards with older nickname -> must NOT overwrite
  centerRequests[0].resolve({ success: true, data: { doing: [], sold: [], off: [] } })
  profileRequests[0].resolve({
    success: true,
    data: { nickname: '旧昵称', introduction: '旧简介', avatar: '/img/old.png' }
  })
  await flush()
  assert.equal(page.data.summaryProfile.nickname, '新昵称')
  assert.equal(page.data.summaryProfile.introduction, '最新简介')
})

test('marketplace mock state transitions place 0 in off-shelf tab, 1 in selling tab, and 2 in sold tab', async () => {
  let mockRouter = null
  let token = ''
  const pendingRequests = new Set()

  function parseFormData(raw) {
    if (!raw || typeof raw !== 'string') return raw || {}
    return Object.fromEntries(new URLSearchParams(raw).entries())
  }

  function trackRequest(promise) {
    pendingRequests.add(promise)
    promise
      .finally(() => {
        pendingRequests.delete(promise)
      })
      .catch(() => {})
    return promise
  }

  async function waitForMockIdle() {
    for (let i = 0; i < 10; i += 1) {
      await flush()
      if (!pendingRequests.size) return
      await Promise.allSettled(Array.from(pendingRequests))
    }
  }

  const mockRequest = {
    request(opts) {
      return trackRequest(
        mockRouter.handleRequest({
          path: opts.url,
          method: opts.method || 'GET',
          data: parseFormData(opts.data),
          sessionToken: token,
          header: { 'Accept-Language': 'zh-CN' }
        })
      )
    }
  }
  const mockRequestForm = {
    requestForm: mockRequest.request,
    postForm: (url, data) => mockRequest.request({ url, method: 'POST', data })
  }

  const { page } = mountPage(CENTER_PAGE, {
    requestService: mockRequest,
    requestFormService: mockRequestForm,
    userApi: {
      getProfileOptions: () => Promise.resolve({ success: true, data: {} }),
      getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } })
    }
  })

  clearModule(MOCK_DATA)
  clearModule(MOCK_COMMUNITY)
  clearModule(MOCK_INDEX)
  mockRouter = require(MOCK_INDEX)
  const mockData = require(MOCK_DATA)
  const loginRes = await mockRouter.handleRequest({
    path: '/api/auth/login',
    method: 'POST',
    data: {
      username: mockData.MOCK_ACCOUNT_DATA.username,
      password: mockData.MOCK_ACCOUNT_DATA.password
    }
  })
  assert.equal(loginRes.success, true)
  token = loginRes.data.token

  page.onLoad({ module: 'marketplace' })
  await waitForMockIdle()
  // Seed check: 101 (state 1) -> doing, 103 (state 0) -> off, 104 (state 2) -> sold
  assert.deepEqual(
    page.data.itemsByTab.doing.map((item) => item.id),
    [101]
  )
  assert.deepEqual(
    page.data.itemsByTab.off.map((item) => item.id),
    [103]
  )
  assert.deepEqual(
    page.data.itemsByTab.sold.map((item) => item.id),
    [104]
  )

  // Click 下架 (state:0) on item 101 -> lands in off-shelf tab, NOT sold
  page.handleAction({ currentTarget: { dataset: { action: 'state:0', id: 101 } } })
  await waitForMockIdle()
  page.switchTab({ currentTarget: { dataset: { key: 'off' } } })
  assert.ok(
    page.data.activeItems.some((item) => item.id === 101),
    'off-shelf (state:0) must place item 101 in off tab'
  )
  assert.equal(
    page.data.itemsByTab.sold.some((item) => item.id === 101),
    false,
    'off-shelf (state:0) must not place item 101 in sold tab'
  )

  // Relist (state:1) on item 101 -> returns to doing tab
  page.handleAction({ currentTarget: { dataset: { action: 'state:1', id: 101 } } })
  await waitForMockIdle()
  page.switchTab({ currentTarget: { dataset: { key: 'doing' } } })
  assert.ok(
    page.data.activeItems.some((item) => item.id === 101),
    'relist (state:1) must return item 101 to doing tab'
  )

  // Click 已售出 (state:2) on item 101 -> lands in sold tab, NOT off
  page.handleAction({ currentTarget: { dataset: { action: 'state:2', id: 101 } } })
  await waitForMockIdle()
  page.switchTab({ currentTarget: { dataset: { key: 'sold' } } })
  assert.ok(
    page.data.activeItems.some((item) => item.id === 101),
    'sold (state:2) must place item 101 in sold tab'
  )
  assert.equal(
    page.data.itemsByTab.off.some((item) => item.id === 101),
    false,
    'sold (state:2) must not place item 101 in off tab'
  )
})

test('communityCenter refreshI18n keeps every loaded page and load-more continues at the right offset', async () => {
  const requests = []
  const { page } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        requests.push({ moduleId, start: options.start })
        if (moduleId === 'marketplace') {
          return Promise.resolve({
            success: true,
            data: {
              doing: [{ id: 1, name: '键盘', price: 10, location: '南苑' }],
              sold: [],
              off: []
            }
          })
        }
        return Promise.resolve({
          success: true,
          data:
            options.start === 0
              ? Array.from({ length: 20 }, (_, i) => ({
                  id: i + 1,
                  type: 0,
                  content: `p1-${i}`,
                  timer: 0
                }))
              : Array.from({ length: 20 }, (_, i) => ({
                  id: 100 + i,
                  type: 0,
                  content: `p2-${i}`,
                  timer: 0
                }))
        })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })

  // secret: two pages, then a language/theme refresh on show
  page.onLoad({ module: 'secret' })
  await flush()
  assert.equal(page.data.activeItems.length, 20)
  await page.loadMoreCenter()
  assert.equal(page.data.activeItems.length, 40)
  assert.equal(page.data.pageStart, 40)
  page.refreshI18n()
  assert.equal(page.data.activeItems.length, 40, 'refreshI18n must keep every loaded page')
  assert.equal(page.data.activeItems[39].id, 119)
  await page.loadMoreCenter()
  assert.deepEqual(
    requests.map((r) => r.start),
    [0, 20, 40]
  )

  // marketplace (aggregated object payload): refresh keeps all tab items and offers no further page
  const { page: market } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        requests.push({ moduleId, start: options.start })
        return Promise.resolve({
          success: true,
          data: {
            doing: [{ id: 1, name: '键盘', price: 10, location: '南苑' }],
            sold: [{ id: 2, name: '雨伞', price: 5, location: '北苑' }],
            off: []
          }
        })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })
  const before = requests.length
  market.onLoad({ module: 'marketplace' })
  await flush()
  market.refreshI18n()
  assert.equal(market.data.itemsByTab.doing.length, 1)
  assert.equal(market.data.itemsByTab.sold.length, 1)
  await market.loadMoreCenter()
  assert.equal(requests.length, before + 1, 'aggregated trade payload has no further page')
})

test('communityDetail keeps the loaded detail visible when comments fail afterwards', async () => {
  const { page } = mountPage(DETAIL_PAGE, {
    communityApi: {
      getDetail: () =>
        Promise.resolve({
          success: true,
          data: { id: 7, type: 0, content: '树洞正文', publishTime: '2026-03-15 10:00' }
        }),
      getComments: () => {
        throw new Error('comments offline')
      }
    },
    socialAvatar: { resolve: (url) => Promise.resolve(url) }
  })
  page.onLoad({ module: 'secret', id: '7' })
  await flush()
  await flush()
  assert.ok(page.data.detail, 'detail must stay rendered')
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loading, false)
})

test('communityList pull-down leaves social modules untouched (stops indicator only)', async () => {
  const requests = []
  const { page, calls } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        requests.push(options)
        return Promise.resolve({
          success: true,
          data: Array.from({ length: 20 }, (_, idx) => ({
            id: idx + 1,
            type: 0,
            content: `树洞内容 ${idx + 1}`,
            publishTime: '2026-03-15 10:00',
            timer: 0
          }))
        })
      }
    }
  })

  page.onLoad({ module: 'secret' })
  await flush()
  const requestsBefore = requests.length
  assert.ok(requestsBefore >= 1)
  const itemsBefore = JSON.stringify(page.data.items)
  const pageBefore = page.data.currentPage
  const finishedBefore = page.data.finished

  const stopsBefore = calls.stopPullDownRefresh
  await page.onPullDownRefresh()

  assert.equal(requests.length, requestsBefore, 'secret pull-down must not issue a request')
  assert.equal(calls.stopPullDownRefresh, stopsBefore + 1)
  assert.equal(JSON.stringify(page.data.items), itemsBefore)
  assert.equal(page.data.currentPage, pageBefore)
  assert.equal(page.data.finished, finishedBefore)
})

test('marketplace create submits every field with mapped category and uploaded images; invalid form blocks the call', async () => {
  const published = []
  const { page, calls } = mountPage(PUBLISH_PAGE, {
    communityApi: {
      publish(moduleId, payload) {
        published.push({ moduleId, payload })
        return Promise.resolve({ success: true })
      }
    },
    uploadService: {
      uploadLocalFilesByPresignedUrl: (files) =>
        Promise.resolve(files.map((_, i) => `upload/${i}.jpg`)),
      uploadLocalFileByPresignedUrl: () => Promise.resolve('upload/0.jpg')
    }
  })
  page.onLoad({ module: 'marketplace' })
  await flush()

  page.submitPublish()
  await flush()
  assert.equal(published.length, 0, 'empty form must not call the API')
  assert.ok(calls.topTips.length > 0)

  const setField = (field, value) =>
    page.setFieldValue({ currentTarget: { dataset: { field } }, detail: { value } })
  setField('name', ' 机械键盘 ')
  setField('price', '88.5')
  setField('location', '南区 3 栋')
  setField('qq', '654321')
  setField('phone', '13900139000')
  setField('description', '青轴，九成新')
  page.chooseImages()
  assert.equal(page.data.images.length, 1)

  // Invalid (bad price) must still block
  setField('price', 'abc')
  const tipsBefore = calls.topTips.length
  page.submitPublish()
  await flush()
  assert.equal(published.length, 0, 'invalid price must not call the API')
  assert.ok(calls.topTips.length > tipsBefore)
  setField('price', '88.5')

  page.handlePickerChange({
    currentTarget: { dataset: { field: 'secondhandTypeIndex' } },
    detail: { value: 8 }
  })
  const expectedType = page.data.secondhandTypeOptions[8].value
  page.submitPublish()
  await flush()

  assert.equal(published.length, 1)
  assert.equal(published[0].moduleId, 'marketplace')
  assert.deepEqual(published[0].payload, {
    name: '机械键盘',
    description: '青轴，九成新',
    price: 88.5,
    location: '南区 3 栋',
    type: expectedType,
    qq: '654321',
    phone: '13900139000',
    imageKeys: ['upload/0.jpg']
  })
})

test('lostandfound edit submits every field with mapped lostType/itemType, keeps images, and validation blocks the call', async () => {
  const updated = []
  const { page, calls } = mountPage(PUBLISH_PAGE, {
    communityApi: {
      updateLostAndFoundItem(id, payload) {
        updated.push({ id, payload })
        return Promise.resolve({ success: true })
      },
      getCenter() {
        return Promise.resolve({
          success: true,
          data: {
            lost: [
              {
                id: 201,
                name: '校园卡',
                description: '蓝色卡套',
                location: '图书馆',
                lostType: 0,
                itemType: 1,
                qq: '123456',
                wechat: 'wx_1',
                phone: '13800138000',
                pictureURL: ['/img/card.png']
              }
            ],
            found: [],
            didfound: []
          }
        })
      }
    },
    uploadService: {
      uploadLocalFilesByPresignedUrl: () => Promise.resolve([]),
      uploadLocalFileByPresignedUrl: () => Promise.resolve('x')
    }
  })
  page.onLoad({ module: 'lostandfound', mode: 'edit', id: '201' })
  await flush()
  assert.equal(page.data.form.name, '校园卡')
  assert.equal(page.data.images.length, 1)

  const setField = (field, value) =>
    page.setFieldValue({ currentTarget: { dataset: { field } }, detail: { value } })

  // Blank required field blocks the update
  setField('name', '   ')
  const tipsBefore = calls.topTips.length
  page.submitPublish()
  await flush()
  assert.equal(updated.length, 0, 'invalid edit must not call the API')
  assert.ok(calls.topTips.length > tipsBefore)

  setField('name', ' 校园卡（新） ')
  setField('description', '蓝色卡套，已补办')
  setField('location', '二教 B201')
  setField('qq', '777888')
  setField('wechat', 'wx_new')
  setField('phone', '13700137000')
  page.selectLostFoundMode({ currentTarget: { dataset: { index: 1 } } })
  page.handlePickerChange({
    currentTarget: { dataset: { field: 'lostFoundItemIndex' } },
    detail: { value: 7 }
  })
  const expectedLostType = page.data.lostFoundModeOptions[1].value
  const expectedItemType = page.data.lostFoundItemOptions[7].value
  page.submitPublish()
  await flush()

  assert.equal(updated.length, 1)
  assert.equal(updated[0].id, '201')
  assert.deepEqual(updated[0].payload, {
    name: '校园卡（新）',
    description: '蓝色卡套，已补办',
    location: '二教 B201',
    lostType: expectedLostType,
    itemType: expectedItemType,
    qq: '777888',
    wechat: 'wx_new',
    phone: '13700137000'
  })
  assert.equal(page.data.images.length, 1, 'existing image is preserved on edit')
})
