const path = require('node:path')
const test = require('node:test')
const assert = require('node:assert/strict')

const { clearModule } = require('./helpers/module.js')

const ROOT = path.resolve(__dirname, '..')
const THEME_MODULE = path.join(ROOT, 'utils/theme.js')
const PAGE_UTIL_MODULE = path.join(ROOT, 'utils/page.js')

function setupThemeEnv(options) {
  const opts = options || {}
  const storage = Object.assign({}, opts.storage || {})
  let systemTheme = opts.systemTheme || 'light'
  const navCalls = []
  const bgCalls = []
  let themeChangeHandler = null

  const prevWx = global.wx
  const prevGetApp = global.getApp
  const prevGetCurrentPages = global.getCurrentPages

  const appInstance = {
    globalData: {
      theme: 'light',
      fontScaleStep: 1
    }
  }
  const pages = opts.pages || []

  global.wx = {
    getStorageSync(key) {
      return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : ''
    },
    setStorageSync(key, value) {
      storage[key] = value
    },
    removeStorageSync(key) {
      delete storage[key]
    },
    getAppBaseInfo() {
      return { theme: systemTheme }
    },
    getSystemInfoSync() {
      return { theme: systemTheme }
    },
    setNavigationBarColor(payload) {
      navCalls.push(payload)
    },
    setBackgroundColor(payload) {
      bgCalls.push(payload)
    },
    onThemeChange(handler) {
      themeChangeHandler = handler
    }
  }
  global.getApp = function () {
    return appInstance
  }
  global.getCurrentPages = function () {
    return pages
  }

  clearModule(THEME_MODULE)
  clearModule(PAGE_UTIL_MODULE)
  const themeUtil = require(THEME_MODULE)
  const pageUtil = require(PAGE_UTIL_MODULE)

  return {
    themeUtil,
    pageUtil,
    storage,
    navCalls,
    bgCalls,
    appInstance,
    triggerThemeChange(theme) {
      systemTheme = theme
      if (themeChangeHandler) {
        themeChangeHandler({ theme })
      }
    },
    restore() {
      clearModule(THEME_MODULE)
      clearModule(PAGE_UTIL_MODULE)
      if (prevWx === undefined) {
        delete global.wx
      } else {
        global.wx = prevWx
      }
      if (prevGetApp === undefined) {
        delete global.getApp
      } else {
        global.getApp = prevGetApp
      }
      if (prevGetCurrentPages === undefined) {
        delete global.getCurrentPages
      } else {
        global.getCurrentPages = prevGetCurrentPages
      }
    }
  }
}

test('theme defaults to light mode with the single Lingnan palette and paper chrome', function (t) {
  const env = setupThemeEnv()
  t.after(env.restore)

  assert.equal(env.themeUtil.getThemeClass(), 'theme-light')
  assert.equal(env.themeUtil.getThemeColor(), '#2F6B4F')
  assert.equal(typeof env.themeUtil.getThemeAccent, 'undefined')
  assert.equal(typeof env.themeUtil.setThemeAccent, 'undefined')

  const pageData = {}
  const mockPage = {
    setData(patch) {
      Object.assign(pageData, patch)
    }
  }
  env.themeUtil.applyTheme(mockPage)

  assert.equal(pageData.themeClass, 'theme-light')
  assert.equal('themeAccent' in pageData, false)
  assert.equal(pageData.themeColor, '#2F6B4F')
  assert.equal(pageData.isDarkTheme, false)
  assert.equal(env.navCalls[0].backgroundColor, '#FBF4EC')
  assert.equal(env.navCalls[0].frontColor, '#000000')
  assert.equal(env.bgCalls[0].backgroundColor, '#FBF4EC')
})

test('light, dark and system modes resolve to the Lingnan primary and background', function (t) {
  const env = setupThemeEnv({ storage: { themeMode: 'light' } })
  t.after(env.restore)

  env.themeUtil.setThemeMode('light')
  const lightData = {}
  env.themeUtil.applyTheme({
    setData(patch) {
      Object.assign(lightData, patch)
    }
  })
  assert.equal(lightData.themeClass, 'theme-light')
  assert.equal(lightData.themeColor, '#2F6B4F')
  assert.equal(lightData.isDarkTheme, false)

  env.themeUtil.setThemeMode('dark')
  const darkData = {}
  env.pageUtil.applyTheme({
    setData(patch) {
      Object.assign(darkData, patch)
    }
  })
  assert.equal(darkData.themeClass, 'theme-dark')
  assert.equal(darkData.themeColor, '#7DBF9E')
  assert.equal(darkData.isDarkTheme, true)
  assert.equal(env.navCalls[env.navCalls.length - 1].backgroundColor, '#15130F')
  assert.equal(env.navCalls[env.navCalls.length - 1].frontColor, '#ffffff')
  assert.equal(env.bgCalls[env.bgCalls.length - 1].backgroundColor, '#15130F')
})

test('a stored legacy accent is cleared and never affects the theme', function (t) {
  const pageData = {}
  const activePage = {
    setData(patch) {
      Object.assign(pageData, patch)
    }
  }
  const env = setupThemeEnv({
    storage: { themeMode: 'system', themeAccent: 'kapok' },
    systemTheme: 'light',
    pages: [activePage]
  })
  t.after(env.restore)

  assert.equal(env.themeUtil.getThemeClass(), 'theme-light')
  assert.equal(env.themeUtil.getThemeColor(), '#2F6B4F')

  env.themeUtil.clearLegacyAccent()
  assert.equal('themeAccent' in env.storage, false)
  env.themeUtil.clearLegacyAccent()
  assert.equal(env.storage.themeMode, 'system')

  env.themeUtil.initThemeListener()
  env.triggerThemeChange('dark')

  assert.equal(env.appInstance.globalData.theme, 'dark')
  assert.equal(pageData.themeClass, 'theme-dark')
  assert.equal(pageData.themeColor, '#7DBF9E')
})
