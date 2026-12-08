const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const { createMeRuntime, createDeferred, flush } = require('./helpers/me-harness.js')
const { clearModule } = require('./helpers/module.js')

const ROOT = path.resolve(__dirname, '..')

async function settle() {
  for (let i = 0; i < 4; i += 1) {
    await flush()
  }
}

test('home: unread status updates the tab bar badge without throwing', async function (t) {
  const tabBarModule = require(path.join(ROOT, 'utils/tab-bar.js'))
  const rt = createMeRuntime({
    stubs: {
      'utils/tab-bar.js': tabBarModule,
      'services/auth.js': { getSessionToken: () => 'tok-1', clearSession() {} },
      'services/apis/messages.js': {
        getUnreadCount: () => Promise.resolve({ success: true, data: 2 })
      },
      'services/apis/social.js': {
        getUnread: () => Promise.resolve({ success: true, data: { total: 3 } })
      }
    }
  })
  t.after(rt.restore)
  t.after(() => tabBarModule.resetMessagesUnread())
  const tabBar = rt.mountComponent('custom-tab-bar/index.js')
  rt.setTabBar(tabBar)
  const page = rt.mountPage('pages/index/index.js')
  page.loadInboxStatus()
  await settle()
  assert.equal(page.data.inboxUnreadCount, 5)
  assert.equal(tabBar.data.messagesUnread, 5)
})

test('inbox: a list request started before mark-all cannot bring unread items back', async function (t) {
  const listGate = createDeferred()
  const rt = createMeRuntime({
    stubs: {
      'services/apis/messages.js': {
        getAnnouncementList: () => new Promise(function () {}),
        getInteractionList: () => listGate.promise,
        getUnreadCount: () => Promise.resolve({ success: true, data: 1 }),
        markAllMessagesRead: () => Promise.resolve({ success: true })
      },
      'services/apis/social.js': {
        getUnread: () => Promise.resolve({ success: true, data: { total: 0 } }),
        getConversations: () => new Promise(function () {})
      },
      'services/social-realtime.js': { ensureConnected() {}, on: () => () => {} }
    }
  })
  t.after(rt.restore)
  const page = rt.mountPage('pages/inbox/inbox.js')
  page.onLoad()
  await settle()
  assert.equal(page.data.interactionUnreadCount, 1)

  page.loadInteractionList(1, true) // in flight with the old unread state
  page.markAllInteractionRead()
  await settle()
  listGate.resolve({
    success: true,
    data: [{ id: 'm1', isRead: false, title: 'hi', createTime: '2026-12-08T00:00:00Z' }]
  })
  await settle()

  assert.equal(page.data.interactionUnreadCount, 0)
  assert.ok(
    page.data.interactionList.every((item) => item.isRead === true),
    'late list response must not show unread items'
  )
  assert.equal(page.data.interactionLoading, false)
})

function settingsRuntime(action) {
  let statusCalls = 0
  return createMeRuntime({
    stubs: {
      'services/auth.js': { getSessionToken: () => 'tok-1', clearSession() {} },
      'services/apis/campusCredential.js': Object.assign(
        {
          getCampusCredentialStatus: () => {
            statusCalls += 1
            if (statusCalls === 1) {
              return Promise.resolve({
                success: true,
                data: {
                  hasActiveConsent: true,
                  hasSavedCredential: true,
                  quickAuthEnabled: true,
                  consentedAt: '2026-01-01T00:00:00Z',
                  maskedCampusAccount: '20****01'
                }
              })
            }
            return Promise.reject(new Error('refresh down'))
          }
        },
        action
      )
    }
  })
}

test('settings: revoke + failed refresh clears masked account and consent time', async function (t) {
  const rt = settingsRuntime({
    revokeCampusCredentialConsent: () => Promise.resolve({ success: true })
  })
  t.after(rt.restore)
  const page = rt.mountPage('pages/settings/settings.js')
  page.onLoad()
  await settle()
  assert.equal(page.data.campusCredential.maskedCampusAccount, '20****01')

  page.handleCampusCredentialRevoke()
  await settle()

  const cred = page.data.campusCredential
  assert.equal(page.data.campusCredentialFailed, true)
  assert.equal(cred.maskedCampusAccount, '')
  assert.equal(cred.consentedAt, '')
  assert.equal(cred.hasActiveConsent, false)
  assert.ok(cred.revokedAt, 'revokedAt falls back to now')
})

test('settings: delete + failed refresh clears masked account and consent time', async function (t) {
  const rt = settingsRuntime({
    deleteCampusCredential: () => Promise.resolve({ success: true })
  })
  t.after(rt.restore)
  const page = rt.mountPage('pages/settings/settings.js')
  page.onLoad()
  await settle()

  page.handleCampusCredentialDelete()
  await settle()

  const cred = page.data.campusCredential
  assert.equal(cred.maskedCampusAccount, '')
  assert.equal(cred.consentedAt, '')
  assert.equal(cred.hasSavedCredential, false)
})

test('settings: quick-auth toggle + failed refresh keeps the saved credential identity', async function (t) {
  const rt = settingsRuntime({
    updateQuickAuth: () => Promise.resolve({ success: true })
  })
  t.after(rt.restore)
  const page = rt.mountPage('pages/settings/settings.js')
  page.onLoad()
  await settle()

  page.handleQuickAuthSwitch({ detail: { value: false } })
  await settle()

  const cred = page.data.campusCredential
  assert.equal(cred.quickAuthEnabled, false)
  assert.equal(cred.hasSavedCredential, true)
  assert.equal(cred.maskedCampusAccount, '20****01')
  assert.equal(cred.consentedAt, '2026-01-01T00:00:00Z')
})

test('tab bar: logout resets the shared unread count so sync does not push it', function () {
  const tabBarPath = path.join(ROOT, 'utils/tab-bar.js')
  const authPath = path.join(ROOT, 'services/auth.js')
  const prevWx = global.wx
  global.wx = {
    getStorageSync: () => '',
    removeStorageSync() {},
    setStorageSync() {}
  }
  clearModule(tabBarPath)
  clearModule(authPath)
  try {
    const tabBar = require(tabBarPath)
    const auth = require(authPath)
    tabBar.setMessagesUnread(5)
    assert.equal(tabBar.getMessagesUnread(), 5)
    auth.clearSession()

    const pushed = []
    const page = { getTabBar: () => ({ update: (d) => pushed.push(d) }) }
    tabBar.syncTabBar(page, 0)
    assert.equal(pushed.length, 1)
    assert.equal(pushed[0].messagesUnread, 0)
  } finally {
    global.wx = prevWx
    clearModule(tabBarPath)
    clearModule(authPath)
  }
})
