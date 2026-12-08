const messagesApi = require('../../services/apis/messages.js')
const socialApi = require('../../services/apis/social.js')
const socialRealtime = require('../../services/social-realtime.js')
const socialAvatar = require('../../services/social-avatar.js')
const pageUtils = require('../../utils/page.js')
const socialUtils = require('../../utils/social.js')
const themeUtil = require('../../utils/theme')
const tabBarUtil = require('../../utils/tab-bar')
const i18n = require('../../utils/i18n.js')

const POLL_MS = 30000

Page({
  data: {
    themeClass: '',
    fontStyle: '',
    t: {},
    conversations: [],
    nextCursor: null,
    hasMore: false,
    loading: false,
    loadFailed: false,
    loadError: '',
    inboxUnreadCount: 0,
    directUnreadCount: 0,
    errorMessage: null
  },

  _pageVisible: false,
  _listSeq: 0,
  _unreadSeq: 0,

  refreshI18n: function () {
    this.setData({
      t: {
        navTitle: i18n.t('social.conversations.navTitle'),
        eyebrow: i18n.t('social.conversations.eyebrow'),
        openInbox: i18n.t('social.conversations.openInbox'),
        inboxDesc: i18n.t('social.conversations.inboxDesc'),
        empty: i18n.t('social.conversations.empty'),
        loading: i18n.t('common.loading'),
        retry: i18n.t('common.retry'),
        loadFailed: i18n.t('common.loadFailed'),
        noMessage: i18n.t('social.conversations.noMessage'),
        searchUsers: i18n.t('social.conversations.searchUsers')
      }
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  },

  openUserSearch: function () {
    wx.navigateTo({ url: '/subpackages/social/userSearch/userSearch' })
  },

  openInbox: function () {
    wx.navigateTo({ url: '/pages/inbox/inbox' })
  },

  syncUnreadBadge: function (inboxUnread, directUnread) {
    const total = Math.max(0, Number(inboxUnread || 0)) + Math.max(0, Number(directUnread || 0))
    if (typeof tabBarUtil.setMessagesUnread === 'function') {
      tabBarUtil.setMessagesUnread(total, this)
    }
  },

  loadUnreadSummary: function () {
    const seq = (this._unreadSeq || 0) + 1
    this._unreadSeq = seq
    const interactionTask =
      messagesApi && typeof messagesApi.getUnreadCount === 'function'
        ? messagesApi.getUnreadCount().catch(function () {
            return null
          })
        : Promise.resolve(null)
    const directTask =
      socialApi && typeof socialApi.getUnread === 'function'
        ? socialApi.getUnread().catch(function () {
            return null
          })
        : Promise.resolve(null)

    return Promise.all([interactionTask, directTask]).then((results) => {
      if (seq !== this._unreadSeq) {
        return
      }
      const nextInbox =
        results[0] && results[0].success
          ? Math.max(0, Number(results[0].data || 0))
          : this.data.inboxUnreadCount
      const nextDirect =
        results[1] && results[1].success
          ? Math.max(0, Number((results[1].data && results[1].data.total) || 0))
          : this.data.directUnreadCount
      this.setData({
        inboxUnreadCount: nextInbox,
        directUnreadCount: nextDirect
      })
      this.syncUnreadBadge(nextInbox, nextDirect)
    })
  },

  normalizeConversation: function (item) {
    return Object.assign({}, item, {
      previewText: socialUtils.messagePreviewText(item.lastMessage),
      updatedAtText: item.updatedAt || '',
      peer: Object.assign({}, item.peer || {}, {
        displayAvatar: (item.peer && item.peer.displayAvatar) || socialUtils.PLACEHOLDER_AVATAR
      })
    })
  },

  loadList: function (reset) {
    if (!reset && this.data.loading) {
      return Promise.resolve()
    }
    const seq = (this._listSeq || 0) + 1
    this._listSeq = seq
    this.setData({ loading: true })
    return socialApi
      .getConversations({
        cursor: reset ? null : this.data.nextCursor,
        limit: 20
      })
      .then((result) => {
        if (seq !== this._listSeq) {
          return
        }
        if (!result || !result.success) {
          throw new Error(
            (result && result.message) || this.data.t.loadFailed || i18n.t('common.loadFailed')
          )
        }
        const page = socialUtils.normalizePage(result.data)
        return socialAvatar
          .attachDisplayAvatars(
            page.items.map(function (item) {
              return item.peer
            })
          )
          .then((peers) => {
            if (seq !== this._listSeq) {
              return
            }
            const conversations = page.items.map((item, index) => {
              return this.normalizeConversation(
                Object.assign({}, item, {
                  peer: peers[index] || item.peer
                })
              )
            })
            if (!this._pageVisible && !reset) {
              this.setData({ loading: false })
              return
            }
            const nextConversations = reset
              ? conversations
              : this.data.conversations.concat(conversations)
            const patch = {
              conversations: nextConversations,
              nextCursor: page.nextCursor,
              hasMore: page.hasMore,
              loading: false,
              loadFailed: false,
              loadError: '',
              errorMessage: null
            }
            if (reset && !page.hasMore) {
              const summedDirect = nextConversations.reduce(function (sum, item) {
                return sum + Math.max(0, Number(item.unreadCount || 0))
              }, 0)
              patch.directUnreadCount = summedDirect
            }
            this.setData(patch)
            if (reset && !page.hasMore) {
              this.syncUnreadBadge(this.data.inboxUnreadCount, patch.directUnreadCount)
            }
          })
      })
      .catch((error) => {
        if (seq !== this._listSeq) {
          return
        }
        const message =
          (error && error.message) || this.data.t.loadFailed || i18n.t('common.loadFailed')
        this.setData({
          loading: false,
          loadFailed: true,
          loadError: message
        })
        pageUtils.showTopTips(this, message)
      })
  },

  retryLoad: function () {
    return this.loadList(true)
  },

  openChat: function (event) {
    socialUtils.openChat(event.currentTarget.dataset.id, event.currentTarget.dataset.peer)
  },

  startPolling: function () {
    this.stopPolling()
    if (!this._pageVisible) {
      return
    }
    const self = this
    const tick = function () {
      self._pollTimer = setTimeout(function () {
        if (!self._pageVisible) {
          return
        }
        self.loadList(true)
        self.loadUnreadSummary()
        tick()
      }, POLL_MS)
    }
    tick()
  },

  stopPolling: function () {
    if (this._pollTimer) {
      clearTimeout(this._pollTimer)
      this._pollTimer = null
    }
  },

  onRealtimeEvent: function () {
    if (!this._pageVisible) {
      return
    }
    this.loadList(true)
    this.loadUnreadSummary()
  },

  onShow: function () {
    this._pageVisible = true
    themeUtil.applyTheme(this)
    tabBarUtil.syncTabBar(this, 1)
    this.refreshI18n()
    socialRealtime.ensureConnected()
    this.loadList(true)
    this.loadUnreadSummary()
    this.startPolling()
    this._offMessage = socialRealtime.on('message.created', this.onRealtimeEvent.bind(this))
    this._offRead = socialRealtime.on('conversation.read', this.onRealtimeEvent.bind(this))
    this._offSocial = socialRealtime.on('social.changed', this.onRealtimeEvent.bind(this))
  },

  onHide: function () {
    this._pageVisible = false
    this.stopPolling()
    if (this._offMessage) this._offMessage()
    if (this._offRead) this._offRead()
    if (this._offSocial) this._offSocial()
    this._offMessage = null
    this._offRead = null
    this._offSocial = null
  },

  onUnload: function () {
    this.onHide()
  },

  onPullDownRefresh: function () {
    Promise.all([this.loadList(true), this.loadUnreadSummary()]).finally(function () {
      wx.stopPullDownRefresh()
    })
  },

  onReachBottom: function () {
    if (this.data.hasMore && !this.data.loading) {
      this.loadList(false)
    }
  }
})
