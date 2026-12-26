const test = require('node:test')
const assert = require('node:assert/strict')

const { createMeRuntime, createDeferred, flush, read } = require('./helpers/me-harness.js')

test('conversationList: error vs empty, retry banner keeps items, latest-request-wins, and tab-bar unread badge sync', async function (t) {
  let unreadInteraction = 2
  let unreadDirect = 3
  const listQueue = []

  const rt = createMeRuntime({
    stubs: {
      'services/apis/messages.js': {
        getUnreadCount: () => Promise.resolve({ success: true, data: unreadInteraction })
      },
      'services/apis/social.js': {
        getUnread: () => Promise.resolve({ success: true, data: { total: unreadDirect } }),
        getConversations: () => {
          const d = createDeferred()
          listQueue.push(d)
          return d.promise
        }
      },
      'services/social-realtime.js': {
        ensureConnected() {},
        on: () => () => {}
      },
      'services/social-avatar.js': {
        attachDisplayAvatars: (peers) => Promise.resolve(peers)
      }
    }
  })
  t.after(rt.restore)

  const tabBar = rt.mountComponent('custom-tab-bar/index.js')
  rt.setTabBar(tabBar)
  const page = rt.mountPage('pages/conversationList/conversationList.js')

  // 1. Initial load fails -> error state, never empty state
  page.onShow()
  assert.equal(listQueue.length, 1)
  listQueue[0].reject(new Error('network down'))
  await flush()
  await flush()

  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loadError, 'network down')
  assert.equal(page.data.conversations.length, 0)
  assert.equal(tabBar.data.messagesUnread, 5)
  assert.equal(tabBar.data.messagesBadgeText, '5')

  // 2. Retry succeeds -> clears error and displays conversations + unread count
  page.retryLoad()
  listQueue[1].resolve({
    success: true,
    data: {
      items: [
        {
          id: 'c1',
          unreadCount: 3,
          updatedAt: '19:42',
          peer: { id: 'p1', nickname: '陈同学' },
          lastMessage: { type: 'TEXT', content: '请问台灯还在吗？' }
        }
      ],
      nextCursor: null,
      hasMore: false
    }
  })
  await flush()
  await flush()

  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.conversations.length, 1)
  assert.equal(page.data.conversations[0].peer.nickname, '陈同学')

  // 3. Refresh fails while conversations shown -> keeps conversations & shows retry banner
  page.onPullDownRefresh()
  listQueue[2].resolve({ success: false, message: 'refresh timeout' })
  await flush()
  await flush()

  assert.equal(page.data.conversations.length, 1)
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loadError, 'refresh timeout')

  // 4. Latest-request-wins: stale success AND stale failure cannot overwrite newer response
  page.loadList(true) // req 3 (stale success)
  page.loadList(true) // req 4 (stale failure)
  page.loadList(true) // req 5 (newest)
  listQueue[5].resolve({
    success: true,
    data: {
      items: [
        {
          id: 'c-new',
          unreadCount: 0,
          updatedAt: '20:00',
          peer: { id: 'p2', nickname: '林同学' },
          lastMessage: { type: 'TEXT', content: '最新消息' }
        }
      ],
      nextCursor: null,
      hasMore: false
    }
  })
  await flush()
  await flush()
  assert.equal(page.data.conversations[0].id, 'c-new')

  listQueue[3].resolve({
    success: true,
    data: { items: [{ id: 'c-old', peer: { id: 'p9', nickname: '旧消息' } }], hasMore: false }
  })
  listQueue[4].reject(new Error('stale error'))
  await flush()
  await flush()
  assert.equal(page.data.conversations[0].id, 'c-new')
  assert.equal(page.data.loadFailed, false)

  // 5. Returning to tab after reading updates unread badge to 0
  unreadInteraction = 0
  unreadDirect = 0
  page.onHide()
  page.onShow()
  listQueue[6].resolve({ success: true, data: { items: [], hasMore: false } })
  await flush()
  await flush()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.conversations.length, 0)
  assert.equal(tabBar.data.messagesUnread, 0)
  assert.equal(tabBar.data.messagesBadgeText, '')

  // Navigation entries
  page.openInbox()
  page.openUserSearch()
  assert.deepEqual(rt.calls.navigateTo, [
    '/pages/inbox/inbox',
    '/subpackages/social/userSearch/userSearch'
  ])
  page.onUnload()
})

