const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { setImmediate } = require('node:timers')

const { freshRequire } = require('./helpers/module.js')

const ROOT = path.resolve(__dirname, '..')
const schedule = require(path.join(ROOT, 'utils/schedule.js'))
const checklist = require(path.join(ROOT, 'utils/home-checklist.js'))
const mockData = require(path.join(ROOT, 'mock/mock-data.js'))
const features = require(path.join(ROOT, 'constants/features.js'))
const CONFIG_MODULE = path.join(ROOT, 'config/index.js')

const EXPECTED_PE_URL =
  'https://open.weixin.qq.com/connect/oauth2/authorize?appid=wxa2d196aa4b8a7600&redirect_uri=http%3A%2F%2F5itsn.com%2FWeixin%2FOAuth2%2FUserInfoCallback&response_type=code&scope=snsapi_userinfo&state=TestUrlTestResult&connect_redirect=1#wechat_redirect'

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8')
}

function beijingInstant(year, month, day, hour, minute) {
  return Date.UTC(year, month - 1, day, hour - 8, minute || 0, 0)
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

const MONDAY_COURSES = [
  {
    column: 0,
    row: 0,
    length: 2,
    scheduleName: '高等数学 A2',
    scheduleTeacher: '王老师',
    scheduleLocation: '教学楼 A301'
  },
  {
    column: 0,
    row: 2,
    length: 2,
    scheduleName: '大学英语 III',
    scheduleTeacher: '陈老师',
    scheduleLocation: '教学楼 C402'
  },
  {
    column: 0,
    row: 4,
    length: 2,
    scheduleName: '移动应用开发',
    scheduleTeacher: '李老师',
    scheduleLocation: '实验楼 B204'
  }
]

test('next-class selection handles before first, during, between, and after last course', () => {
  const seed = mockData.getSectionTimes()

  // Before first course (08:00 Beijing time, Monday 2026-12-07)
  const beforeFirst = schedule.selectTodayCourseSummary(
    MONDAY_COURSES,
    beijingInstant(2026, 12, 7, 8, 0),
    'zh-CN',
    seed
  )
  assert.equal(beforeFirst.firstClass.scheduleName, '高等数学 A2')
  assert.equal(beforeFirst.firstClass.eyebrow, '下一节课 · 08:30')
  assert.equal(beforeFirst.allClassesEnded, false)
  assert.equal(beforeFirst.otherClasses.length, 2)
  assert.equal(beforeFirst.nextReevaluateAt, beijingInstant(2026, 12, 7, 10, 0))

  // During first course (09:30, before period 2 ends at 10:00)
  const duringFirst = schedule.selectTodayCourseSummary(
    MONDAY_COURSES,
    beijingInstant(2026, 12, 7, 9, 30),
    'zh-CN',
    seed
  )
  assert.equal(duringFirst.firstClass.scheduleName, '高等数学 A2')
  assert.equal(duringFirst.nextReevaluateAt, beijingInstant(2026, 12, 7, 10, 0))

  // Exactly at end of first course (10:00) -> advances to second course (periods 3-4, 10:20-11:50)
  const betweenCourses = schedule.selectTodayCourseSummary(
    MONDAY_COURSES,
    beijingInstant(2026, 12, 7, 10, 0),
    'zh-CN',
    seed
  )
  assert.equal(betweenCourses.firstClass.scheduleName, '大学英语 III')
  assert.equal(betweenCourses.firstClass.eyebrow, '下一节课 · 10:20')
  assert.equal(betweenCourses.otherClasses.length, 1)
  assert.equal(betweenCourses.otherClasses[0].scheduleName, '移动应用开发')
  assert.equal(betweenCourses.allClassesEnded, false)
  assert.equal(betweenCourses.nextReevaluateAt, beijingInstant(2026, 12, 7, 11, 50))

  // Between second and third course (13:00) -> selects period 5-6 (14:30-16:00 on haizhu)
  const afternoon = schedule.selectTodayCourseSummary(
    MONDAY_COURSES,
    beijingInstant(2026, 12, 7, 13, 0),
    'zh-CN',
    seed
  )
  assert.equal(afternoon.firstClass.scheduleName, '移动应用开发')
  assert.equal(afternoon.firstClass.eyebrow, '下一节课 · 14:30')
  assert.equal(afternoon.otherClasses.length, 0)
  assert.equal(afternoon.nextReevaluateAt, beijingInstant(2026, 12, 7, 16, 0))

  // Uses defaultCampus: switching defaultCampus to huadu changes period 5 start/end to 14:00-15:30
  const huaduSeed = Object.assign({}, seed, { defaultCampus: 'huadu' })
  const huaduAfternoon = schedule.selectTodayCourseSummary(
    MONDAY_COURSES,
    beijingInstant(2026, 12, 7, 13, 0),
    'zh-CN',
    huaduSeed
  )
  assert.equal(huaduAfternoon.firstClass.eyebrow, '下一节课 · 14:00')
  assert.equal(huaduAfternoon.nextReevaluateAt, beijingInstant(2026, 12, 7, 15, 30))

  // After last course (16:00 and 21:00) -> allClassesEnded = true, firstClass = null
  ;[beijingInstant(2026, 12, 7, 16, 0), beijingInstant(2026, 12, 7, 21, 0)].forEach((instant) => {
    const afterLast = schedule.selectTodayCourseSummary(MONDAY_COURSES, instant, 'zh-CN', seed)
    assert.equal(afterLast.firstClass, null)
    assert.equal(afterLast.allClassesEnded, true)
    assert.equal(afterLast.todayCount, 3)
    assert.deepEqual(afterLast.otherClasses, [])
    assert.equal(afterLast.nextReevaluateAt, null)
  })
})

test('next-class selection falls back to today first course on unknown period times or missing section-times', () => {
  const seed = mockData.getSectionTimes()
  const lateEvening = beijingInstant(2026, 12, 7, 22, 0)

  // Period 11-12 is not listed in section-times -> fallback
  const withUnknownPeriod = MONDAY_COURSES.concat([
    {
      column: 0,
      row: 10,
      length: 2,
      scheduleName: '晚间拓展课',
      scheduleLocation: '教学楼 D101'
    }
  ])
  const unknownFallback = schedule.selectTodayCourseSummary(
    withUnknownPeriod,
    lateEvening,
    'zh-CN',
    seed
  )
  assert.equal(unknownFallback.firstClass.scheduleName, '高等数学 A2')
  assert.equal(unknownFallback.firstClass.eyebrow, '今日第一节')
  assert.equal(unknownFallback.allClassesEnded, false)
  assert.equal(unknownFallback.nextReevaluateAt, null)

  // Missing / null / invalid section-times -> fallback
  ;[null, undefined, {}, { defaultCampus: 'unknown', campuses: seed.campuses }].forEach((bad) => {
    const fallback = schedule.selectTodayCourseSummary(MONDAY_COURSES, lateEvening, 'zh-CN', bad)
    assert.equal(fallback.firstClass.scheduleName, '高等数学 A2')
    assert.equal(fallback.firstClass.eyebrow, '今日第一节')
    assert.equal(fallback.allClassesEnded, false)
    assert.equal(fallback.nextReevaluateAt, null)
  })
})

test('home page caches section-times for the session, schedules one re-evaluation at course end, and falls back on endpoint failure', async () => {
  function createHarness(options) {
    const opts = options || {}
    let definition = null
    let sectionTimesCalls = 0
    const scheduledTimers = []
    const clearedTimers = []
    let nextTimerId = 1

    const context = {
      Page: (page) => {
        definition = page
      },
      Promise,
      setTimeout: (fn, delay) => {
        const id = nextTimerId++
        scheduledTimers.push({ id, fn, delay })
        return id
      },
      clearTimeout: (id) => {
        clearedTimers.push(id)
      },
      wx: {
        request() {},
        setNavigationBarTitle() {},
        navigateTo() {},
        switchTab() {},
        setStorageSync() {},
        onAppShow() {},
        offAppShow() {}
      },
      require: (moduleName) => {
        if (moduleName.includes('constants/features')) return { getSystemActions: () => [] }
        if (moduleName.includes('constants/storage')) return {}
        if (moduleName.includes('services/auth')) {
          return {
            getSessionToken: () => 'session-token-1',
            logout: () => Promise.resolve(),
            clearSession() {}
          }
        }
        if (moduleName.includes('services/data-source')) return { isMockMode: () => true }
        if (moduleName.includes('services/apis/campus')) {
          return {
            getCardInfo: () => Promise.resolve({ success: false }),
            getSchedule: () =>
              Promise.resolve({
                success: true,
                data: { week: 14, scheduleList: MONDAY_COURSES }
              }),
            getSectionTimes: () => {
              sectionTimesCalls += 1
              return opts.sectionTimesResponder
                ? opts.sectionTimesResponder(sectionTimesCalls)
                : Promise.resolve({ success: true, data: mockData.getSectionTimes() })
            }
          }
        }
        if (moduleName.includes('services/apis/community')) {
          return { getCenter: () => Promise.resolve({ success: false }) }
        }
        if (moduleName.includes('services/apis/messages')) {
          return {
            getAnnouncementList: () => Promise.resolve({ success: true, data: [] }),
            getUnreadCount: () => Promise.resolve({ success: true, data: 0 })
          }
        }
        if (moduleName.includes('services/apis/social')) {
          return { getUnread: () => Promise.resolve({ success: true, data: { total: 0 } }) }
        }
        if (moduleName.includes('social-realtime')) return { ensureConnected() {} }
        if (moduleName.includes('services/apis/user')) {
          return {
            getAvatar: () => Promise.resolve({ success: false }),
            getProfile: () => Promise.resolve({ success: true, data: { nickname: '林知远' } })
          }
        }
        if (moduleName.includes('feature-config')) return { getHomeSections: () => [] }
        if (moduleName.includes('utils/theme')) return { applyTheme() {} }
        if (moduleName.includes('utils/tab-bar')) return { syncTabBar() {} }
        if (moduleName.includes('utils/i18n')) {
          return {
            getCurrentLocale: () => 'zh-CN',
            t: (key) => key,
            tReplace: (key) => key
          }
        }
        if (moduleName.includes('utils/schedule')) return schedule
        if (moduleName.includes('utils/home-checklist')) return checklist
        return {}
      }
    }

    vm.runInNewContext(read('pages/index/index.js'), context)
    const page = {
      ...definition,
      data: JSON.parse(JSON.stringify(definition.data)),
      setData(patch) {
        Object.assign(this.data, patch)
      }
    }

    return {
      page,
      scheduledTimers,
      clearedTimers,
      getSectionTimesCalls: () => sectionTimesCalls
    }
  }

  // Happy path: caches section-times, schedules timer for 10:00, advances when timer fires, cancels on hide
  const ok = createHarness()
  ok.page._now = beijingInstant(2026, 12, 7, 9, 50)
  ok.page.onLoad()
  ok.page.onShow()
  await flush()

  assert.equal(ok.getSectionTimesCalls(), 1)
  assert.equal(ok.page.data.firstClass.scheduleName, '高等数学 A2')
  assert.equal(ok.page.data.firstClass.eyebrow, '下一节课 · 08:30')
  assert.equal(ok.scheduledTimers.length, 1)
  assert.equal(ok.scheduledTimers[0].delay, 10 * 60 * 1000)

  // Re-showing home within same session reuses cached section-times
  ok.page.onShow()
  await flush()
  assert.equal(ok.getSectionTimesCalls(), 1)

  // Timer fires at 10:00 -> advances to second course and schedules next timer for 11:50
  const activeTimer = ok.scheduledTimers[ok.scheduledTimers.length - 1]
  ok.page._now = beijingInstant(2026, 12, 7, 10, 0)
  activeTimer.fn()
  assert.equal(ok.page.data.firstClass.scheduleName, '大学英语 III')
  assert.equal(ok.page.data.firstClass.eyebrow, '下一节课 · 10:20')
  const secondTimer = ok.scheduledTimers[ok.scheduledTimers.length - 1]
  assert.equal(secondTimer.delay, 110 * 60 * 1000)

  // Hiding the page cancels the pending timer
  ok.page.onHide()
  assert.ok(ok.clearedTimers.includes(secondTimer.id))
  ok.page.onUnload()

  // Endpoint failure -> falls back to "今日第一节" even in the evening
  const failed = createHarness({
    sectionTimesResponder: () => Promise.reject(new Error('network error'))
  })
  failed.page._now = beijingInstant(2026, 12, 7, 21, 0)
  failed.page.onLoad()
  failed.page.onShow()
  await flush()
  assert.equal(failed.page.data.firstClass.scheduleName, '高等数学 A2')
  assert.equal(failed.page.data.firstClass.eyebrow, '今日第一节')
  assert.equal(failed.page.data.allClassesEnded, false)
  assert.equal(failed.scheduledTimers.length, 0)
  failed.page.onUnload()

  // An invalid section-times payload is not remembered: the next home appearance retries
  const invalid = createHarness({
    sectionTimesResponder: (call) =>
      call === 1
        ? Promise.resolve({ success: true, data: {} })
        : Promise.resolve({ success: true, data: mockData.getSectionTimes() })
  })
  invalid.page._now = beijingInstant(2026, 12, 7, 9, 50)
  invalid.page.onLoad()
  invalid.page.onShow()
  await flush()
  assert.equal(invalid.getSectionTimesCalls(), 1)
  assert.equal(invalid.page.data.firstClass.eyebrow, '今日第一节')
  invalid.page.onShow()
  await flush()
  assert.equal(invalid.getSectionTimesCalls(), 2)
  assert.equal(invalid.page.data.firstClass.eyebrow, '下一节课 · 08:30')
  invalid.page.onUnload()
})

test('section-times service caches only validated responses', async () => {
  const { stubModule } = require('./helpers/module.js')
  let calls = 0
  const responses = [
    { success: true, data: {} },
    { success: false, message: 'nope' },
    { success: true, data: mockData.getSectionTimes() }
  ]
  stubModule(path.join(ROOT, 'services/request.js'), {
    request: () => Promise.resolve(responses[Math.min(calls++, responses.length - 1)])
  })
  stubModule(path.join(ROOT, 'services/auth.js'), { getSessionToken: () => 'tok' })
  stubModule(path.join(ROOT, 'services/data-source.js'), { getDataSourceMode: () => 'mock' })
  const campus = freshRequire(path.join(ROOT, 'services/apis/campus.js'))

  await campus.getSectionTimes()
  await campus.getSectionTimes()
  assert.equal(calls, 2, 'empty and failed responses must be re-requested')
  const valid = await campus.getSectionTimes()
  assert.equal(calls, 3)
  assert.equal(valid.data.defaultCampus, 'haizhu')
  await campus.getSectionTimes()
  assert.equal(calls, 3, 'a validated response is cached')
})

function createSparePage(querySpareRoom) {
  let definition = null
  global.wx = Object.assign({ getStorageSync() {} }, global.wx, {
    showNavigationBarLoading() {},
    hideNavigationBarLoading() {},
    setNavigationBarTitle() {}
  })
  global.getApp = () => ({ globalData: { locale: 'zh-CN' } })
  const context = {
    Page: (page) => {
      definition = page
    },
    Promise,
    wx: global.wx,
    require: (moduleName) => {
      if (moduleName.includes('services/apis/info')) return { querySpareRoom }
      if (moduleName.includes('utils/theme')) return { applyTheme() {} }
      if (moduleName.includes('utils/page')) {
        const real = require(path.join(ROOT, 'utils/page.js'))
        return Object.assign({}, real, {
          showTopTips: (page, message) => page.setData({ errorMessage: message })
        })
      }
      if (moduleName.includes('constants/spare'))
        return require(path.join(ROOT, 'constants/spare.js'))
      if (moduleName.includes('utils/i18n')) return require(path.join(ROOT, 'utils/i18n.js'))
      return {}
    }
  }
  vm.runInNewContext(read('pages/spare/spare.js'), context)
  const page = {
    ...definition,
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch) {
      Object.assign(this.data, patch)
    }
  }
  page.onShow()
  return page
}

