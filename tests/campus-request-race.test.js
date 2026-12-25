const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const path = require('node:path')
const { setImmediate } = require('node:timers')

const i18nUtils = require('../utils/i18n.js')
const navLoading = require('../utils/nav-loading.js')
const scheduleUtils = require('../utils/schedule.js')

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
  const api = new Proxy(
    {},
    {
      get: () => () => {
        const pending = deferred()
        requests.push(pending)
        return pending.promise
      }
    }
  )
  const context = {
    Page: (page) => {
      definition = page
    },
    wx: {
      setNavigationBarTitle() {}
    },
    require: (module) => {
      if (module.includes('/apis/')) return api
      if (module.includes('utils/nav-loading')) return navLoading
      if (module.includes('utils/i18n')) return i18nUtils
      if (module.includes('utils/schedule')) return scheduleUtils
      return { showModal() {}, t: () => '' }
    }
  }
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../pages/schedule/schedule.js'), 'utf8'),
    context
  )
  const page = {
    ...definition,
    data: { ...definition.data },
    setData(value) {
      Object.assign(this.data, value)
    }
  }
  return { page, requests }
}

function scheduleResult(week) {
  return {
    success: true,
    data: { week, scheduleList: [{ column: 0, scheduleName: String(week) }] }
  }
}

for (const name of ['grade', 'schedule']) {
  test(`${name} ignores stale responses and responses after unload`, async () => {
    let definition
    const requests = []
    const api = new Proxy(
      {},
      {
        get: () => () => {
          const pending = deferred()
          requests.push(pending)
          return pending.promise
        }
      }
    )
    let updates = 0
    const context = {
      Page: (page) => {
        definition = page
      },
      wx: {
        setNavigationBarTitle() {}
      },
      require: (module) => {
        if (module.includes('/apis/')) return api
        if (module.includes('utils/nav-loading')) return navLoading
        if (module.includes('utils/i18n')) return i18nUtils
        if (module.includes('utils/schedule')) return scheduleUtils
        return { showModal() {}, t: () => '' }
      }
    }
    vm.runInNewContext(
      fs.readFileSync(path.join(__dirname, `../pages/${name}/${name}.js`), 'utf8'),
      context
    )
    const page = {
      ...definition,
      data: { ...definition.data },
      setData(value) {
        Object.assign(this.data, value)
        updates++
      }
    }
    const load = name === 'grade' ? 'getGrade' : 'getDataList'
    const result = (index) =>
      name === 'grade'
        ? {
            success: true,
            data: { year: index, firstTermGradeList: [index], secondTermGradeList: [] }
          }
        : {
            success: true,
            data: { week: index, scheduleList: [{ column: 0, scheduleName: String(index) }] }
          }
    page[load]()
    page[load]()
    requests[1].resolve(result(2))
    await flush()
    const current = JSON.stringify(page.data)
    const confirmedUpdates = updates
    requests[0].resolve(result(1))
    await flush()
    assert.equal(JSON.stringify(page.data), current)
    assert.equal(updates, confirmedUpdates)
    page[load]()
    page.onUnload()
    requests[2].resolve(result(3))
    await flush()
    assert.equal(JSON.stringify(page.data), current)
    assert.equal(updates, confirmedUpdates)
  })
}

test('schedule records the server week from unscoped requests only', async () => {
  const first = createSchedulePage()
  first.page.getDataList()
  first.page.bindPickerChange({ detail: { value: 4 } })
  assert.equal(first.requests.length, 2)

  // The selected week (5) answers first; it must not become the week baseline.
  first.requests[1].resolve(scheduleResult(5))
  await flush()
  assert.equal(first.page.data.week, 5)
  assert.equal(first.page.data.weekKnown, false)
  assert.equal(first.page.data.weekRuler.length, 0)
  assert.equal(first.page.data.days.map((day) => day.date).join(','), ',,,,,,')

  // The stale unscoped response stays ignored, so the dates remain hidden.
  first.requests[0].resolve(scheduleResult(3))
  await flush()
  assert.equal(first.page.data.weekKnown, false)

  // A fresh unscoped success reveals the server week and its dates.
  const second = createSchedulePage()
  second.page.getDataList()
  second.requests[0].resolve(scheduleResult(3))
  await flush()
  assert.equal(second.page.data.currentWeek, 3)
  assert.equal(second.page.data.weekKnown, true)
  assert.equal(second.page.data.days.length, 7)
  second.page.data.days.forEach((day) => assert.notEqual(day.date, ''))
})

test('failed retry after a success clears the dates and the ruler', async () => {
  const { page, requests } = createSchedulePage()
  page.getDataList()
  requests[0].resolve(scheduleResult(3))
  await flush()

  assert.equal(page.data.weekKnown, true)
  assert.equal(page.data.weekRuler.length, 20)
  assert.equal(page.data.days.length, 7)
  page.data.days.forEach((day) => assert.notEqual(day.date, ''))
  assert.ok(page.data.scheduleList)

  page.retryLoad()
  assert.equal(page.data.loading, true)
  assert.equal(requests.length, 2)
  requests[1].resolve({ success: false, message: 'network timeout' })
  await flush()

  assert.equal(page.data.loading, false)
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.scheduleList, null)
  assert.equal(page.data.days.length, 0)
  assert.equal(page.data.weekRuler.length, 0)
  assert.equal(page.data.weekRulerLabel, '')
  assert.equal(page.data.dayItems.length, 0)
  // The picker stays on the week the retry will request again.
  assert.equal(page.data.index, 2)
  assert.equal(page.data.week, 3)
  assert.equal(page.serverWeek, 3)

  // A locale/theme refresh must not rebuild the strip from the old week.
  page.refreshI18n()
  assert.equal(page.data.days.length, 0)
  assert.equal(page.data.dayItems.length, 0)
})

test('an unavailable retry clears the dates and the ruler too', async () => {
  const { page, requests } = createSchedulePage()
  page.getDataList()
  requests[0].resolve(scheduleResult(3))
  await flush()
  assert.equal(page.data.weekRuler.length, 20)

  page.retryLoad()
  requests[1].resolve({ success: true, data: null })
  await flush()

  assert.equal(page.data.unavailable, true)
  assert.equal(page.data.scheduleList, null)
  assert.equal(page.data.days.length, 0)
  assert.equal(page.data.weekRuler.length, 0)
  assert.equal(page.data.dayItems.length, 0)
  // The picker stays on the week the retry will request again.
  assert.equal(page.data.index, 2)
  assert.equal(page.data.week, 3)
})
