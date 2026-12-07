const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { setImmediate } = require('node:timers')

const { clearModule, freshRequire } = require('./helpers/module.js')

const ROOT = path.resolve(__dirname, '..')
const motifs = require(path.join(ROOT, 'utils/motifs.js'))
const schedule = require(path.join(ROOT, 'utils/schedule.js'))
const checklist = require(path.join(ROOT, 'utils/home-checklist.js'))
const THEME_MODULE = path.join(ROOT, 'utils/theme.js')
const KNOCKOUT_COMPONENT = path.join(ROOT, 'components/knockout-date/knockout-date.js')

// Fixed expected path counts and SHA-256 digests of the extracted path lists so removing
// or mutating any <path> in utils/motif-art/{qilou,kapok}.json fails the test.
const EXPECTED_KNOCKOUT_ART = {
  qilou: {
    pathCount: 15,
    pathsSha256: '6fee75d817cf7b02b222f0411ffd1a86e6280d30142109eeba8c575e5bf8d76d'
  },
  kapok: {
    pathCount: 2,
    pathsSha256: 'e83a6e1c6e1e9b6f3799410424f3ce876a8503722192966607b2a97e42b77a26'
  }
}

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8')
}

function decodeDataUri(uri) {
  const prefix = 'data:image/svg+xml;base64,'
  assert.ok(uri.startsWith(prefix), 'expected base64 SVG data URI')
  return Buffer.from(uri.slice(prefix.length), 'base64').toString('utf8')
}

function extractSvgPaths(svg) {
  const matches = []
  const re = /<path\b[^>]*\bd="([^"]+)"[^>]*\/?>/g
  let m
  while ((m = re.exec(svg)) !== null) {
    matches.push(m[1])
  }
  return matches
}

function digestPaths(paths) {
  return crypto.createHash('sha256').update(paths.join('\n')).digest('hex')
}

function assertArtworkMatchesExpected(svg, name, label) {
  const expected = EXPECTED_KNOCKOUT_ART[name]
  const paths = extractSvgPaths(svg)
  assert.equal(
    paths.length,
    expected.pathCount,
    `${label} expected ${expected.pathCount} paths, got ${paths.length}`
  )
  assert.equal(
    digestPaths(paths),
    expected.pathsSha256,
    `${label} path digest mismatch (source artwork modified or truncated)`
  )
}

function beijingInstant(year, month, day, hour, minute) {
  return Date.UTC(year, month - 1, day, hour - 8, minute || 0, 0)
}