function pick(page, field, value) {
  page.handlePickerChange({ currentTarget: { dataset: { field } }, detail: { value } })
}

test('empty classrooms: mock route applies the filters and a second query replaces the first result', async () => {
  const { clearModule, stubModule } = require('./helpers/module.js')
  const MOCK_DATA = path.join(ROOT, 'mock/mock-data.js')
  const store = {}
  global.wx = {
    getStorageSync: (key) => store[key],
    setStorageSync: (key, value) => {
      store[key] = value
    },
    removeStorageSync: (key) => {
      delete store[key]
    }
  }
  global.getApp = () => ({ globalData: { locale: 'zh-CN' } })
  clearModule(path.join(ROOT, 'constants/community.js'))
  clearModule(path.join(ROOT, 'constants/profile.js'))
  clearModule(MOCK_DATA)
  stubModule(path.join(ROOT, 'services/apis/user.js'), {
    getProfileOptions: () => Promise.resolve({ success: true, data: {} })
  })
  const router = freshRequire(path.join(ROOT, 'mock/index.js'))
  const account = require(MOCK_DATA).MOCK_ACCOUNT_DATA
  const login = await router.handleRequest({
    path: '/api/auth/login',
    method: 'POST',
    data: { username: account.username, password: account.password },
    header: { 'Accept-Language': 'zh-CN' }
  })
  const token = login.data.token

  const page = createSparePage((payload) =>
    router.handleRequest({
      path: '/api/spare/query',
      method: 'POST',
      data: payload,
      sessionToken: token,
      header: { 'Accept-Language': 'zh-CN' }
    })
  )
  const numbers = () =>
    (assert.ok(page.data.result, String(page.data.errorMessage)), page.data.result).map(
      (room) => room.number
    )

  pick(page, 'campusIndex', 1)
  page.submitQuery()
  await flush()
  await new Promise((done) => setTimeout(done, 500))
  assert.deepEqual(numbers(), ['A201', 'B305', 'E402'])

  pick(page, 'campusIndex', 2)
  page.submitQuery()
  await new Promise((done) => setTimeout(done, 500))
  assert.deepEqual(numbers(), ['H105'])

  pick(page, 'campusIndex', 1)
  page.setFieldValue({
    currentTarget: { dataset: { field: 'minSeating' } },
    detail: { value: '100' }
  })
  page.setFieldValue({
    currentTarget: { dataset: { field: 'maxSeating' } },
    detail: { value: '120' }
  })
  page.submitQuery()
  await new Promise((done) => setTimeout(done, 500))
  assert.deepEqual(numbers(), ['A201'])
})

