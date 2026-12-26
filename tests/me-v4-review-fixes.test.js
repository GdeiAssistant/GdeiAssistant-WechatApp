const test = require('node:test')
const assert = require('node:assert/strict')

const {
  createMeRuntime,
  createDeferred,
  flush,
  read,
  evalCondition
} = require('./helpers/me-harness.js')

async function settle() {
  for (let i = 0; i < 4; i += 1) {
    await flush()
  }
}

test('settings: revoke success followed by a failed refresh keeps the page revoked and quick auth needs consent again', async function (t) {
  let statusCalls = 0
  const quickAuthCalls = []
  const rt = createMeRuntime({
    stubs: {
      'services/auth.js': { getSessionToken: () => 'tok-1', clearSession() {} },
      'services/apis/campusCredential.js': {
        getCampusCredentialStatus: () => {
          statusCalls += 1
          if (statusCalls === 1) {
            return Promise.resolve({
              success: true,
              data: { hasActiveConsent: true, hasSavedCredential: true, quickAuthEnabled: true }
            })
          }
          return Promise.reject(new Error('refresh down'))
        },
        revokeCampusCredentialConsent: () => Promise.resolve({ success: true }),
        updateQuickAuth: (enabled) => {
          quickAuthCalls.push(enabled)
          return Promise.resolve({ success: true })
        }
      }
    }
  })
  t.after(rt.restore)

  const page = rt.mountPage('pages/settings/settings.js')
  page.onLoad()
  await settle()
  assert.equal(page.data.campusCredential.hasActiveConsent, true)

  page.handleCampusCredentialRevoke()
  await settle()

  assert.equal(page.data.campusCredentialFailed, true)
  assert.equal(page.data.campusCredential.hasActiveConsent, false)
  assert.equal(page.data.campusCredential.hasSavedCredential, false)
  assert.equal(page.data.campusCredential.quickAuthEnabled, false)

  page.handleQuickAuthSwitch({ detail: { value: true } })
  await settle()
  assert.deepEqual(quickAuthCalls, [])
  assert.equal(page.data.campusCredential.quickAuthEnabled, false)
})

function chatStubs(extra) {
  return Object.assign(
    {
      'services/auth.js': { getSessionToken: () => 'tok-1' },
      'services/social-realtime.js': { ensureConnected() {}, on: () => () => {} },
      'services/social-avatar.js': { attachDisplayAvatar: (p) => Promise.resolve(p) },
      'services/social-chat-image.js': {
        syncSession() {},
        attachDisplayPaths: (list) => Promise.resolve(list),
        clearCache() {}
      }
    },
    extra
  )
}

test('chat: an older conversation response cannot re-enable sending after a newer one disabled it', async function (t) {
  const convQueue = []
  const sendCalls = []
  const rt = createMeRuntime({
    stubs: chatStubs({
      'services/apis/social.js': {
        getConversation: () => {
          const d = createDeferred()
          convQueue.push(d)
          return d.promise
        },
        getMessages: () => Promise.resolve({ success: true, data: { items: [], hasMore: false } }),
        markConversationRead: () => Promise.resolve({ success: true }),
        sendMessage: (convId, clientMessageId, content) => {
          sendCalls.push(content)
          return Promise.resolve({ success: false, message: 'blocked' })
        }
      }
    })
  })
  t.after(rt.restore)

  const chat = rt.mountPage('pages/chat/chat.js')
  chat._pageVisible = true
  chat.setData({ conversationId: 'c1', selfId: 'self', canSend: true })

  chat.pullNewer() // older
  chat.pullNewer() // newer
  const conv = (canSend) => ({ success: true, data: { id: 'c1', canSend, peer: { id: 'p1' } } })
  convQueue[1].resolve(conv(false))
  await settle()
  assert.equal(chat.data.canSend, false)
  convQueue[0].resolve(conv(true))
  await settle()

  assert.equal(chat.data.canSend, false)
  chat.onDraftInput({ detail: { value: 'hello' } })
  chat.send()
  await settle()
  assert.deepEqual(sendCalls, [])
})

test('chat: retrying history load keeps failed local messages and their resend entry', async function (t) {
  let historyCalls = 0
  const sendCalls = []
  const rt = createMeRuntime({
    stubs: chatStubs({
      'services/apis/social.js': {
        getMe: () => Promise.resolve({ success: true, data: { id: 'self' } }),
        getConversation: () =>
          Promise.resolve({
            success: true,
            data: { id: 'c1', canSend: true, peer: { id: 'p1', nickname: 'P' } }
          }),
        getMessages: () => {
          historyCalls += 1
          if (historyCalls === 1) {
            return Promise.resolve({ success: false, message: 'history down' })
          }
          return Promise.resolve({
            success: true,
            data: {
              items: [{ id: 'm1', seq: '5', senderId: 'p1', content: 'hi', createdAt: '19:40' }],
              hasMore: false
            }
          })
        },
        markConversationRead: () => Promise.resolve({ success: true }),
        sendMessage: (convId, clientId, content) => {
          sendCalls.push(content)
          return Promise.resolve({ success: false, message: 'send failed' })
        }
      }
    })
  })
  t.after(rt.restore)

  const chat = rt.mountPage('pages/chat/chat.js')
  chat._pageVisible = true
  chat.onLoad({ id: 'c1', peerId: 'p1' })
  await settle()
  assert.equal(chat.data.loadFailed, true)

  chat.onDraftInput({ detail: { value: 'unsent' } })
  chat.send()
  await settle()
  assert.equal(chat.data.messages.filter((m) => m.status === 'failed').length, 1)

  chat.retryBootstrap()
  await settle()

  assert.equal(chat.data.loadFailed, false)
  assert.equal(chat.data.messages.filter((m) => m.status === 'failed').length, 1)
  assert.ok(chat.data.messages.some((m) => m.id === 'm1'))
  const kept = chat.data.messages.filter((m) => m.status === 'failed')[0]
  assert.equal(kept.content, 'unsent')
  assert.equal(sendCalls.length, 1)
  chat.retryMessage({ currentTarget: { dataset: { clientId: kept.clientMessageId } } })
  await settle()
  assert.deepEqual(sendCalls, ['unsent', 'unsent'])
})

