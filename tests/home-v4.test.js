const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { setImmediate } = require('node:timers')

const ROOT = path.resolve(__dirname, '..')
const schedule = require(path.join(ROOT, 'utils/schedule.js'))
const checklist = require(path.join(ROOT, 'utils/home-checklist.js'))

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8')
}

function beijingInstant(year, month, day, hour, minute) {
  return Date.UTC(year, month - 1, day, hour - 8, minute || 0, 0)
}

function detectArchStyle(source) {
  const patterns = [
    // border-radius with 50% (or oversized pill) on top corners and 0 on bottom corners
    /border-radius\s*:\s*[^;{}'"]*\b(?:50%|999\d*(?:px|rpx))\s+(?:50%|999\d*(?:px|rpx))\s+0(?:px|rpx|%)?(?:\s+0(?:px|rpx|%)?)?/i,
    // explicit 50% radius on either top corner
    /border-top-(?:left|right)-radius\s*:\s*[^;{}'"]*\b(?:50%|999\d*(?:px|rpx))/i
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
      if (moduleName.includes('utils/nav-bar')) return require('../utils/nav-bar.js')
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
    assert.equal(summary.firstClass.roomLabel, '教学楼')
    assert.equal(summary.firstClass.roomCode, 'A301')
    assert.equal(summary.firstClass.metaLine, '第 1–2 节 · 王老师')
    assert.deepEqual(
      summary.otherClasses.map((item) => item.summary),
      ['3–4 节 大学英语 III', '7–8 节 移动应用开发']
    )
  })

  // Sunday (column 6) with no courses must NOT wrap to Monday column 0.
  const sundayEvening = beijingInstant(2026, 12, 13, 19, 0)
  const sunday = schedule.selectTodayCourseSummary(courses, sundayEvening, 'zh-CN')
  assert.equal(sunday.todayCount, 0)
  assert.equal(sunday.firstClass, null)
  assert.deepEqual(sunday.otherClasses, [])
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
  assert.equal(page.data.todayDateText, '12月7日')
  assert.equal(page.data.firstClass.scheduleName, '周一课程')
  assert.equal(page.data.todayClassCount, 1)

  // Resumed next morning (Tuesday 2026-12-08, same week): re-selects without refetching.
  page._now = beijingInstant(2026, 12, 8, 8, 0)
  harness.triggerAppShow()
  assert.equal(harness.getScheduleCalls(), 1)
  assert.equal(page.data.todayDateText, '12月8日')
  assert.equal(page.data.firstClass.scheduleName, '周二课程')
  assert.equal(page.data.todayClassCount, 1)

  // Resumed next week Monday (2026-12-14, week changed): invalidates stale week 16 and refreshes.
  page._now = beijingInstant(2026, 12, 14, 8, 0)
  harness.triggerAppShow()
  assert.equal(harness.getScheduleCalls(), 2)
  assert.equal(page.data.todayDateText, '12月14日')
  await flush()
  assert.equal(page.data.currentWeek, 17)
  assert.equal(page.data.firstClass.scheduleName, '第17周周一课程')
  assert.equal(page.data.todayClassCount, 1)

  // Unload cleans up app-show listener.
  page.onUnload()
  assert.equal(harness.hasAppShowHandler(), false)

  // The notices link navigates to /pages/inbox/inbox.
  page.openInbox()
  assert.deepEqual(harness.navigated, ['/pages/inbox/inbox'])
})

test('home copy keeps formal zh-CN/zh-TW and colloquial Cantonese zh-HK', () => {
  const zhCN = JSON.parse(read('locales/zh-CN.json'))
  const zhTW = JSON.parse(read('locales/zh-TW.json'))
  const zhHK = JSON.parse(read('locales/zh-HK.json'))

  assert.equal(zhCN.home.nextClassTitle, '今日第一节')
  assert.equal(zhCN.home.entriesTitle, '校园功能')

  assert.equal(zhTW.home.nextClassTitle, '今日第一節')
  assert.equal(zhTW.home.entriesTitle, '校園功能')

  // zh-HK remains colloquial Cantonese, distinct from formal zh-TW.
  assert.equal(zhHK.home.nextClassTitle, '今日第一堂')
  assert.notEqual(zhHK.home.nextClassTitle, zhTW.home.nextClassTitle)
})