test('empty classrooms: a slow earlier response never overwrites the latest query', async () => {
  const pending = []
  const page = createSparePage(
    (payload) =>
      new Promise((resolve) => {
        pending.push({ payload, resolve })
      })
  )
  pick(page, 'campusIndex', 1)
  page.submitQuery()
  pick(page, 'campusIndex', 2)
  page.submitQuery()
  await flush()
  assert.equal(pending.length, 2)
  pending[1].resolve({ success: true, data: [{ number: 'H105' }] })
  await flush()
  pending[0].resolve({ success: true, data: [{ number: 'A201' }] })
  await flush()
  assert.deepEqual(
    page.data.result.map((room) => room.number),
    ['H105']
  )
})

test('empty classrooms: every original filter stays editable on the results screen', () => {
  const wxml = read('pages/spare/spare.wxml')
  assert.doesNotMatch(wxml, /result\s*==\s*null/, 'filters must not be hidden by result state')
  ;[
    ['campusIndex', 'handlePickerChange'],
    ['roomTypeIndex', 'handlePickerChange'],
    ['weekDayIndex', 'handlePickerChange'],
    ['weekTypeIndex', 'handlePickerChange'],
    ['classPeriodIndex', 'handlePickerChange'],
    ['minSeating', 'setFieldValue'],
    ['maxSeating', 'setFieldValue']
  ].forEach(([field, handler]) => {
    assert.match(
      wxml,
      new RegExp(`data-field="${field}"[^>]*bind(?:change|input)="${handler}"`),
      `${field} control missing`
    )
    assert.ok(
      wxml.indexOf(`data-field="${field}"`) < wxml.indexOf('result != null'),
      `${field} must sit outside the results block`
    )
  })
})