test('dmPrivacy: a stale in-flight query cannot overwrite a saved choice', async function (t) {
  const queue = []
  const rt = createMeRuntime({
    stubs: {
      'services/apis/social.js': {
        getPrivacy: () => {
          const d = createDeferred()
          queue.push(d)
          return d.promise
        },
        updatePrivacy: (dmPolicy) => Promise.resolve({ success: true, data: { dmPolicy } })
      }
    }
  })
  t.after(rt.restore)

  const page = rt.mountPage('subpackages/social/dmPrivacy/dmPrivacy.js')
  page.onShow()
  page.selectPolicy({ currentTarget: { dataset: { value: 'NONE' } } })
  await settle()
  assert.equal(page.data.dmPolicy, 'NONE')

  queue[0].resolve({ success: true, data: { dmPolicy: 'ALL' } })
  await settle()
  assert.equal(page.data.dmPolicy, 'NONE')
})

test('conversationList: a first page with hasMore does not replace the summary unread total', async function (t) {
  const listQueue = []
  const rt = createMeRuntime({
    stubs: {
      'services/apis/messages.js': {
        getUnreadCount: () => Promise.resolve({ success: true, data: 0 })
      },
      'services/apis/social.js': {
        getUnread: () => Promise.resolve({ success: true, data: { total: 1 } }),
        getConversations: () => {
          const d = createDeferred()
          listQueue.push(d)
          return d.promise
        }
      },
      'services/social-realtime.js': { ensureConnected() {}, on: () => () => {} },
      'services/social-avatar.js': { attachDisplayAvatars: (peers) => Promise.resolve(peers) }
    }
  })
  t.after(rt.restore)

  const tabBar = rt.mountComponent('custom-tab-bar/index.js')
  rt.setTabBar(tabBar)
  const page = rt.mountPage('pages/conversationList/conversationList.js')
  t.after(() => page.onHide())
  page.onShow()
  await settle()
  assert.equal(page.data.directUnreadCount, 1)

  const items = []
  for (let i = 0; i < 20; i += 1) {
    items.push({ id: 'c' + i, unreadCount: 0, peer: { id: 'p' + i, nickname: 'P' + i } })
  }
  listQueue[0].resolve({ success: true, data: { items, hasMore: true, nextCursor: 'n' } })
  await settle()

  assert.equal(page.data.conversations.length, 20)
  assert.equal(page.data.directUnreadCount, 1)
  assert.equal(tabBar.data.messagesUnread, 1)
})

test('inbox: a stale unread query cannot restore the badge after mark-all-read', async function (t) {
  const unreadQueue = []
  const rt = createMeRuntime({
    stubs: {
      'services/apis/messages.js': {
        getAnnouncementList: () => new Promise(function () {}),
        getInteractionList: () => new Promise(function () {}),
        getAnnouncementUnreadCount: () => Promise.resolve({ success: true, data: 0 }),
        getUnreadCount: () => {
          const d = createDeferred()
          unreadQueue.push(d)
          return d.promise
        },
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

  const tabBar = rt.mountComponent('custom-tab-bar/index.js')
  rt.setTabBar(tabBar)
  const page = rt.mountPage('pages/inbox/inbox.js')
  page.onLoad()
  await settle()
  unreadQueue[0].resolve({ success: true, data: 1 })
  await settle()
  assert.equal(page.data.interactionUnreadCount, 1)

  page.onShow() // unreadQueue[1] stays in flight
  page.markAllInteractionRead()
  await settle()
  assert.equal(page.data.interactionUnreadCount, 0)

  unreadQueue[1].resolve({ success: true, data: 1 })
  await settle()
  assert.equal(page.data.interactionUnreadCount, 0)
  assert.equal(tabBar.data.messagesUnread, 0)
})

test('blockList: a failed unblock shows its message while the list is displayed', async function (t) {
  const rt = createMeRuntime({
    stubs: {
      'services/social-avatar.js': { attachDisplayAvatars: (list) => Promise.resolve(list) },
      'services/apis/social.js': {
        getBlocks: () =>
          Promise.resolve({ success: true, data: { items: [{ id: 'u1', nickname: 'U' }] } }),
        unblockUser: () => Promise.resolve({ success: false, message: 'unblock failed' })
      }
    }
  })
  t.after(rt.restore)

  const page = rt.mountPage('subpackages/social/blockList/blockList.js')
  page.onShow()
  await settle()
  assert.equal(page.data.users.length, 1)

  page.unblock({ currentTarget: { dataset: { id: 'u1' } } })
  await settle()

  assert.equal(page.data.errorMessage, 'unblock failed')
  assert.equal(page.data.loadFailed, false)
  const wxml = read('subpackages/social/blockList/blockList.wxml')
  const alert = wxml.match(
    /<view class="v4-alert" wx:if="\{\{([^"]+)\}\}">\{\{errorMessage\}\}<\/view>/
  )
  assert.ok(alert, 'blockList template must render errorMessage')
  assert.equal(evalCondition(alert[1], page.data), true)
})
