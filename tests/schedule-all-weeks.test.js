const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const path = require('node:path')
const { setImmediate } = require('node:timers')

const { clearModule, stubModule } = require('./helpers/module.js')
const i18nUtils = require('../utils/i18n.js')
const scheduleUtils = require('../utils/schedule.js')

const ROOT = path.resolve(__dirname, '..')
const KNOWN_WEEKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]

function deferred() {
  let resolve
  const promise = new Promise((done) => {
    resolve = done
  })
  return { promise, resolve }
}

async function flush() {
  await new Promise((done) => setImmediate(done))
}

function createSchedulePage() {
  let definition
  const requests = []
  const api = {
    getSchedule(week) {
      const pending = deferred()
      requests.push({ week, resolve: pending.resolve })
      return pending.promise
    }
  }
  const context = {
    Page: (page) => {
      definition = page
    },
    wx: {
      showNavigationBarLoading() {},
      hideNavigationBarLoading() {},
      setNavigationBarTitle() {}
    },
    require: (module) => {
      if (module.includes('/apis/')) return api
      if (module.includes('utils/i18n')) return i18nUtils
      if (module.includes('utils/schedule')) return scheduleUtils
      return { showModal() {}, t: () => '' }
    }
  }
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'pages/schedule/schedule.js'), 'utf8'),
    context
  )
  const page = {
    ...definition,
    data: { ...definition.data, activeIndex: 0 },
    setData(value) {
      Object.assign(this.data, value)
    }
  }
  return { page, requests }
}

// Two Monday courses share sections 1-2 in different week ranges; the server
// lists the later one first.
const ALL_COURSES = [
  {
    column: 0,
    row: 0,
    length: 2,
    scheduleName: 'Testing',
    minScheduleWeek: 9,
    maxScheduleWeek: 16
  },
  { column: 0, row: 0, length: 2, scheduleName: 'Mobile', minScheduleWeek: 1, maxScheduleWeek: 8 },
  {
    column: 2,
    row: 2,
    length: 2,
    scheduleName: 'Database',
    minScheduleWeek: 1,
    maxScheduleWeek: 16
  },
  {
    column: 3,
    row: 4,
    length: 2,
    scheduleName: 'Compilers',
    minScheduleWeek: 3,
    maxScheduleWeek: 12
  }
]

function respond(request, week, list) {
  request.resolve({ success: true, data: { week, scheduleList: list } })
}

function courseCount(page) {
  return page.data.scheduleList.reduce((sum, day) => sum + day.length, 0)
}

test('week 0 shows every course in an All weeks state without dates or a ruler', async () => {
  const { page, requests } = createSchedulePage()
  page.refreshI18n()
  page.getDataList()
  assert.equal(requests[0].week, null, 'the first request asks for no week')
  respond(requests[0], 0, ALL_COURSES)
  await flush()

  const allWeeksLabel = i18nUtils.t('schedule.allWeeks')
  assert.ok(allWeeksLabel && allWeeksLabel !== 'schedule.allWeeks')
  assert.equal(page.data.allWeeks, true)
  assert.equal(page.data.weekUnknown, true)
  assert.equal(page.data.week, null)
  assert.equal(page.data.weekKnown, false)
  assert.equal(page.data.currentWeek, 0)
  assert.equal(page.data.weekRuler.length, 0)
  assert.equal(page.data.weekRulerLabel, '')
  assert.deepEqual(page.data.array, [allWeeksLabel].concat(KNOWN_WEEKS))
  assert.equal(page.data.index, 0)
  assert.equal(page.data.t.allWeeks, allWeeksLabel)
  assert.ok(page.data.t.weekUnknown)
  assert.ok(page.data.t.noClassesAllWeeks)
  assert.equal(courseCount(page), ALL_COURSES.length)
  page.data.days.forEach((day) => assert.equal(day.date, ''))
  assert.equal(page.data.selectedDayTitle.indexOf('·'), -1, 'no date in the day header')

  // Both Monday courses stay visible, ordered by first week, with week ranges.
  assert.deepEqual(
    page.data.dayItems.map((item) => item.scheduleName),
    ['Mobile', 'Testing']
  )
  page.data.dayItems.forEach((item) => {
    assert.equal(item.isFirst, false, 'no "first class today" tag in the all-weeks view')
    assert.ok(item.minScheduleWeek && item.maxScheduleWeek)
  })

  // A language refresh keeps the All weeks entry and the course order.
  page.refreshI18n()
  assert.equal(page.data.array[0], allWeeksLabel)
  assert.deepEqual(
    page.data.dayItems.map((item) => item.scheduleName),
    ['Mobile', 'Testing']
  )
})