test('grade page term and year switches are wired on the labelled elements', () => {
  const wxml = read('pages/grade/grade.wxml')
  ;[
    ['0', 'firstTerm'],
    ['1', 'secondTerm']
  ].forEach(([term, label]) => {
    const el = wxml.match(new RegExp(`<view[^>]*data-term="${term}"[^>]*>[^<]*</view>`))
    assert.ok(el, `term ${term} switch missing`)
    assert.match(el[0], /bindtap="termClick"/)
    assert.ok(el[0].includes(`{{t.${label}}}`), `term ${term} switch lost its ${label} label`)
  })
  const year = wxml.match(/<view[^>]*id="\{\{index\}\}"[^>]*>[^<]*<\/view>/)
  assert.ok(year && /bindtap="tabClick"/.test(year[0]) && year[0].includes('{{item}}'))
})

test('mock section-times seed matches backend GdeiAssistant #419 values', () => {
  const seed = mockData.getSectionTimes()
  assert.equal(seed.version, '2026.12.07')
  assert.equal(seed.effectiveFrom, '2026-09-01')
  assert.equal(seed.reference, true)
  assert.equal(seed.timeZone, 'Asia/Shanghai')
  assert.equal(seed.defaultCampus, 'haizhu')
  assert.equal(seed.campuses.length, 2)
  assert.equal(seed.campuses[0].id, 'haizhu')
  assert.equal(seed.campuses[0].name, '海珠校区')
  assert.equal(seed.campuses[0].periods.length, 10)
  assert.deepEqual(seed.campuses[0].periods[0], { number: 1, start: '08:30', end: '09:10' })
  assert.deepEqual(seed.campuses[0].periods[4], { number: 5, start: '14:30', end: '15:10' })
  assert.equal(seed.campuses[1].id, 'huadu')
  assert.equal(seed.campuses[1].name, '花都校区')
  assert.equal(seed.campuses[1].periods.length, 10)
  assert.deepEqual(seed.campuses[1].periods[4], { number: 5, start: '14:00', end: '14:40' })
  assert.deepEqual(seed.campuses[1].periods[9], { number: 10, start: '19:50', end: '20:30' })
})

