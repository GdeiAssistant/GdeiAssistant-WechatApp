const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'))
const scenery = require('../utils/scenery.js')
const navBar = require('../utils/nav-bar.js')
const social = require('../utils/social.js')
const { getCommunityModules } = require('../constants/community.js')

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8')
}

function withGlobals(t, values) {
  const previous = {}
  Object.keys(values).forEach((key) => {
    previous[key] = global[key]
    global[key] = values[key]
  })
  t.after(() => {
    Object.keys(previous).forEach((key) => {
      if (previous[key] === undefined) delete global[key]
      else global[key] = previous[key]
    })
  })
}

test('every page draws its own header, because the native navigation bar is off', () => {
  assert.equal(app.window.navigationStyle, 'custom')
  const pages = app.pages.concat(
    app.subpackages
      .filter((pkg) => pkg.root.startsWith('subpackages/') && !pkg.root.endsWith('location'))
      .flatMap((pkg) => pkg.pages.map((page) => pkg.root + '/' + page))
  )
  pages.forEach((page) => {
    const wxml = read(page + '.wxml')
    const own = ['pages/index/index', 'pages/login/login'].includes(page)
    assert.match(wxml, own ? /<lingnan-scene\b/ : /<page-bar\b/, `${page} has no header`)
    // The header holds the back button, so loading or failing must never hide it.
    assert.doesNotMatch(wxml, /<page-bar[^>]*wx:(?:if|elif|else)/, page)
  })
})

test('every module has its own landmark and the artwork is in the package', () => {
  const landmarks = getCommunityModules().map(
    (moduleConfig) => scenery.MODULE_BANNERS[moduleConfig.id].landmark
  )
  assert.equal(new Set(landmarks).size, landmarks.length)
  Object.keys(scenery.LANDMARKS).forEach((landmark) => {
    ;['light', 'dark'].forEach((theme) => {
      const view = scenery.getBannerView({ landmark, theme })
      assert.ok(fs.existsSync(path.join(ROOT, view.artUrl)), view.artUrl)
    })
  })
})

test('landmarks named in templates exist and other pages may go without one', () => {
  const files = app.pages
    .concat(app.subpackages.flatMap((pkg) => pkg.pages.map((page) => pkg.root + '/' + page)))
    .map((page) => page + '.wxml')
    .filter((file) => fs.existsSync(path.join(ROOT, file)))
  files.forEach((file) => {
    for (const match of read(file).matchAll(/<page-bar[^>]*landmark="([^"]+)"/g)) {
      assert.ok(scenery.LANDMARKS[match[1]], `${file}: unknown landmark ${match[1]}`)
    }
  })
  const plain = scenery.getBannerView({ theme: 'light' })
  assert.equal(plain.artUrl, '')
  assert.equal(plain.textStyle, '')
})

test('every scene palette has its artwork', () => {
  ;['day', 'dusk', 'night'].forEach((palette) => {
    const files = ['street', 'chenjiaci', 'rams-far'].map((name) => `${name}-${palette}`)
    files.push(palette === 'night' ? 'tower-night' : `tower-far-${palette}`)
    files.forEach((name) => {
      assert.ok(fs.existsSync(path.join(ROOT, 'image/scenery', name + '.svg')), name)
    })
  })
})

test('the header follows the capsule and falls back when it cannot be measured', (t) => {
  withGlobals(t, {
    wx: {
      getWindowInfo: () => ({ statusBarHeight: 47, windowWidth: 390 }),
      getMenuButtonBoundingClientRect: () => ({ top: 51, height: 32, left: 296 })
    }
  })
  assert.deepEqual(navBar.getNavMetrics(), {
    statusBarHeight: 47,
    barHeight: 40,
    navHeight: 87,
    capsuleSpace: 102
  })
  global.wx = {}
  assert.deepEqual(navBar.getNavMetrics(), {
    statusBarHeight: 20,
    barHeight: 44,
    navHeight: 64,
    capsuleSpace: 96
  })
})

test('back returns to the previous page, or home when a share card opened this one', (t) => {
  const calls = []
  let pages = [{}, {}]
  withGlobals(t, {
    wx: {
      navigateBack: () => calls.push('back'),
      switchTab: (options) => calls.push(options.url)
    },
    getCurrentPages: () => pages
  })
  navBar.goBack()
  pages = [{}]
  navBar.goBack()
  assert.deepEqual(calls, ['back', '/pages/index/index'])
})

test('conversation times read as a clock today and as a date otherwise', () => {
  const now = Date.UTC(2026, 11, 25, 5, 0)
  assert.equal(social.formatListTime('2026-12-25T12:30:00+08:00', now), '12:30')
  // 23:50 in Beijing is still yesterday even though it is the same day in UTC.
  assert.equal(social.formatListTime('2026-12-24T23:50:00+08:00', now), '12-24')
  assert.equal(social.formatListTime('2025-12-31T08:00:00+08:00', now), '2025-12-31')
  assert.equal(social.formatListTime('', now), '')
  assert.equal(social.formatListTime('not a date', now), '')
})

test('the header spinner follows requests until the last listener leaves', () => {
  const navLoading = require('../utils/nav-loading.js')
  const seen = []
  const stop = navLoading.subscribe((busy) => seen.push(busy))
  navLoading.show()
  navLoading.show()
  assert.equal(navLoading.isBusy(), true)
  navLoading.hide()
  stop()
  navLoading.show()
  navLoading.hide()
  assert.deepEqual(seen, [true, false])
})