test('inbox: marks every announcement read and restores the count when that fails', async function (t) {
  let serverUnread = 4
  let writeSucceeds = false
  const rt = createMeRuntime({
    stubs: {
      'services/apis/messages.js': {
        getAnnouncementList: () => Promise.resolve({ success: true, data: [] }),
        getAnnouncementUnreadCount: () => Promise.resolve({ success: true, data: serverUnread }),
        markAllAnnouncementsRead: () => {
          if (writeSucceeds) serverUnread = 0
          return Promise.resolve({ success: writeSucceeds, message: 'write failed' })
        },
        getUnreadCount: () => Promise.resolve({ success: true, data: 2 })
      },
      'services/apis/social.js': {
        getUnread: () => Promise.resolve({ success: true, data: { total: 0 } })
      },
      'services/social-realtime.js': { ensureConnected() {}, on: () => () => {} }
    }
  })
  t.after(rt.restore)
  const page = rt.mountPage('pages/inbox/inbox.js')

  page.onLoad()
  page.onShow()
  await flush()
  assert.equal(page.data.announcementUnreadCount, 4)

  await page.markAllAnnouncementsRead()
  assert.equal(page.data.announcementUnreadCount, 4)

  writeSucceeds = true
  const pending = page.markAllAnnouncementsRead()
  assert.equal(page.data.announcementUnreadCount, 0)
  await pending
  await page.loadAnnouncementMeta()
  assert.equal(page.data.announcementUnreadCount, 0)
  assert.equal(page.data.interactionUnreadCount, 2)
})

test('inbox: unread counts after reading/returning, error vs empty, retry banner and latest-request-wins', async function (t) {
  const annQueue = []
  const intQueue = []
  let serverInteractionUnread = 2
  let serverDirectUnread = 1

  const rt = createMeRuntime({
    stubs: {
      'services/apis/messages.js': {
        getAnnouncementList: () => {
          const d = createDeferred()
          annQueue.push(d)
          return d.promise
        },
        getInteractionList: () => {
          const d = createDeferred()
          intQueue.push(d)
          return d.promise
        },
        getUnreadCount: () => Promise.resolve({ success: true, data: serverInteractionUnread }),
        getAnnouncementUnreadCount: () => Promise.resolve({ success: true, data: 0 }),
        markMessageRead: () => Promise.resolve({ success: true }),
        markAllMessagesRead: () => Promise.resolve({ success: true })
      },
      'services/apis/social.js': {
        getUnread: () => Promise.resolve({ success: true, data: { total: serverDirectUnread } })
      },
      'services/social-realtime.js': {
        ensureConnected() {},
        on: () => () => {}
      }
    }
  })
  t.after(rt.restore)

  const tabBar = rt.mountComponent('custom-tab-bar/index.js')
  rt.setTabBar(tabBar)
  const page = rt.mountPage('pages/inbox/inbox.js')

  page.onLoad()
  page.onShow()
  await flush()
  assert.equal(page.data.interactionUnreadCount, 2)
  assert.equal(page.data.directUnreadCount, 1)
  assert.equal(tabBar.data.messagesUnread, 3)

  // Announcement initial fail -> error state (not empty)
  annQueue[0].reject(new Error('ann down'))
  await flush()
  await flush()
  assert.equal(page.data.announcementFailed, true)
  assert.equal(page.data.announcementList.length, 0)

  // Announcement retry succeeds, then stale failure + stale success ignored
  page.retryAnnouncement() // annQueue[1]
  page.retryAnnouncement() // annQueue[2]
  await flush()
  annQueue[2].resolve({
    success: true,
    data: [{ id: 'a2', title: '期末考试安排', content: '正文', publishDate: '12/06' }]
  })
  await flush()
  await flush()
  annQueue[1].reject(new Error('stale ann fail'))
  await flush()
  assert.equal(page.data.announcementFailed, false)
  assert.equal(page.data.announcementList[0].id, 'a2')

  // Refresh fail while announcement shown -> keeps item and sets retry banner flag
  page.onPullDownRefresh()
  await flush()
  annQueue[3].resolve({ success: false, message: 'ann refresh fail' })
  await flush()
  await flush()
  assert.equal(page.data.announcementList.length, 1)
  assert.equal(page.data.announcementFailed, true)

  // Switch to interaction tab, mark single read, then mark all read
  page.switchTab({ currentTarget: { dataset: { key: 'interaction' } } })
  await flush()
  intQueue[0].resolve({
    success: true,
    data: [
      {
        id: 'i1',
        module: 'topic',
        targetId: '10',
        title: '林同学',
        content: '回复了你',
        isRead: false
      },
      {
        id: 'i2',
        module: 'topic',
        targetId: '11',
        title: '陈同学',
        content: '赞了你',
        isRead: false
      }
    ]
  })
  await flush()
  await flush()

  page.openInteractionItem({ currentTarget: { dataset: { index: 0 } } })
  assert.equal(page.data.interactionUnreadCount, 1)
  assert.equal(tabBar.data.messagesUnread, 2)

  page.markAllInteractionRead()
  assert.equal(page.data.interactionUnreadCount, 0)
  assert.equal(tabBar.data.messagesUnread, 1)

  // Return to inbox after reading direct message -> badge reflects 0
  serverInteractionUnread = 0
  serverDirectUnread = 0
  page.onShow()
  await flush()
  await flush()
  assert.equal(page.data.interactionUnreadCount, 0)
  assert.equal(page.data.directUnreadCount, 0)
  assert.equal(tabBar.data.messagesUnread, 0)
})