test('PE external URL config constant matches web default and respects env override', (t) => {
  const prevEnv = process.env.VITE_PE_EXTERNAL_URL
  t.after(() => {
    if (prevEnv === undefined) {
      delete process.env.VITE_PE_EXTERNAL_URL
    } else {
      process.env.VITE_PE_EXTERNAL_URL = prevEnv
    }
    freshRequire(CONFIG_MODULE)
  })

  delete process.env.VITE_PE_EXTERNAL_URL
  const defaultConfig = freshRequire(CONFIG_MODULE)
  assert.equal(defaultConfig.DEFAULT_PE_EXTERNAL_URL, EXPECTED_PE_URL)
  assert.equal(defaultConfig.PE_EXTERNAL_URL, EXPECTED_PE_URL)
  assert.equal(defaultConfig.peExternalUrl, EXPECTED_PE_URL)

  process.env.VITE_PE_EXTERNAL_URL = 'https://example.test/pe-custom'
  const overriddenConfig = freshRequire(CONFIG_MODULE)
  assert.equal(overriddenConfig.peExternalUrl, 'https://example.test/pe-custom')
  assert.equal(overriddenConfig.DEFAULT_PE_EXTERNAL_URL, EXPECTED_PE_URL)
})

test('PE entry is registered in the campus study group and PE guide page copies the link via clipboard', () => {
  const peFeature = features.FEATURE_DEFS.find((item) => item.id === 'pe')
  assert.ok(peFeature, 'pe feature must be declared in FEATURE_DEFS')
  assert.equal(peFeature.page, '/subpackages/campus/pe/pe')
  assert.equal(peFeature.section, 'campus')

  const campusSection = features.SECTION_DEFS.find((section) => section.id === 'campus')
  assert.ok(campusSection.featureIds.includes('pe'), 'pe must be in campus section')

  const appJson = JSON.parse(read('app.json'))
  const campusSubpkg = appJson.subpackages.find((pkg) => pkg.root === 'subpackages/campus')
  assert.ok(campusSubpkg.pages.includes('pe/pe'), 'pe/pe must be registered in app.json')

  let definition = null
  let clipboardData = null
  let toastShown = null
  const context = {
    Page: (page) => {
      definition = page
    },
    wx: {
      setNavigationBarTitle() {},
      setClipboardData(opts) {
        clipboardData = opts.data
        if (typeof opts.success === 'function') opts.success()
      },
      showToast(opts) {
        toastShown = opts
      }
    },
    require: (moduleName) => {
      if (moduleName.includes('config/index')) return { peExternalUrl: EXPECTED_PE_URL }
      if (moduleName.includes('utils/theme')) return { applyTheme() {} }
      if (moduleName.includes('utils/i18n')) return { t: (key) => key }
      return {}
    }
  }
  vm.runInNewContext(read('subpackages/campus/pe/pe.js'), context)
  const page = {
    ...definition,
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch) {
      Object.assign(this.data, patch)
    }
  }
  page.onShow()
  page.copyLink()
  assert.equal(clipboardData, EXPECTED_PE_URL)
  assert.ok(toastShown)

  const peWxml = read('subpackages/campus/pe/pe.wxml')
  assert.match(peWxml, /bindtap="copyLink"/)
  assert.doesNotMatch(peWxml, /<web-view\b/)
  assert.doesNotMatch(peWxml, /qr/i)
})

