const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { setImmediate } = require('node:timers')

const { clearModule, freshRequire, stubModule } = require('./module.js')

const ROOT = path.resolve(__dirname, '..', '..')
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

module.exports = {
  read,
  flush,
  createDeferred,
  detectArchStyle,
  extractBlockBranch,
  assertColloquialCantonese,
  extractLoadMoreHandler,
  extractRetryBanner,
  evalCondition,
  setupWx,
  mountPage,
  ROOT,
  COMMUNITY_CONSTANTS,
  PROFILE_CONSTANTS,
  COMMUNITY_API,
  REQUEST_SERVICE,
  REQUEST_FORM_SERVICE,
  USER_API,
  UPLOAD_SERVICE,
  SOCIAL_AVATAR,
  MOCK_INDEX,
  MOCK_COMMUNITY,
  MOCK_DATA,
  PAGE_UTILS,
  THEME_UTIL,
  LIST_PAGE,
  DETAIL_PAGE,
  PUBLISH_PAGE,
  CENTER_PAGE,
  MARKETPLACE_HANDLER,
  LOSTANDFOUND_HANDLER,
  SECRET_HANDLER,
  HK_COLLOQUIAL_RE,
  FORMAL_WRITTEN_RE
}