test('home and login stand on the shared scenery and have no arch shapes', () => {
  // Guard: the detector must catch arch-shaped border-radius while allowing circles.
  assert.equal(detectArchStyle('<view style="border-radius: 50% 50% 0 0"></view>'), true)
  assert.equal(
    detectArchStyle('.fake_arch { border-top-left-radius: 50%; border-top-right-radius: 50%; }'),
    true
  )
  assert.equal(detectArchStyle('.dot { border-radius: 50%; }'), false)

  const homeWxml = read('pages/index/index.wxml')
  ;['<lingnan-scene', '<week-ruler', 'bindtap="openSchedule"', 'bindtap="retrySchedule"'].forEach(
    (token) => assert.ok(homeWxml.includes(token), `home missing ${token}`)
  )
  // Without this strip scrolled content would run under the clock and the capsule.
  assert.match(homeWxml, /class="home_strip/)

  const loginWxml = read('pages/login/login.wxml')
  assert.match(loginWxml, /<lingnan-scene time="dusk"/)
  assert.match(loginWxml, /wx:if="\{\{canUseDemoMode\}\}"/)
  assert.match(loginWxml, /wx:if="\{\{canUseDemoMode && useMockData\}\}"/)
  ;['pages/index/index', 'pages/login/login', 'components/page-bar/page-bar'].forEach((base) => {
    ;['.wxml', '.wxss'].forEach((ext) => {
      assert.equal(detectArchStyle(read(base + ext)), false, `arch shape in ${base}${ext}`)
    })
  })
  assert.equal(detectArchStyle(read('styles/v4.wxss')), false)
})

test('buildTodayView returns the empty state for a missing or empty schedule', () => {
  const now = beijingInstant(2026, 12, 7, 9, 0)
  ;[undefined, null, []].forEach((list) => {
    const view = schedule.buildTodayView({
      scheduleList: list,
      now,
      locale: 'zh-CN'
    })
    assert.equal(view.firstClass, null)
    assert.deepEqual(view.otherClasses, [])
    assert.equal(view.todayClassCount, 0)
    assert.equal(view.todayDateText, '12月7日')
  })

  const pending = schedule.buildTodayView({
    scheduleList: [{ column: 0, row: 0, length: 2, scheduleName: '高等数学' }],
    scheduleLoaded: false,
    now,
    locale: 'zh-CN'
  })
  assert.equal(pending.firstClass, null)
  assert.equal(pending.todayClassCount, 0)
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
    locale: 'zh-CN'
  })
  assert.equal(one.firstClass.scheduleName, '高等数学 A2')
  assert.equal(one.todayClassCount, 1)
  assert.deepEqual(one.otherClasses, [])

  const several = schedule.buildTodayView({
    scheduleList: [
      { column: 0, row: 6, length: 2, scheduleName: '移动应用开发' },
      { column: 0, row: 0, length: 2, scheduleName: '高等数学 A2' },
      { column: 0, row: 2, length: 2, scheduleName: '大学英语 III' }
    ],
    now,
    locale: 'zh-CN'
  })
  assert.equal(several.firstClass.scheduleName, '高等数学 A2')
  assert.deepEqual(
    several.otherClasses.map((item) => item.summary),
    ['3–4 节 大学英语 III', '7–8 节 移动应用开发']
  )
  assert.equal(several.todayClassCount, 3)
})

test('buildTodayView follows the requested locale', () => {
  const now = beijingInstant(2026, 12, 7, 9, 0)
  const list = [{ column: 0, row: 0, length: 2, scheduleName: 'Calculus' }]
  const zh = schedule.buildTodayView({ scheduleList: list, now, locale: 'zh-CN' })
  const en = schedule.buildTodayView({ scheduleList: list, now, locale: 'en' })
  assert.notEqual(zh.todayDateText, en.todayDateText)
  assert.equal(en.todayDateText, '7 December')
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