test('grade page switches academic years and terms while computing honest summary counts', async () => {
  let definition = null
  const requestedYears = []
  const context = {
    Page: (page) => {
      definition = page
    },
    wx: {
      showNavigationBarLoading() {},
      hideNavigationBarLoading() {},
      setNavigationBarTitle() {}
    },
    require: (moduleName) => {
      if (moduleName.includes('services/apis/campus')) {
        return {
          getGrade(year) {
            requestedYears.push(year)
            return Promise.resolve({
              success: true,
              data: {
                year: year >= 0 ? year : 0,
                firstTermGPA: '3.62',
                firstTermGradeList: [
                  { gradeName: '高等数学', gradeScore: '92', gradeCredit: '4', gradeType: '必修' }
                ],
                secondTermGradeList: [
                  { gradeName: '数据结构', gradeScore: '94' },
                  { gradeName: '离散数学', gradeScore: '90' }
                ]
              }
            })
          }
        }
      }
      if (moduleName.includes('utils/i18n')) return require(path.join(ROOT, 'utils/i18n.js'))
      if (moduleName.includes('utils/theme')) return { applyTheme() {} }
      return { showModal() {} }
    }
  }

  vm.runInNewContext(read('pages/grade/grade.js'), context)
  const page = {
    ...definition,
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch) {
      Object.assign(this.data, patch)
    }
  }
  page.onLoad()
  await flush()

  assert.equal(page.data.activeTerm, 0)
  assert.equal(page.data.summaryValue, '3.62')
  assert.equal(page.data.activeGradeRows.length, 1)
  assert.equal(page.data.activeGradeRows[0].gradeName, '高等数学')

  // Switch to second term (no GPA returned -> falls back to course count '2')
  page.termClick({ currentTarget: { dataset: { term: '1' } } })
  assert.equal(page.data.activeTerm, 1)
  assert.equal(page.data.summaryValue, '2')
  assert.equal(page.data.activeGradeRows.length, 2)
  assert.equal(page.data.activeGradeRows[0].gradeName, '数据结构')

  // Switch academic year tab
  page.tabClick({ currentTarget: { id: '2' } })
  await flush()
  assert.deepEqual(requestedYears, [-1, 2])
})

