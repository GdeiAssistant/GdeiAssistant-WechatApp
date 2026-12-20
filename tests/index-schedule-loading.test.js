const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const path = require('node:path')
const { setImmediate } = require('node:timers')

const scheduleUtils = require('../utils/schedule.js')

function deferred() {
  let resolve
  let reject
  const promise = new Promise((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

async function flush() {
  await new Promise((done) => setImmediate(done))
}

const i18n = {
  getCurrentLocale: () => 'zh-CN',
  t: (key) => key,
  tReplace: (key) => key
}

function createIndexPage(options) {
  const opts = options || {}
  let definition
  const requests = []
  const campusApi = {
    getCardInfo: () => Promise.resolve({ success: false }),
    getSchedule: () => {
      if (opts.scheduleThrows) {
        throw new Error('boom')
      }
      const pending = deferred()
      requests.push(pending)
      return pending.promise
    }
  }
  const dataSource = {
    isMockMode: () => (opts.mockMode === undefined ? true : opts.mockMode)
  }
  const context = {
    Page: (page) => {
      definition = page
    },
    Promise,
    wx: {
      request: opts.noRequest ? undefined : function () {},
      setNavigationBarTitle() {},
      showNavigationBarLoading() {},
      hideNavigationBarLoading() {}
    },
    require: (module) => {
      if (module.includes('constants/features')) return { getSystemActions: () => [] }
      if (module.includes('constants/storage')) return {}
      if (module.includes('services/auth')) {
        return {
          getSessionToken: () => '',
          logout: () => Promise.resolve(),
          clearSession() {}
        }
      }
      if (module.includes('services/data-source')) return dataSource
      if (module.includes('services/apis/campus')) return campusApi
      if (module.includes('services/apis/messages')) {
        return {
          getAnnouncementList: () => Promise.resolve({ success: true, data: [] }),
          getUnreadCount: () => Promise.resolve({ success: true, data: 0 })
        }
      }
      if (module.includes('services/apis/social')) {
        return { getUnread: () => Promise.resolve({ success: true, data: { total: 0 } }) }
      }
      if (module.includes('social-realtime')) return { ensureConnected() {} }
      if (module.includes('services/apis/user')) {
        return {
          getAvatar: () => Promise.resolve({ success: false }),
          getProfile: () => Promise.resolve({ success: false })
        }
      }
      if (module.includes('feature-config')) {
        return { getHomeSections: () => [] }
      }
      if (module.includes('utils/theme')) return {}
      if (module.includes('utils/tab-bar')) return {}
      if (module.includes('utils/i18n')) return i18n
      if (module.includes('utils/schedule')) return scheduleUtils
      return {}
    }
  }
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../pages/index/index.js'), 'utf8'),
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

function scheduleData(week) {
  return {
    week,
    scheduleList: [{ column: 0, scheduleName: 'Math', row: 0, length: 2 }]
  }
}

test('home schedule loading ends on success', async () => {
  const { page, requests } = createIndexPage()
  page.loadEditorialSummary()
  assert.equal(requests.length, 1)
  assert.equal(page.data.scheduleLoading, true)

  requests[0].resolve({ success: true, data: scheduleData(3) })
  await flush()

  assert.equal(page.data.scheduleLoading, false)
  assert.equal(page.data.scheduleLoaded, true)
  assert.equal(page.data.scheduleFailed, false)
  assert.equal(page.data.scheduleUnavailable, false)
})

test('home schedule loading ends on failure', async () => {
  const { page, requests } = createIndexPage()
  page.loadEditorialSummary()
  requests[0].resolve({ success: false, message: 'network timeout' })
  await flush()

  assert.equal(page.data.scheduleLoading, false)
  assert.equal(page.data.scheduleLoaded, false)
  assert.equal(page.data.scheduleFailed, true)
})

test('home schedule loading ends on an early exit', async () => {
  const { page, requests } = createIndexPage({ mockMode: false, noRequest: true })
  page.loadEditorialSummary()

  assert.equal(requests.length, 0)
  assert.equal(page.data.scheduleLoading, false)
  assert.equal(page.data.scheduleUnavailable, true)

  // Retry takes the same early exit and must not leave the skeleton spinning.
  page.retrySchedule()
  assert.equal(page.data.scheduleLoading, false)
  assert.equal(page.data.scheduleUnavailable, true)
})

test('home schedule loading ends when the request throws synchronously', () => {
  const { page } = createIndexPage({ scheduleThrows: true })
  page.loadEditorialSummary()

  assert.equal(page.data.scheduleLoading, false)
  assert.equal(page.data.scheduleFailed, true)
})

test('home schedule retry leaves the loading state on success', async () => {
  const { page, requests } = createIndexPage()
  page.data.scheduleLoading = false
  page.retrySchedule()
  assert.equal(page.data.scheduleLoading, true)
  assert.equal(requests.length, 1)

  requests[0].resolve({ success: true, data: scheduleData(5) })
  await flush()
  assert.equal(page.data.scheduleLoading, false)
  assert.equal(page.data.scheduleLoaded, true)
})

test('home today card is unavailable, not empty, when the current week is unknown', async () => {
  const { page, requests } = createIndexPage()
  page.loadEditorialSummary()
  requests[0].resolve({
    success: true,
    data: {
      week: 0,
      scheduleList: [0, 1, 2, 3, 4, 5, 6].map((column) => ({
        column,
        scheduleName: 'Any week',
        row: 0,
        length: 2,
        minScheduleWeek: 1,
        maxScheduleWeek: 8
      }))
    }
  })
  await flush()

  assert.equal(page.data.scheduleLoading, false)
  assert.equal(page.data.scheduleLoaded, false)
  assert.equal(page.data.scheduleUnavailable, true)
  assert.equal(page.data.scheduleFailed, false)
  assert.equal(page.data.firstClass, null)
  assert.equal(page.data.todayClassCount, 0)
  assert.equal(page.data.weekKnown, false)
  assert.equal(page.data.weekBadgeText, '')
  assert.equal(page.data.todayWeekSideText, '')
})
