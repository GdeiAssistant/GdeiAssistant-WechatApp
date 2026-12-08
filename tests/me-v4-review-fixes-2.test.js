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

function chatStubs(social, extra) {
  return Object.assign(
    {
      'services/auth.js': { getSessionToken: () => 'tok-1' },
      'services/social-realtime.js': { ensureConnected() {}, on: () => () => {} },
      'services/social-avatar.js': { attachDisplayAvatar: (p) => Promise.resolve(p) },
      'services/social-chat-image.js': {
        syncSession() {},
        attachDisplayPaths: (list) => Promise.resolve(list),
        clearCache() {}
      },
      'services/apis/social.js': social
    },
    extra
  )
}

const conv = (canSend) => ({ success: true, data: { id: 'c1', canSend, peer: { id: 'p1' } } })

test('chat: sending stays disabled until a permission answer arrives', async function (t) {
  const rt = createMeRuntime({ stubs: chatStubs({}) })
  t.after(rt.restore)
  const chat = rt.mountPage('pages/chat/chat.js')
  assert.equal(chat.data.canSend, false)
})

test('chat: an older canSend:false is kept when the newer request fails', async function (t) {
  const queue = []
  const sendCalls = []
  const rt = createMeRuntime({
    stubs: chatStubs({
      getConversation: () => {
        const d = createDeferred()
        queue.push(d)
        return d.promise
      },
      getMessages: () => Promise.resolve({ success: true, data: { items: [], hasMore: false } }),
      markConversationRead: () => Promise.resolve({ success: true }),
      sendMessage: (id, clientId, content) => {
        sendCalls.push(content)
        return Promise.resolve({ success: false, message: 'blocked' })
      }
    })
  })
  t.after(rt.restore)
  const chat = rt.mountPage('pages/chat/chat.js')
  chat._pageVisible = true
  chat.setData({ conversationId: 'c1', selfId: 'self', canSend: true })

  chat.pullNewer() // older
  chat.pullNewer() // newer
  queue[0].resolve(conv(false))
  await settle()
  queue[1].reject(new Error('network'))
  await settle()

  assert.equal(chat.data.canSend, false)
  chat.onDraftInput({ detail: { value: 'hello' } })
  chat.send()
  await settle()
  assert.deepEqual(sendCalls, [])
})

test('chat: a failed bubble cannot be resent after permission turns false', async function (t) {
  let historyCalls = 0
  let convCalls = 0
  const sendCalls = []
  const rt = createMeRuntime({
    stubs: chatStubs({
      getMe: () => Promise.resolve({ success: true, data: { id: 'self' } }),
      getConversation: () => {
        convCalls += 1
        return Promise.resolve(conv(convCalls === 1))
      },
      getMessages: () => {
        historyCalls += 1
        if (historyCalls === 1) return Promise.resolve({ success: false, message: 'down' })
        return Promise.resolve({ success: true, data: { items: [], hasMore: false } })
      },
      markConversationRead: () => Promise.resolve({ success: true }),
      sendMessage: (id, clientId, content) => {
        sendCalls.push(content)
        return Promise.resolve({ success: false, message: 'send failed' })
      }
    })
  })
  t.after(rt.restore)
  const chat = rt.mountPage('pages/chat/chat.js')
  chat._pageVisible = true
  chat.onLoad({ id: 'c1', peerId: 'p1' })
  await settle()
  chat.onDraftInput({ detail: { value: 'unsent' } })
  chat.send()
  await settle()
  assert.equal(sendCalls.length, 1)

  chat.retryBootstrap() // conversation now answers canSend:false
  await settle()
  assert.equal(chat.data.canSend, false)
  const kept = chat.data.messages.filter((m) => m.status === 'failed')[0]
  assert.equal(kept.content, 'unsent')
  chat.retryMessage({ currentTarget: { dataset: { clientId: kept.clientMessageId } } })
  await settle()
  assert.equal(sendCalls.length, 1)
})