test('choosing a week requests it and choosing All weeks requests no week', async () => {
  const { page, requests } = createSchedulePage()
  page.refreshI18n()
  page.getDataList()
  respond(requests[0], 0, ALL_COURSES)
  await flush()

  page.bindPickerChange({ detail: { value: '9' } })
  assert.equal(requests[1].week, 9)
  respond(
    requests[1],
    9,
    ALL_COURSES.filter((item) => item.minScheduleWeek <= 9 && item.maxScheduleWeek >= 9)
  )
  await flush()
  assert.equal(page.data.week, 9)
  assert.equal(page.data.allWeeks, false)
  assert.equal(page.data.weekUnknown, true)
  assert.equal(page.data.index, 9)
  assert.equal(page.data.array.length, 21)
  assert.equal(page.data.weekKnown, false, 'week 9 is chosen, not the current week')
  page.data.days.forEach((day) => assert.equal(day.date, ''))

  page.bindPickerChange({ detail: { value: '0' } })
  assert.equal(scheduleUtils.isAllWeeks(requests[2].week), true)
  assert.deepEqual(scheduleUtils.scheduleWeekParams(requests[2].week), {})
  respond(requests[2], 0, ALL_COURSES)
  await flush()
  assert.equal(page.data.allWeeks, true)
  assert.equal(page.data.index, 0)
  assert.equal(courseCount(page), ALL_COURSES.length)
})

test('a known current week keeps the original picker, order, dates and requests', async () => {
  const { page, requests } = createSchedulePage()
  page.refreshI18n()
  assert.deepEqual(page.data.array, KNOWN_WEEKS)
  page.getDataList()
  respond(requests[0], 5, ALL_COURSES)
  await flush()

  assert.equal(page.data.allWeeks, false)
  assert.equal(page.data.weekUnknown, false)
  assert.deepEqual(page.data.array, KNOWN_WEEKS)
  assert.equal(page.data.index, 4)
  assert.equal(page.data.week, 5)
  assert.equal(page.data.weekKnown, true)
  assert.equal(page.data.weekRuler.length, 20)
  page.data.days.forEach((day) => assert.notEqual(day.date, ''))
  // Server order is kept and the first row still carries the "first class" tag.
  assert.deepEqual(
    page.data.dayItems.map((item) => item.scheduleName),
    ['Testing', 'Mobile']
  )
  assert.equal(page.data.dayItems[0].isFirst, true)

  page.bindPickerChange({ detail: { value: '6' } })
  assert.equal(requests[1].week, 7)
})

test('campus api sends a week only for a real week', async () => {
  const calls = []
  const campusModule = path.join(ROOT, 'services/apis/campus.js')
  clearModule(campusModule)
  stubModule(path.join(ROOT, 'services/request.js'), {
    request(options) {
      calls.push(options.data)
      return Promise.resolve({ success: true })
    }
  })
  try {
    const campusApi = require(campusModule)
    await campusApi.getSchedule()
    await campusApi.getSchedule(0)
    await campusApi.getSchedule(9)
    assert.deepEqual(calls, [{}, {}, { week: 9 }])
  } finally {
    clearModule(campusModule)
    clearModule(path.join(ROOT, 'services/request.js'))
  }
})