function detectArchStyle(source) {
  const patterns = [
    // border-radius with 50% (or oversized pill) on top corners and 0 on bottom corners
    /border-radius\s*:\s*[^;{}'"]*\b(?:50%|999\d*(?:px|rpx))\s+(?:50%|999\d*(?:px|rpx))\s+0(?:px|rpx|%)?(?:\s+0(?:px|rpx|%)?)?/i,
    // explicit 50% radius on either top corner
    /border-top-(?:left|right)-radius\s*:\s*[^;{}'"]*\b(?:50%|999\d*(?:px|rpx))/i,
    // explicit arch motif usage outside empty-state
    /<motif-art\b[^>]*\bname=["']arch["']/i
  ]
  return patterns.some((re) => re.test(source))
}

function flush() {
  return new Promise((done) => setImmediate(done))
}

test('a late schedule response from an earlier week does not overwrite the newer week', async () => {
  let releaseWeek16
  const harness = createHomePageHarness({
    getSchedule: (callCount) =>
      callCount === 1
        ? new Promise((resolve) => {
            releaseWeek16 = () =>
              resolve({
                success: true,
                data: {
                  week: 16,
                  scheduleList: [
                    {
                      column: 0,
                      row: 0,
                      length: 2,
                      scheduleName: '第16周周一课程',
                      scheduleLocation: '教学楼 A101'
                    }
                  ]
                }
              })
          })
        : Promise.resolve({
            success: true,
            data: {
              week: 17,
              scheduleList: [
                {
                  column: 0,
                  row: 0,
                  length: 2,
                  scheduleName: '第17周周一课程',
                  scheduleLocation: '实验楼 C303'
                }
              ]
            }
          })
  })
  const { page } = harness

  // Sunday of week 16: the first request is still in flight.
  page._now = beijingInstant(2026, 12, 13, 21, 0)
  page.onLoad()
  page.onShow()
  await flush()

  // Resumed on Monday of week 17: the new request answers first.
  page._now = beijingInstant(2026, 12, 14, 8, 0)
  page.setData({ scheduleLoaded: true })
  page._scheduleWeekKey = 'stale'
  harness.triggerAppShow()
  await flush()
  assert.equal(page.data.firstClass.scheduleName, '第17周周一课程')

  // The week-16 response arrives late and must be ignored.
  releaseWeek16()
  await flush()
  assert.equal(page.data.currentWeek, 17)
  assert.equal(page.data.firstClass.scheduleName, '第17周周一课程')
  page.onUnload()
})

function createHomePageHarness(options) {
  const opts = options || {}
  let definition = null
  let appShowHandler = null
  const navigated = []
  let scheduleCalls = 0
  let scheduleResponder =
    opts.getSchedule ||
    (() => Promise.resolve({ success: true, data: { week: 16, scheduleList: [] } }))

  const context = {
    Page: (page) => {
      definition = page
    },
    Promise,
    wx: {
      request() {},
      setNavigationBarTitle() {},
      navigateTo(args) {
        navigated.push(args.url)
      },
      switchTab() {},
      setStorageSync() {},
      onAppShow(handler) {
        appShowHandler = handler
      },
      offAppShow(handler) {
        if (appShowHandler === handler) {
          appShowHandler = null
        }
      }
    },
    require: (moduleName) => {
      if (moduleName.includes('constants/features')) return { getSystemActions: () => [] }
      if (moduleName.includes('constants/storage')) return {}
      if (moduleName.includes('services/auth')) {
        return {
          getSessionToken: () => '',
          logout: () => Promise.resolve(),
          clearSession() {}
        }
      }
      if (moduleName.includes('services/data-source')) return { isMockMode: () => true }
      if (moduleName.includes('services/apis/campus')) {
        return {
          getCardInfo: () => Promise.resolve({ success: false }),
          getSchedule: () => {
            scheduleCalls += 1
            return scheduleResponder(scheduleCalls)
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
          getCurrentLocale: () => opts.locale || 'zh-CN',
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
    navigated,
    getScheduleCalls: () => scheduleCalls,
    setScheduleResponder: (fn) => {
      scheduleResponder = fn
    },
    triggerAppShow: () => {
      if (typeof appShowHandler === 'function') {
        appShowHandler()
      }
    },
    hasAppShowHandler: () => typeof appShowHandler === 'function'
  }
}

test('knockout date season window picks qilou all year and kapok from 1 Feb to 31 Mar inclusive', () => {
  assert.equal(motifs.knockoutMotifName('2026-01-31'), 'qilou')
  assert.equal(motifs.knockoutMotifName('2026-02-01'), 'kapok')
  assert.equal(motifs.knockoutMotifName('2026-03-31'), 'kapok')
  assert.equal(motifs.knockoutMotifName('2026-04-01'), 'qilou')
  assert.equal(motifs.knockoutMotifName('2028-02-29'), 'kapok')
  assert.equal(motifs.knockoutMotifName('2026-12-07'), 'qilou')

  assert.equal(motifs.knockoutDateStyle('2026-01-31', 'light').motif, 'qilou')
  assert.equal(motifs.knockoutDateStyle('2026-02-01', 'light').motif, 'kapok')
  assert.equal(motifs.knockoutDateStyle('2026-03-31', 'dark').motif, 'kapok')
  assert.equal(motifs.knockoutDateStyle('2026-04-01', 'dark').motif, 'qilou')
})

test('knockout artwork matches fixed expected path counts and checksums and fails if any path is removed', () => {
  ;['qilou', 'kapok'].forEach((name) => {
    const sourceSvg = JSON.parse(read(`utils/motif-art/${name}.json`)).svg
    assertArtworkMatchesExpected(sourceSvg, name, `${name} source`)

    // Removing even a single <path> from source artwork must fail the check.
    const onePathRemoved = sourceSvg.replace(/<path\b[^>]*\/?>/, '')
    assert.throws(
      () => assertArtworkMatchesExpected(onePathRemoved, name, `${name} truncated`),
      /expected \d+ paths/
    )

    ;['light', 'dark'].forEach((theme) => {
      const uri = motifs.knockoutUri(name, theme)
      const decoded = decodeDataUri(uri)
      assertArtworkMatchesExpected(decoded, name, `${name} (${theme}) knockout`)

      const palette = motifs.KNOCKOUT_PALETTE[theme]
      assert.ok(decoded.includes(palette.line), `${name} (${theme}) missing line colour`)
      assert.ok(decoded.includes(palette.background), `${name} (${theme}) missing background`)
      assert.doesNotMatch(decoded, /currentColor|var\(--kapok/)
    })
  })
})

test('knockout-date re-renders artwork colours live on theme-change callback while page stays open', (t) => {
  const prevWx = global.wx
  const prevGetApp = global.getApp
  const prevGetCurrentPages = global.getCurrentPages
  const prevComponent = global.Component

  let systemTheme = 'light'
  let themeChangeHandler = null
  const storage = { theme: 'system' }
  const appInstance = { globalData: { theme: 'light', fontScaleStep: 1 } }
  const activePage = {
    data: {},
    setData(patch) {
      Object.assign(this.data, patch)
    }
  }

  global.wx = {
    getStorageSync(key) {
      return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : ''
    },
    setStorageSync(key, value) {
      storage[key] = value
    },
    getSystemInfoSync() {
      return { theme: systemTheme }
    },
    setNavigationBarColor() {},
    setBackgroundColor() {},
    onThemeChange(handler) {
      themeChangeHandler = handler
    }
  }
  global.getApp = () => appInstance
  global.getCurrentPages = () => [activePage]

  let componentDef = null
  global.Component = (def) => {
    componentDef = def
  }

  t.after(() => {
    clearModule(KNOCKOUT_COMPONENT)
    clearModule(THEME_MODULE)
    if (prevWx === undefined) delete global.wx
    else global.wx = prevWx
    if (prevGetApp === undefined) delete global.getApp
    else global.getApp = prevGetApp
    if (prevGetCurrentPages === undefined) delete global.getCurrentPages
    else global.getCurrentPages = prevGetCurrentPages
    if (prevComponent === undefined) delete global.Component
    else global.Component = prevComponent
  })

  const themeUtil = freshRequire(THEME_MODULE)
  themeUtil.initThemeListener()
  freshRequire(KNOCKOUT_COMPONENT)
  assert.ok(componentDef)

  const instance = {
    properties: { day: '07', date: '2026-12-07', theme: '' },
    data: Object.assign({}, componentDef.data),
    setData(patch) {
      Object.assign(this.data, patch)
    }
  }
  Object.assign(instance, componentDef.methods)
  componentDef.lifetimes.attached.call(instance)

  const lightStyle = instance.data.artStyle
  assert.ok(lightStyle.includes(motifs.KNOCKOUT_PALETTE.light.line))
  const lightUri = /url\(([^)]+)\)/.exec(lightStyle)[1]
  assert.ok(decodeDataUri(lightUri).includes(motifs.KNOCKOUT_PALETTE.light.background))

  // Live system switch to dark while Home stays open (no pageLifetimes.show).
  systemTheme = 'dark'
  themeChangeHandler({ theme: 'dark' })

  const darkStyle = instance.data.artStyle
  assert.notEqual(darkStyle, lightStyle)
  assert.ok(darkStyle.includes(motifs.KNOCKOUT_PALETTE.dark.line))
  const darkUri = /url\(([^)]+)\)/.exec(darkStyle)[1]
  const darkDecoded = decodeDataUri(darkUri)
  assert.ok(darkDecoded.includes(motifs.KNOCKOUT_PALETTE.dark.background))
  assertArtworkMatchesExpected(darkDecoded, 'qilou', 'qilou live dark')

  // Live switch back to light.
  systemTheme = 'light'
  themeChangeHandler({ theme: 'light' })
  assert.equal(instance.data.artStyle, lightStyle)

  // Detached component stops receiving callbacks.
  componentDef.lifetimes.detached.call(instance)
  systemTheme = 'dark'
  themeChangeHandler({ theme: 'dark' })
  assert.equal(instance.data.artStyle, lightStyle)
})

test('today course summary picks first course and rest in section order without clock or section-time tables', () => {
  assert.equal(schedule.SECTION_TIMES, undefined)
  assert.equal(schedule.getSectionTimeBounds, undefined)

  // 2026-12-07 is Monday (column 0); deliberately unsorted rows for Monday + Tuesday/Sunday checks.
  const courses = [
    {
      column: 0,
      row: 6,
      length: 2,
      scheduleName: '移动应用开发',
      scheduleTeacher: '李老师',
      scheduleLocation: '实验楼 B204'
    },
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
      column: 1,
      row: 0,
      length: 2,
      scheduleName: '数据结构',
      scheduleTeacher: '周老师',
      scheduleLocation: '教学楼 B105'
    }
  ]

  // Morning and late evening on the same Monday return the exact same first course and rest.
  ;[beijingInstant(2026, 12, 7, 8, 0), beijingInstant(2026, 12, 7, 22, 30)].forEach((instant) => {
    const summary = schedule.selectTodayCourseSummary(courses, instant, 'zh-CN')
    assert.equal(summary.todayCount, 3)
    assert.equal(summary.firstClass.scheduleName, '高等数学 A2')
    assert.equal(summary.firstClass.eyebrow, '今日第一节')
    assert.equal(summary.firstClass.roomCode, 'A301')
    assert.equal(summary.firstClass.metaLine, '教学楼 A301 · 王老师 · 第 1–2 节')
    assert.deepEqual(
      summary.otherClasses.map((item) => item.summary),
      ['3–4 节 大学英语 III', '7–8 节 移动应用开发']
    )
    assert.equal(summary.otherCountText, '其余 2 节课')

    // Greeting and card agree on today's course count regardless of time of day.
    const greeting = schedule.buildHomeGreeting({
      nickname: '林知远',
      todayClassCount: summary.todayCount,
      scheduleLoaded: true,
      now: instant,
      locale: 'zh-CN'
    })
    assert.ok(greeting.includes('今日有 3 节课。'))
  })

  // Sunday (column 6) with no courses must NOT wrap to Monday column 0.
  const sundayEvening = beijingInstant(2026, 12, 13, 19, 0)
  const sunday = schedule.selectTodayCourseSummary(courses, sundayEvening, 'zh-CN')
  assert.equal(sunday.todayCount, 0)
  assert.equal(sunday.firstClass, null)
  assert.deepEqual(sunday.otherClasses, [])
  assert.equal(sunday.otherCountText, '')
  const sundayGreeting = schedule.buildHomeGreeting({
    nickname: '林知远',
    todayClassCount: sunday.todayCount,
    scheduleLoaded: true,
    now: sundayEvening,
    locale: 'zh-CN'
  })
  assert.ok(sundayGreeting.includes('今日暂无课程。'))
})

test('home re-selects today courses on date change and refreshes timetable when week changes', async () => {
  const week16Courses = [
    {
      column: 0,
      row: 0,
      length: 2,
      scheduleName: '周一课程',
      scheduleLocation: '教学楼 A101'
    },
    {
      column: 1,
      row: 2,
      length: 2,
      scheduleName: '周二课程',
      scheduleLocation: '教学楼 B202'
    }
  ]
  const week17Courses = [
    {
      column: 0,
      row: 0,
      length: 2,
      scheduleName: '第17周周一课程',
      scheduleLocation: '实验楼 C303'
    }
  ]

  const harness = createHomePageHarness({
    getSchedule: (callCount) =>
      Promise.resolve({
        success: true,
        data:
          callCount === 1
            ? { week: 16, scheduleList: week16Courses }
            : { week: 17, scheduleList: week17Courses }
      })
  })
  const { page } = harness

  // Initial load on Monday of week 16 (2026-12-07).
  page._now = beijingInstant(2026, 12, 7, 9, 0)
  page.onLoad()
  assert.equal(harness.hasAppShowHandler(), true)
  page.onShow()
  await flush()

  assert.equal(harness.getScheduleCalls(), 1)
  assert.equal(page.data.todayDayText, '07')
  assert.equal(page.data.firstClass.scheduleName, '周一课程')
  assert.equal(page.data.todayClassCount, 1)
  assert.ok(page.data.greetingText.includes('今日有 1 节课。'))

  // Resumed next morning (Tuesday 2026-12-08, same week): re-selects without refetching.
  page._now = beijingInstant(2026, 12, 8, 8, 0)
  harness.triggerAppShow()
  assert.equal(harness.getScheduleCalls(), 1)
  assert.equal(page.data.todayDayText, '08')
  assert.equal(page.data.firstClass.scheduleName, '周二课程')
  assert.equal(page.data.todayClassCount, 1)
  assert.ok(page.data.greetingText.includes('今日有 1 节课。'))

  // Resumed next week Monday (2026-12-14, week changed): invalidates stale week 16 and refreshes.
  page._now = beijingInstant(2026, 12, 14, 8, 0)
  harness.triggerAppShow()
  assert.equal(harness.getScheduleCalls(), 2)
  assert.equal(page.data.todayDayText, '14')
  await flush()
  assert.equal(page.data.currentWeek, 17)
  assert.equal(page.data.firstClass.scheduleName, '第17周周一课程')
  assert.equal(page.data.todayClassCount, 1)

  // Unload cleans up app-show listener.
  page.onUnload()
  assert.equal(harness.hasAppShowHandler(), false)

  // Permanent inbox action navigates to /pages/inbox/inbox.
  page.openInbox()
  assert.deepEqual(harness.navigated, ['/pages/inbox/inbox'])
})

test('English plurals, formal zh-CN/zh-TW, and colloquial Cantonese zh-HK tone are preserved', () => {
  assert.equal(schedule.formatMoreClassesCount(1, 'en'), '1 more class')
  assert.equal(schedule.formatMoreClassesCount(2, 'en'), '2 more classes')
  assert.equal(schedule.formatMoreClassesCount(3, 'en'), '3 more classes')
  assert.equal(schedule.formatMoreClassesCount(1, 'zh-CN'), '其余 1 节课')
  assert.equal(schedule.formatMoreClassesCount(2, 'zh-CN'), '其余 2 节课')
  assert.equal(schedule.formatMoreClassesCount(2, 'zh-HK'), '仲有 2 堂')

  const morning = beijingInstant(2026, 12, 7, 8, 30)
  assert.equal(
    schedule.buildHomeGreeting({
      nickname: '林知远',
      todayClassCount: 2,
      scheduleLoaded: true,
      now: morning,
      locale: 'zh-CN'
    }),
    '早上好，林知远。今日有 2 节课。'
  )
  assert.equal(
    schedule.buildHomeGreeting({
      nickname: '林知遠',
      todayClassCount: 2,
      scheduleLoaded: true,
      now: morning,
      locale: 'zh-TW'
    }),
    '早安，林知遠。今日有 2 節課。'
  )
  assert.equal(
    schedule.buildHomeGreeting({
      nickname: '林知遠',
      todayClassCount: 0,
      scheduleLoaded: true,
      now: morning,
      locale: 'zh-HK'
    }),
    '早晨，林知遠。今日冇堂上喇。'
  )
  assert.equal(
    schedule.buildHomeGreeting({
      nickname: 'Lin Zhiyuan',
      todayClassCount: 1,
      scheduleLoaded: true,
      now: morning,
      locale: 'en'
    }),
    'Good morning, Lin Zhiyuan. You have 1 class today.'
  )
  assert.equal(
    schedule.buildHomeGreeting({
      nickname: 'Lin Zhiyuan',
      todayClassCount: 2,
      scheduleLoaded: true,
      now: morning,
      locale: 'en'
    }),
    'Good morning, Lin Zhiyuan. You have 2 classes today.'
  )

  const header = schedule.formatHomeHeaderParts(morning, 14, 20, 'zh-CN')
  assert.equal(header.dayText, '07')
  assert.equal(header.monthText, '十二月')
  assert.equal(header.weekdayText, '星期一')
  assert.equal(header.weekSideText, '第 14 周 · 共 20 周')

  const zhCN = JSON.parse(read('locales/zh-CN.json'))
  const zhTW = JSON.parse(read('locales/zh-TW.json'))
  const zhHK = JSON.parse(read('locales/zh-HK.json'))

  assert.equal(zhCN.home.nextClassTitle, '今日第一节')
  assert.equal(zhCN.home.todoTitle, '待办事项')
  assert.equal(zhCN.home.entriesTitle, '常用服务')
  assert.equal(zhCN.home.otherClasses, '其余课程')
  assert.equal(zhCN.home.greetingClassesOther, '今日有 {{count}} 节课。')

  assert.equal(zhTW.home.nextClassTitle, '今日第一節')
  assert.equal(zhTW.home.todoTitle, '待辦事項')
  assert.equal(zhTW.home.entriesTitle, '常用服務')
  assert.equal(zhTW.home.otherClasses, '其餘課程')
  assert.equal(zhTW.home.greetingClassesOther, '今日有 {{count}} 節課。')

  // zh-HK remains colloquial Cantonese, distinct from formal zh-TW.
  assert.equal(zhHK.home.nextClassTitle, '今日第一堂')
  assert.equal(zhHK.home.otherClasses, '其餘啲堂')
  assert.equal(zhHK.home.greetingMorning, '早晨')
  assert.equal(zhHK.home.greetingClassesZero, '今日冇堂上喇。')
  assert.equal(zhHK.home.todoTitle, '仲要做')
  assert.notEqual(zhHK.home.nextClassTitle, zhTW.home.nextClassTitle)
  assert.notEqual(zhHK.home.greetingClassesZero, zhTW.home.greetingClassesZero)
})

test('checklist items keep deterministic ordering and assign status dot tones', () => {
  const items = checklist.selectChecklistItems(
    {
      deliveryPending: 1,
      interaction: 2,
      service: 3,
      announcement: 1
    },
    (key) => key
  )
  assert.deepEqual(
    items.map((item) => ({ key: item.key, dotTone: item.dotTone })),
    [
      { key: 'delivery', dotTone: 'kapok' },
      { key: 'interaction', dotTone: 'jade' },
      { key: 'service', dotTone: 'amber' },
      { key: 'announcement', dotTone: 'amber' }
    ]
  )
})

test('home and login templates follow v4 structure, keep permanent inbox and single-line greeting, and have no arch shapes', () => {
  // Guard: arch detector must catch arch-shaped border-radius and arch motifs, while allowing circles.
  assert.equal(detectArchStyle('<view style="border-radius: 50% 50% 0 0"></view>'), true)
  assert.equal(detectArchStyle('.fake_arch { border-radius: 50% 50% 0 0; }'), true)
  assert.equal(
    detectArchStyle('.fake_arch { border-top-left-radius: 50%; border-top-right-radius: 50%; }'),
    true
  )
  assert.equal(detectArchStyle('<motif-art name="arch" />'), true)
  assert.equal(detectArchStyle('.ds-dot { border-radius: 50%; }'), false)

  const homeWxml = read('pages/index/index.wxml')
  const homeWxss = read('pages/index/index.wxss')
  assert.match(homeWxml, /<knockout-date\b/)
  assert.match(homeWxml, /<surface-card\b/)
  assert.match(homeWxml, /<room-seal\b/)
  assert.match(homeWxml, /<section-title\b/)
  assert.doesNotMatch(homeWxml, /home_next_season/)

  // Permanent inbox entry is present without a wx:if gating it on unread count.
  const inboxTagMatch = /<view\b[^>]*class="home_inbox"[^>]*>/.exec(homeWxml)
  assert.ok(inboxTagMatch, 'permanent .home_inbox entry must exist in pages/index/index.wxml')
  assert.match(inboxTagMatch[0], /bindtap="openInbox"/)
  assert.doesNotMatch(inboxTagMatch[0], /wx:if=/)

  // Greeting is strictly single-line with ellipsis.
  const greetBlock = /\.home_greet\s*\{[^}]*\}/.exec(homeWxss)
  assert.ok(greetBlock, '.home_greet style block must exist')
  assert.match(greetBlock[0], /white-space:\s*nowrap/)
  assert.match(greetBlock[0], /overflow:\s*hidden/)
  assert.match(greetBlock[0], /text-overflow:\s*ellipsis/)

  const loginWxml = read('pages/login/login.wxml')
  const loginWxss = read('pages/login/login.wxss')
  assert.match(loginWxml, /class="login_appicon"/)
  assert.match(loginWxml, /class="login_title ds-serif"/)
  assert.match(loginWxml, /class="login_subtitle"/)
  assert.match(loginWxml, /wx:if="\{\{canUseDemoMode\}\}"/)
  assert.match(loginWxml, /wx:if="\{\{canUseDemoMode && useMockData\}\}"/)
  assert.doesNotMatch(loginWxml, /login_band/)

  // No arch shapes anywhere in home, login, or v4 design components.
  ;[
    'pages/index/index.wxml',
    'pages/index/index.wxss',
    'pages/login/login.wxml',
    'pages/login/login.wxss',
    'styles/v4.wxss',
    'components/knockout-date/knockout-date.wxml',
    'components/knockout-date/knockout-date.wxss',
    'components/room-seal/room-seal.wxml',
    'components/room-seal/room-seal.wxss',
    'components/section-title/section-title.wxml',
    'components/section-title/section-title.wxss',
    'components/surface-card/surface-card.wxml',
    'components/surface-card/surface-card.wxss'
  ].forEach((file) => {
    assert.equal(detectArchStyle(read(file)), false, `arch-shaped style detected in ${file}`)
  })
})

test('buildTodayView returns the empty state for a missing or empty schedule', () => {
  const now = beijingInstant(2026, 12, 7, 9, 0)
  ;[undefined, null, []].forEach((list) => {
    const view = schedule.buildTodayView({
      scheduleList: list,
      now,
      locale: 'zh-CN',
      week: 16,
      nickname: '林知远'
    })
    assert.equal(view.firstClass, null)
    assert.deepEqual(view.otherClasses, [])
    assert.equal(view.otherCountText, '')
    assert.equal(view.todayClassCount, 0)
    assert.equal(view.todayClassCountText, '0 节课程')
    assert.equal(view.todayDayText, '07')
    assert.ok(view.greetingText.includes('今日暂无课程。'))
  })

  const pending = schedule.buildTodayView({
    scheduleList: [{ column: 0, row: 0, length: 2, scheduleName: '高等数学' }],
    scheduleLoaded: false,
    now,
    locale: 'zh-CN'
  })
  assert.equal(pending.firstClass, null)
  assert.equal(pending.todayClassCount, 0)
  assert.equal(pending.todayClassCountText, '')
})

test('buildTodayView picks one course and orders several by section', () => {
  const now = beijingInstant(2026, 12, 7, 9, 0)
  const one = schedule.buildTodayView({
    scheduleList: [
      {
        column: 0,
        row: 0,
        length: 2,
        scheduleName: '高等数学 A2',
        scheduleLocation: '教学楼 A301'
      },
      { column: 1, row: 0, length: 2, scheduleName: '周二课程' }
    ],
    now,
    locale: 'zh-CN',
    week: 16
  })
  assert.equal(one.firstClass.scheduleName, '高等数学 A2')
  assert.equal(one.todayClassCount, 1)
  assert.equal(one.todayClassCountText, '1 节课程')
  assert.deepEqual(one.otherClasses, [])
  assert.ok(one.greetingText.includes('今日有 1 节课。'))

  const several = schedule.buildTodayView({
    scheduleList: [
      { column: 0, row: 6, length: 2, scheduleName: '移动应用开发' },
      { column: 0, row: 0, length: 2, scheduleName: '高等数学 A2' },
      { column: 0, row: 2, length: 2, scheduleName: '大学英语 III' }
    ],
    now,
    locale: 'zh-CN',
    week: 16
  })
  assert.equal(several.firstClass.scheduleName, '高等数学 A2')
  assert.deepEqual(
    several.otherClasses.map((item) => item.summary),
    ['3–4 节 大学英语 III', '7–8 节 移动应用开发']
  )
  assert.equal(several.otherCountText, '其余 2 节课')
  assert.equal(several.todayClassCount, 3)
  assert.equal(several.todayClassCountText, '3 节课程')
})

test('buildTodayView follows the requested locale', () => {
  const now = beijingInstant(2026, 12, 7, 9, 0)
  const list = [{ column: 0, row: 0, length: 2, scheduleName: 'Calculus' }]
  const zh = schedule.buildTodayView({ scheduleList: list, now, locale: 'zh-CN', week: 16 })
  const en = schedule.buildTodayView({ scheduleList: list, now, locale: 'en', week: 16 })
  assert.equal(zh.todayClassCountText, '1 节课程')
  assert.equal(en.todayClassCountText, '1 classes')
  assert.notEqual(zh.todayDateText, en.todayDateText)
  assert.notEqual(zh.greetingText, en.greetingText)
  assert.notEqual(zh.todayWeekdayText, en.todayWeekdayText)
})

test('page onShow across a week boundary resets stale state and refetches the new week', async () => {
  let releaseWeek17
  const harness = createHomePageHarness({
    getSchedule: (callCount) =>
      callCount === 1
        ? Promise.resolve({
            success: true,
            data: {
              week: 16,
              scheduleList: [{ column: 0, row: 0, length: 2, scheduleName: '第16周周一课程' }]
            }
          })
        : new Promise((resolve) => {
            releaseWeek17 = () =>
              resolve({
                success: true,
                data: {
                  week: 17,
                  scheduleList: [{ column: 0, row: 0, length: 2, scheduleName: '第17周周一课程' }]
                }
              })
          })
  })
  const { page } = harness

  page._now = beijingInstant(2026, 12, 7, 9, 0)
  page.onLoad()
  page.onShow()
  await flush()
  assert.equal(harness.getScheduleCalls(), 1)
  assert.equal(page.data.firstClass.scheduleName, '第16周周一课程')
  assert.equal(page.data.scheduleLoading, false)

  // Next Monday, same page instance, no app-show event: onShow alone must notice the new week.
  page._now = beijingInstant(2026, 12, 14, 8, 0)
  page.onShow()
  assert.equal(harness.getScheduleCalls(), 2)
  assert.equal(page.data.scheduleLoading, true)
  assert.equal(page.data.scheduleLoaded, false)
  assert.equal(page.data.firstClass, null)
  assert.equal(page.data.todayClassCount, 0)
  assert.equal(page.data.scheduleList.length, 0)

  releaseWeek17()
  await flush()
  assert.equal(page.data.currentWeek, 17)
  assert.equal(page.data.firstClass.scheduleName, '第17周周一课程')
  assert.equal(page.data.scheduleLoaded, true)
  assert.equal(page.data.scheduleLoading, false)
  page.onUnload()
})