test('chat: a message that fails while history images download stays failed', async function (t) {
  let historyCalls = 0
  const imageGate = createDeferred()
  const sendGate = createDeferred()
  const sendCalls = []
  const rt = createMeRuntime({
    stubs: chatStubs(
      {
        getMe: () => Promise.resolve({ success: true, data: { id: 'self' } }),
        getConversation: () => Promise.resolve(conv(true)),
        getMessages: () => {
          historyCalls += 1
          if (historyCalls === 1) return Promise.resolve({ success: false, message: 'down' })
          return Promise.resolve({
            success: true,
            data: {
              items: [{ id: 'm1', seq: '5', senderId: 'p1', type: 'IMAGE', createdAt: '19:40' }],
              hasMore: false
            }
          })
        },
        markConversationRead: () => Promise.resolve({ success: true }),
        sendMessage: (id, clientId, content) => {
          sendCalls.push(content)
          return sendGate.promise
        }
      },
      {
        'services/social-chat-image.js': {
          syncSession() {},
          attachDisplayPaths: (list) => {
            const hasImage = list.some((m) => m.type === 'IMAGE' && m.id)
            return hasImage ? imageGate.promise.then(() => list) : Promise.resolve(list)
          },
          clearCache() {}
        }
      }
    )
  })
  t.after(rt.restore)
  const chat = rt.mountPage('pages/chat/chat.js')
  chat._pageVisible = true
  chat.onLoad({ id: 'c1', peerId: 'p1' })
  await settle()
  chat.onDraftInput({ detail: { value: 'late' } })
  chat.send() // pending, history still failed
  await settle()
  assert.equal(chat.data.messages.filter((m) => m.status === 'pending').length, 1)

  chat.retryBootstrap() // history resolved, image download pending
  await settle()
  sendGate.reject(new Error('send failed')) // bubble becomes failed meanwhile
  await settle()
  imageGate.resolve()
  await settle()

  const failed = chat.data.messages.filter((m) => m.status === 'failed')
  assert.equal(failed.length, 1)
  assert.equal(chat.data.messages.filter((m) => m.status === 'pending').length, 0)
  assert.equal(failed[0].content, 'late')
  chat.retryMessage({ currentTarget: { dataset: { clientId: failed[0].clientMessageId } } })
  await settle()
  assert.equal(sendCalls.length, 2)
})

test('settings: delete success applies the response state even if the refresh fails', async function (t) {
  let statusCalls = 0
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
        deleteCampusCredential: () =>
          Promise.resolve({
            success: true,
            data: { hasActiveConsent: false, revokedAt: '2026-12-08T00:00:00Z' }
          })
      }
    }
  })
  t.after(rt.restore)
  const page = rt.mountPage('pages/settings/settings.js')
  page.onLoad()
  await settle()
  assert.equal(page.data.campusCredential.hasActiveConsent, true)

  page.handleCampusCredentialDelete()
  await settle()

  assert.equal(page.data.campusCredentialFailed, true)
  assert.equal(page.data.campusCredential.hasActiveConsent, false)
  assert.equal(page.data.campusCredential.hasSavedCredential, false)
  assert.equal(page.data.campusCredential.revokedAt, '2026-12-08T00:00:00Z')
})

test('inbox: a refresh started before mark-all completes cannot restore the badge', async function (t) {
  const unreadQueue = []
  const writeGate = createDeferred()
  const rt = createMeRuntime({
    stubs: {
      'services/apis/messages.js': {
        getAnnouncementList: () => new Promise(function () {}),
        getInteractionList: () => new Promise(function () {}),
        getUnreadCount: () => {
          const d = createDeferred()
          unreadQueue.push(d)
          return d.promise
        },
        markAllMessagesRead: () => writeGate.promise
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

  page.markAllInteractionRead()
  page.refreshInteraction() // pull to refresh before the write completes
  await settle()
  writeGate.resolve({ success: true })
  await settle()
  unreadQueue[unreadQueue.length - 1].resolve({ success: true, data: 1 })
  await settle()

  assert.equal(page.data.interactionUnreadCount, 0)
  assert.equal(tabBar.data.messagesUnread, 0)
})

test('blockList: a failed unblock is visible even when an earlier refresh failed', async function (t) {
  let listCalls = 0
  const rt = createMeRuntime({
    stubs: {
      'services/social-avatar.js': { attachDisplayAvatars: (list) => Promise.resolve(list) },
      'services/apis/social.js': {
        getBlocks: () => {
          listCalls += 1
          if (listCalls === 1) {
            return Promise.resolve({
              success: true,
              data: { items: [{ id: 'u1', nickname: 'U' }] }
            })
          }
          return Promise.resolve({ success: false, message: 'list failed' })
        },
        unblockUser: () => Promise.resolve({ success: false, message: 'unblock failed' })
      }
    }
  })
  t.after(rt.restore)
  const page = rt.mountPage('subpackages/social/blockList/blockList.js')
  page.onShow()
  await settle()
  page.retryLoad() // refresh fails, list rows stay
  await settle()
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.users.length, 1)

  page.unblock({ currentTarget: { dataset: { id: 'u1' } } })
  await settle()

  assert.equal(page.data.errorMessage, 'unblock failed')
  const wxml = read('subpackages/social/blockList/blockList.wxml')
  const alert = wxml.match(
    /<view class="v4-alert" wx:if="\{\{([^"]+)\}\}">\{\{errorMessage\}\}<\/view>/
  )
  assert.ok(alert, 'blockList template must render errorMessage')
  assert.equal(evalCondition(alert[1], page.data), true)
})