test('messages: conversations live only in the Messages tab, and home opens the tab it counted', async function (t) {
  const calls = []
  const rt = createMeRuntime({
    stubs: {
      'services/apis/messages.js': {
        getAnnouncementList: () => new Promise(function () {}),
        getInteractionList: (page) => {
          calls.push(page)
          return new Promise(function () {})
        },
        getUnreadCount: () => new Promise(function () {})
      },
      'services/apis/social.js': { getUnread: () => new Promise(function () {}) },
      'services/social-realtime.js': { ensureConnected() {}, on: () => () => {} }
    }
  })
  t.after(rt.restore)
  const page = rt.mountPage('pages/inbox/inbox.js')
  page.refreshI18n()
  assert.deepEqual(
    page.data.inboxTabs.map((tab) => tab.key),
    ['announcement', 'interaction']
  )
  page.onLoad({ tab: 'interaction' })
  await flush()
  assert.equal(page.data.activeTab, 'interaction')
  assert.equal(calls.length, 1)

  // The profile page must not repeat what the tab bar already opens.
  assert.doesNotMatch(read('pages/profile/profile.wxml'), /data-target="messages"/)
})

test('news and newsDetail: latest-request-wins (stale success & failure), error vs empty, and retry banner', async function (t) {
  const newsQueue = []
  const detailQueue = []
  const readReceipts = []

  const rt = createMeRuntime({
    stubs: {
      'services/apis/info.js': {
        getNewsList: (type) => {
          const d = createDeferred()
          newsQueue.push({ type, d })
          return d.promise
        },
        getNewsDetail: () => {
          const d = createDeferred()
          detailQueue.push(d)
          return d.promise
        }
      },
      'services/apis/messages.js': {
        getAnnouncementDetail: () => {
          const d = createDeferred()
          detailQueue.push(d)
          return d.promise
        },
        markAnnouncementRead: (id) => {
          readReceipts.push(id)
          return Promise.reject(new Error('receipt failed'))
        }
      }
    }
  })
  t.after(rt.restore)

  const news = rt.mountPage('pages/news/news.js')
  news.onLoad()
  news.switchTab({ currentTarget: { dataset: { type: 2 } } })
  news.switchTab({ currentTarget: { dataset: { type: 3 } } })
  await flush()

  newsQueue[2].d.resolve({
    success: true,
    data: [{ id: 'n3', title: '通知公告一', publishDate: '2026-12-06' }]
  })
  await flush()
  await flush()

  // Older tab 1 resolves and older tab 2 rejects -> both ignored
  newsQueue[0].d.resolve({ success: true, data: [{ id: 'n1', title: '旧要闻' }] })
  newsQueue[1].d.reject(new Error('stale news error'))
  await flush()
  await flush()
  assert.equal(news.data.newsList[0].id, 'n3')
  assert.equal(news.data.loadFailed, false)

  // Refresh failure keeps loaded news & shows retry banner
  news.onPullDownRefresh()
  await flush()
  newsQueue[3].d.reject(new Error('refresh err'))
  await flush()
  await flush()
  assert.equal(news.data.newsList.length, 1)
  assert.equal(news.data.loadFailed, true)

  // newsDetail: cached item survives failed detail fetch with retry banner; stale response ignored
  rt.storage.newsDetailItem = { id: 'a1', title: '缓存标题', content: '缓存正文' }
  const detail = rt.mountPage('pages/newsDetail/newsDetail.js')
  detail.onLoad({ mode: 'announcement', id: 'a1' })
  await flush()
  detailQueue[0].reject(new Error('detail timeout'))
  await flush()
  await flush()
  assert.equal(detail.data.loadFailed, true)
  assert.equal(detail.data.newsItem.title, '缓存标题')

  detail.retryLoad() // detailQueue[1] (stale)
  detail.retryLoad() // detailQueue[2] (newest)
  await flush()
  detailQueue[2].resolve({
    success: true,
    data: { id: 'a1', title: '最新公告标题', content: '完整正文', publishDate: '2026-12-06' }
  })
  await flush()
  await flush()
  detailQueue[1].reject(new Error('stale detail fail'))
  await flush()
  assert.equal(detail.data.loadFailed, false)
  assert.equal(detail.data.newsItem.title, '最新公告标题')
  // Only the announcement actually shown is marked read, and a failed receipt stays silent.
  assert.deepEqual(readReceipts, ['a1'])
})