test('all restyled phase-2a study templates use v4 primitives, preserve key actions, and contain no arch shapes', () => {
  const studyFiles = [
    'pages/schedule/schedule.wxml',
    'pages/schedule/schedule.wxss',
    'pages/grade/grade.wxml',
    'pages/grade/grade.wxss',
    'pages/spare/spare.wxml',
    'pages/spare/spare.wxss',
    'subpackages/campus/cet/cet.wxml',
    'subpackages/campus/cet/cet.wxss',
    'subpackages/campus/graduateExam/graduateExam.wxml',
    'subpackages/campus/graduateExam/graduateExam.wxss',
    'subpackages/campus/evaluate/evaluate.wxml',
    'subpackages/campus/evaluate/evaluate.wxss',
    'subpackages/campus/collection/collection.wxml',
    'subpackages/campus/collection/collection.wxss',
    'subpackages/campus/collectionDetail/collectionDetail.wxml',
    'subpackages/campus/collectionDetail/collectionDetail.wxss',
    'subpackages/campus/book/book.wxml',
    'subpackages/campus/book/book.wxss',
    'subpackages/campus/pe/pe.wxml',
    'subpackages/campus/pe/pe.wxss',
    'styles/v4.wxss'
  ]

  studyFiles.forEach((file) => {
    const content = read(file)
    assert.equal(detectArchStyle(content), false, `arch-shaped style detected in ${file}`)
    if (file.endsWith('.wxml')) {
      assert.doesNotMatch(content, /<motif-art\b/, `extra motif-art found in ${file}`)
    }
  })

  // Verify key actions/fields preserved on every restyled screen
  const spareWxml = read('pages/spare/spare.wxml')
  ;[
    'campusIndex',
    'roomTypeIndex',
    'weekDayIndex',
    'weekTypeIndex',
    'classPeriodIndex',
    'minSeating',
    'maxSeating',
    'submitQuery',
    'resetQuery'
  ].forEach((token) => assert.ok(spareWxml.includes(token), `spare.wxml missing ${token}`))

  const cetWxml = read('subpackages/campus/cet/cet.wxml')
  ;[
    'ticketNumber',
    'checkcode',
    'loadCheckcodeImage',
    'submitQuery',
    'saveTicketNumber',
    'loadSavedNumber',
    'resetQuery'
  ].forEach((token) => assert.ok(cetWxml.includes(token), `cet.wxml missing ${token}`))

  const gradWxml = read('subpackages/campus/graduateExam/graduateExam.wxml')
  ;[
    'name',
    'examNumber',
    'idNumber',
    'submitQuery',
    'resetQuery',
    'signUpNumber',
    'fourthScore'
  ].forEach((token) => assert.ok(gradWxml.includes(token), `graduateExam.wxml missing ${token}`))

  const evalWxml = read('subpackages/campus/evaluate/evaluate.wxml')
  ;['formSubmit', 'changeSwitch', 'formType="submit"'].forEach((token) =>
    assert.ok(evalWxml.includes(token), `evaluate.wxml missing ${token}`)
  )

  const collectionWxml = read('subpackages/campus/collection/collection.wxml')
  ;['/subpackages/campus/book/book', 'formSubmit', 'loadMore', 'collectionDetail'].forEach(
    (token) => assert.ok(collectionWxml.includes(token), `collection.wxml missing ${token}`)
  )

  const bookWxml = read('subpackages/campus/book/book.wxml')
  ;['onPasswordInput', 'openRenewDialog', 'confirmRenew', 'closeRenewDialog'].forEach((token) =>
    assert.ok(bookWxml.includes(token), `book.wxml missing ${token}`)
  )

  // Copy tone check: zh-CN/zh-TW formal written Chinese, zh-HK colloquial Cantonese
  const zhCN = JSON.parse(read('locales/zh-CN.json'))
  const zhTW = JSON.parse(read('locales/zh-TW.json'))
  const zhHK = JSON.parse(read('locales/zh-HK.json'))
  assert.equal(zhCN.home.allClassesEnded, '今日课程已结束')
  assert.equal(zhTW.home.allClassesEnded, '今日課程已結束')
  assert.equal(zhHK.home.allClassesEnded, '今日啲堂上晒喇')
  assert.notEqual(zhHK.pePage.hint, zhTW.pePage.hint)
})

test('schedule page does not cache invalid section-times and retries on the next load', async () => {
  let definition = null
  let calls = 0
  const responses = [
    Promise.resolve({ success: true, data: { campuses: [] } }),
    Promise.resolve({ success: true, data: mockData.getSectionTimes() })
  ]
  const context = {
    Page: (page) => {
      definition = page
    },
    Promise,
    wx: {},
    require: (moduleName) => {
      if (moduleName.includes('services/apis/campus')) {
        return {
          getSectionTimes: () => {
            calls += 1
            return responses[calls - 1]
          }
        }
      }
      if (moduleName.includes('utils/schedule')) return schedule
      if (moduleName.includes('utils/i18n'))
        return { getCurrentLocale: () => 'zh-CN', t: (key) => key }
      return {}
    }
  }
  vm.runInNewContext(read('pages/schedule/schedule.js'), context)
  const page = {
    ...definition,
    data: {},
    setData(patch) {
      Object.assign(this.data, patch)
    }
  }

  page.loadSectionTimes()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(page._sectionTimes, undefined)

  page.loadSectionTimes()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls, 2)
  assert.ok(schedule.isValidSectionTimes(page._sectionTimes))
})
