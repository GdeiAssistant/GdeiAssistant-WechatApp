const assert = require('node:assert/strict')
const path = require('node:path')

const { clearModule, stubModule } = require('./module.js')
const tradeHarness = require('./trade-harness.js')

const ROOT = tradeHarness.ROOT

function createMeRuntime(options) {
  const opts = options || {}
  const storage = Object.assign({ locale: opts.locale || 'zh-CN' }, opts.storage || {})
  const calls = {
    navigateTo: [],
    switchTab: [],
    reLaunch: [],
    showModal: [],
    showToast: [],
    setNavigationBarTitle: [],
    setNavigationBarColor: [],
    setBackgroundColor: [],
    stopPullDownRefresh: 0,
    topTips: []
  }
  const modalConfirm = opts.modalConfirm !== false
  let currentTabBar = null

  const prevGlobals = {
    wx: global.wx,
    Page: global.Page,
    Component: global.Component,
    getApp: global.getApp
  }

  const appInstance = {
    globalData: {
      locale: storage.locale || 'zh-CN',
      theme: opts.theme || 'light',
      fontScaleStep: 1
    }
  }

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
      return { theme: opts.systemTheme || 'light' }
    },
    getSystemInfoSync() {
      return { theme: opts.systemTheme || 'light', language: storage.locale || 'zh-CN' }
    },
    setNavigationBarTitle(o) {
      calls.setNavigationBarTitle.push(o && o.title)
    },
    setNavigationBarColor(o) {
      calls.setNavigationBarColor.push(o)
    },
    setBackgroundColor(o) {
      calls.setBackgroundColor.push(o)
    },
    showNavigationBarLoading() {},
    hideNavigationBarLoading() {},
    stopPullDownRefresh() {
      calls.stopPullDownRefresh += 1
    },
    showLoading() {},
    hideLoading() {},
    showToast(o) {
      calls.showToast.push(o)
    },
    showModal(o) {
      calls.showModal.push(o)
      if (o && typeof o.success === 'function') {
        o.success({ confirm: modalConfirm, cancel: !modalConfirm })
      }
    },
    navigateTo(o) {
      calls.navigateTo.push(o && o.url)
    },
    switchTab(o) {
      calls.switchTab.push(o && o.url)
    },
    reLaunch(o) {
      calls.reLaunch.push(o && o.url)
    },
    onThemeChange() {}
  }

  global.getApp = function () {
    return appInstance
  }

  const stubs = Object.assign({}, opts.stubs || {})
  Object.keys(stubs).forEach(function (relPath) {
    stubModule(path.join(ROOT, relPath), stubs[relPath])
  })

  if (!stubs['utils/i18n.js']) {
    clearModule(path.join(ROOT, 'utils/i18n.js'))
  }
  if (!stubs['utils/theme.js']) {
    clearModule(path.join(ROOT, 'utils/theme.js'))
  }
  if (!stubs['utils/tab-bar.js']) {
    clearModule(path.join(ROOT, 'utils/tab-bar.js'))
  }
  if (!stubs['utils/page.js']) {
    stubModule(path.join(ROOT, 'utils/page.js'), {
      runWithNavigationLoading(ctx, task, runtimeOptions) {
        const loadingKey = runtimeOptions && runtimeOptions.loadingKey
        if (loadingKey) {
          ctx.setData({ [loadingKey]: true })
        }
        return Promise.resolve()
          .then(task)
          .finally(function () {
            if (loadingKey) {
              ctx.setData({ [loadingKey]: false })
            }
          })
      },
      showTopTips(ctx, message) {
        calls.topTips.push(message)
        ctx.setData({ errorMessage: message })
      }
    })
  }

  function applyPatch(target, patch) {
    Object.keys(patch || {}).forEach(function (key) {
      if (key.indexOf('.') !== -1) {
        const parts = key.split('.')
        let cursor = target
        while (parts.length > 1) {
          const part = parts.shift()
          cursor[part] = cursor[part] || {}
          cursor = cursor[part]
        }
        cursor[parts[0]] = patch[key]
      } else {
        target[key] = patch[key]
      }
    })
  }

  function mountComponent(relPath) {
    let config = null
    global.Component = function (def) {
      config = def
    }
    const fullPath = path.join(ROOT, relPath)
    clearModule(fullPath)
    require(fullPath)
    assert.ok(config, `${relPath} did not register Component`)
    const comp = Object.create(config.methods || {})
    comp.data = JSON.parse(JSON.stringify(config.data || {}))
    comp.setData = function (patch) {
      applyPatch(comp.data, patch)
    }
    if (config.lifetimes && typeof config.lifetimes.attached === 'function') {
      config.lifetimes.attached.call(comp)
    }
    return comp
  }

  function mountPage(relPath) {
    let config = null
    global.Page = function (def) {
      config = def
    }
    const fullPath = path.join(ROOT, relPath)
    clearModule(fullPath)
    require(fullPath)
    assert.ok(config, `${relPath} did not register Page`)
    const page = Object.create(config)
    page.data = JSON.parse(JSON.stringify(config.data || {}))
    page.setData = function (patch) {
      applyPatch(page.data, patch)
    }
    page.getTabBar = function () {
      return currentTabBar
    }
    return page
  }

  function restore() {
    Object.keys(stubs).forEach(function (relPath) {
      clearModule(path.join(ROOT, relPath))
    })
    clearModule(path.join(ROOT, 'utils/page.js'))
    clearModule(path.join(ROOT, 'utils/i18n.js'))
    clearModule(path.join(ROOT, 'utils/theme.js'))
    clearModule(path.join(ROOT, 'utils/tab-bar.js'))
    Object.keys(prevGlobals).forEach(function (key) {
      if (prevGlobals[key] === undefined) {
        delete global[key]
      } else {
        global[key] = prevGlobals[key]
      }
    })
  }

  return {
    storage,
    calls,
    appInstance,
    mountComponent,
    mountPage,
    setTabBar(bar) {
      currentTabBar = bar
    },
    restore
  }
}

module.exports = {
  ROOT,
  read: tradeHarness.read,
  flush: tradeHarness.flush,
  createDeferred: tradeHarness.createDeferred,
  detectArchStyle: tradeHarness.detectArchStyle,
  assertColloquialCantonese: tradeHarness.assertColloquialCantonese,
  evalCondition: tradeHarness.evalCondition,
  createMeRuntime
}