test('chat: bootstrap error & retry, latest-request-wins, failed-send retry reuses clientMessageId, and unsent draft survives', async function (t) {
  const meQueue = []
  const sendCalls = []
  const readCalls = []
  let failNextSend = true

  const rt = createMeRuntime({
    stubs: {
      'services/auth.js': { getSessionToken: () => 'tok-1' },
      'services/social-realtime.js': { ensureConnected() {}, on: () => () => {} },
      'services/social-avatar.js': { attachDisplayAvatar: (p) => Promise.resolve(p) },
      'services/social-chat-image.js': {
        syncSession() {},
        attachDisplayPaths: (list) => Promise.resolve(list),
        clearCache() {}
      },
      'services/apis/social.js': {
        getMe: () => {
          const d = createDeferred()
          meQueue.push(d)
          return d.promise
        },
        getConversation: () =>
          Promise.resolve({
            success: true,
            data: {
              id: 'c1',
              canSend: true,
              imageMessagingEnabled: true,
              peer: { id: 'p1', nickname: '陈同学' }
            }
          }),
        getMessages: () =>
          Promise.resolve({
            success: true,
            data: {
              items: [{ id: 'm1', seq: '5', senderId: 'p1', content: '你好', createdAt: '19:40' }],
              hasMore: true,
              nextCursor: '5'
            }
          }),
        markConversationRead: (id, seq) => {
          readCalls.push({ id, seq })
          return Promise.resolve({ success: true })
        },
        sendMessage: (convId, clientMessageId, content) => {
          sendCalls.push({ convId, clientMessageId, content })
          if (failNextSend) {
            failNextSend = false
            return Promise.resolve({ success: false, message: 'send failed' })
          }
          return Promise.resolve({
            success: true,
            data: { id: 'm2', seq: '6', senderId: 'self', clientMessageId, content }
          })
        }
      }
    }
  })
  t.after(rt.restore)

  const chat = rt.mountPage('pages/chat/chat.js')
  chat._pageVisible = true
  chat.onLoad({ id: 'c1', peerId: 'p1' })

  // Bootstrap fails -> error state with retry (not empty chat)
  meQueue[0].reject(new Error('boot fail'))
  await flush()
  await flush()
  assert.equal(chat.data.loadFailed, true)
  assert.equal(chat.data.conversation, null)

  // Latest-request-wins on retryBootstrap: stale failure ignored after newer success
  chat.retryBootstrap() // meQueue[1] (stale)
  chat.retryBootstrap() // meQueue[2] (newest)
  meQueue[2].resolve({ success: true, data: { id: 'self' } })
  await flush()
  await flush()
  await flush()
  meQueue[1].reject(new Error('stale boot fail'))
  await flush()
  assert.equal(chat.data.loadFailed, false)
  assert.equal(chat.data.conversation.id, 'c1')
  assert.deepEqual(readCalls, [{ id: 'c1', seq: '5' }])

  // Failed text send keeps draft & marks message failed; retry reuses exact clientMessageId
  chat.onDraftInput({ detail: { value: '今晚八点楼下见' } })
  chat.send()
  await flush()
  await flush()

  assert.equal(chat.data.draft, '今晚八点楼下见')
  const failedMsg = chat.data.messages.find((m) => m.status === 'failed')
  assert.ok(failedMsg, 'failed message should be shown for retry')

  chat.retryMessage({ currentTarget: { dataset: { clientId: failedMsg.clientMessageId } } })
  await flush()
  await flush()

  assert.equal(sendCalls.length, 2)
  assert.equal(sendCalls[0].clientMessageId, sendCalls[1].clientMessageId)
  assert.equal(chat.data.draft, '')
  const sentMsg = chat.data.messages.find((m) => m.clientMessageId === failedMsg.clientMessageId)
  assert.equal(sentMsg.status, 'sent')
  assert.equal(sentMsg.id, 'm2')

  // loadEarlier failure shows retry banner while keeping loaded messages
  chat.setData({ hasMoreEarlier: true })
  const origGetMessages = require('../services/apis/social.js').getMessages
  require('../services/apis/social.js').getMessages = () =>
    Promise.reject(new Error('earlier fail'))
  chat.loadEarlier()
  await flush()
  await flush()
  assert.equal(chat.data.earlierFailed, true)
  assert.equal(chat.data.earlierError, 'earlier fail')
  assert.ok(chat.data.messages.length >= 2)

  // Retry loadEarlier clears retry banner
  require('../services/apis/social.js').getMessages = () =>
    Promise.resolve({
      success: true,
      data: { items: [{ id: 'm0', seq: '4', senderId: 'p1', content: '更早消息' }], hasMore: false }
    })
  chat.loadEarlier()
  await flush()
  await flush()
  assert.equal(chat.data.earlierFailed, false)
  assert.equal(chat.data.messages[0].id, 'm0')
  require('../services/apis/social.js').getMessages = origGetMessages

  chat.onUnload()
})
