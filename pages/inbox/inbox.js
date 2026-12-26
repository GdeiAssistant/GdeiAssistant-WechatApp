const storageKeys = require('../../constants/storage.js')
const messagesApi = require('../../services/apis/messages.js')
const socialApi = require('../../services/apis/social.js')
const socialRealtime = require('../../services/social-realtime.js')
const socialUtils = require('../../utils/social.js')
const pageUtils = require('../../utils/page.js')
var themeUtil = require('../../utils/theme')
var tabBarUtil = require('../../utils/tab-bar')
const i18n = require('../../utils/i18n.js')
const { normalizeInteractionItem, buildInteractionUrl } = require('./interaction.js')

const PAGE_SIZE = 10

function getInboxTabs() {
  return [
    { key: 'announcement', label: i18n.t('inboxPage.tabAnnouncement') },
    { key: 'interaction', label: i18n.t('inboxPage.tabInteraction') }
  ]
}

function normalizeAnnouncementItem(item) {
  return {
    id: item.id,
    title: item.title || i18n.t('inboxPage.tabAnnouncement'),
    publishDate: item.publishDate || item.publishTime || item.createdAt || '',
    content: item.content || item.message || ''
  }
}

Page({
  data: {
    themeClass: '',
    fontStyle: '',
    t: {},
    inboxTabs: getInboxTabs(),
    activeTab: 'announcement',
    announcementList: [],
    announcementLoading: false,
    announcementFailed: false,
    announcementError: '',
    announcementCurrentPage: 1,
    announcementFinished: false,
    announcementUnreadCount: 0,
    interactionList: [],
    interactionLoading: false,
    interactionFailed: false,
    interactionError: '',
    interactionCurrentPage: 1,
    interactionFinished: false,
    interactionUnreadCount: 0,
    interactionLoaded: false,
    directUnreadCount: 0,
    errorMessage: null
  },

  _announcementSeq: 0,
  _announcementMetaSeq: 0,
  _interactionSeq: 0,
  _interactionMetaSeq: 0,
  _directMetaSeq: 0,

  syncSharedUnreadBadge: function (interactionUnread, directUnread) {
    const total =
      Math.max(0, Number(interactionUnread || 0)) + Math.max(0, Number(directUnread || 0))
    if (typeof tabBarUtil.setMessagesUnread === 'function') {
      tabBarUtil.setMessagesUnread(total, this)
    }
  },

  loadDirectMeta: function () {
    const seq = (this._directMetaSeq || 0) + 1
    this._directMetaSeq = seq
    return socialApi
      .getUnread()
      .then((result) => {
        if (seq !== this._directMetaSeq) {
          return
        }
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }
        const nextDirectUnread = Math.max(0, Number((result.data && result.data.total) || 0))
        this.setData({
          directUnreadCount: nextDirectUnread
        })
        this.syncSharedUnreadBadge(this.data.interactionUnreadCount, nextDirectUnread)
      })
      .catch((error) => {
        if (seq !== this._directMetaSeq) {
          return
        }
        pageUtils.showTopTips(this, error.message)
      })
  },

  loadAnnouncementList: function (pageNumber, reset) {
    if (!reset && this.data.announcementLoading) {
      return Promise.resolve()
    }
    const seq = (this._announcementSeq || 0) + 1
    this._announcementSeq = seq
    this.setData({ announcementLoading: true })

    return pageUtils
      .runWithNavigationLoading(
        this,
        function () {
          return messagesApi.getAnnouncementList((pageNumber - 1) * PAGE_SIZE, PAGE_SIZE)
        },
        {
          loadingKey: ''
        }
      )
      .then((result) => {
        if (seq !== this._announcementSeq) {
          return
        }
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }

        const announcementList = (Array.isArray(result.data) ? result.data : []).map(
          normalizeAnnouncementItem
        )
        this.setData({
          announcementList: reset
            ? announcementList
            : this.data.announcementList.concat(announcementList),
          announcementCurrentPage: pageNumber,
          announcementFinished: announcementList.length < PAGE_SIZE,
          announcementLoading: false,
          announcementFailed: false,
          announcementError: ''
        })
      })
      .catch((error) => {
        if (seq !== this._announcementSeq) {
          return
        }
        const message = (error && error.message) || i18n.t('common.loadFailed')
        this.setData({
          announcementLoading: false,
          announcementFailed: true,
          announcementError: message
        })
        pageUtils.showTopTips(this, message)
      })
  },

  // Only this page shows the count, so a failed request just hides the action.
  loadAnnouncementMeta: function () {
    const seq = (this._announcementMetaSeq || 0) + 1
    this._announcementMetaSeq = seq
    return messagesApi
      .getAnnouncementUnreadCount()
      .then((result) => {
        if (seq === this._announcementMetaSeq && result && result.success) {
          this.setData({ announcementUnreadCount: Math.max(0, Number(result.data || 0)) })
        }
      })
      .catch(function () {})
  },

  markAllAnnouncementsRead: function () {
    this._announcementMetaSeq = (this._announcementMetaSeq || 0) + 1
    this.setData({ announcementUnreadCount: 0 })
    return messagesApi
      .markAllAnnouncementsRead()
      .then((result) => {
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }
        // Queries started while the write was pending may carry the old count.
        this._announcementMetaSeq = (this._announcementMetaSeq || 0) + 1
        this.setData({ announcementUnreadCount: 0 })
      })
      .catch((error) => {
        pageUtils.showTopTips(this, error.message)
        return this.loadAnnouncementMeta()
      })
  },

  retryAnnouncement: function () {
    return this.loadAnnouncementList(1, true)
  },

  loadInteractionMeta: function () {
    const seq = (this._interactionMetaSeq || 0) + 1
    this._interactionMetaSeq = seq
    return messagesApi
      .getUnreadCount()
      .then((result) => {
        if (seq !== this._interactionMetaSeq) {
          return
        }
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }

        const nextInteractionUnread = Math.max(0, Number(result.data || 0))
        this.setData({
          interactionUnreadCount: nextInteractionUnread
        })
        this.syncSharedUnreadBadge(nextInteractionUnread, this.data.directUnreadCount)
      })
      .catch((error) => {
        if (seq !== this._interactionMetaSeq) {
          return
        }
        pageUtils.showTopTips(this, error.message)
      })
  },

  loadInteractionList: function (pageNumber, reset) {
    if (!reset && this.data.interactionLoading) {
      return Promise.resolve()
    }
    const seq = (this._interactionSeq || 0) + 1
    this._interactionSeq = seq
    this.setData({ interactionLoading: true })

    return pageUtils
      .runWithNavigationLoading(
        this,
        function () {
          return messagesApi.getInteractionList((pageNumber - 1) * PAGE_SIZE, PAGE_SIZE)
        },
        {
          loadingKey: ''
        }
      )
      .then((result) => {
        if (seq !== this._interactionSeq) {
          return
        }
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }

        const interactionList = (Array.isArray(result.data) ? result.data : []).map(
          normalizeInteractionItem
        )
        this.setData({
          interactionList: reset
            ? interactionList
            : this.data.interactionList.concat(interactionList),
          interactionCurrentPage: pageNumber,
          interactionFinished: interactionList.length < PAGE_SIZE,
          interactionLoading: false,
          interactionFailed: false,
          interactionError: ''
        })
      })
      .catch((error) => {
        if (seq !== this._interactionSeq) {
          return
        }
        const message = (error && error.message) || i18n.t('common.loadFailed')
        this.setData({
          interactionLoading: false,
          interactionFailed: true,
          interactionError: message
        })
        pageUtils.showTopTips(this, message)
        return Promise.reject(error)
      })
  },

  retryInteraction: function () {
    var self = this
    return this.refreshInteraction()
      .then(function () {
        self.setData({ interactionLoaded: true })
      })
      .catch(function () {})
  },

  switchTab: function (event) {
    const nextTab = event.currentTarget.dataset.key
    if (!nextTab || nextTab === this.data.activeTab) {
      return
    }

    this.setData({
      activeTab: nextTab
    })

    if (nextTab === 'interaction' && !this.data.interactionLoaded) {
      var self = this
      this.loadInteractionList(1, true)
        .then(function () {
          self.setData({ interactionLoaded: true })
        })
        .catch(function () {
          // Keep interactionLoaded false so next tab switch retries
        })
    }
  },

  openAnnouncementDetail: function (event) {
    const index = Number(event.currentTarget.dataset.index)
    const item = this.data.announcementList[index]

    if (!item) {
      return
    }

    wx.setStorageSync(storageKeys.newsDetailItem, {
      id: item.id,
      title: item.title,
      publishDate: item.publishDate || '',
      content: item.content || '',
      navigationTitle: this.data.t.tabAnnouncement
    })
    wx.navigateTo({
      url: `/pages/newsDetail/newsDetail?mode=announcement&id=${encodeURIComponent(item.id)}`
    })
  },

  updateInteractionReadState: function (messageId, nextReadState) {
    let unreadDelta = 0
    const interactionList = (this.data.interactionList || []).map(function (item) {
      if (item.id === messageId) {
        if (!item.isRead && nextReadState) {
          unreadDelta = 1
        }
        return Object.assign({}, item, {
          isRead: nextReadState,
          readLabel: nextReadState ? i18n.t('inboxPage.read') : i18n.t('inboxPage.unread')
        })
      }
      return item
    })

    const nextUnread = Math.max(0, Number(this.data.interactionUnreadCount || 0) - unreadDelta)
    this.setData({
      interactionList: interactionList,
      interactionUnreadCount: nextUnread
    })
    this.syncSharedUnreadBadge(nextUnread, this.data.directUnreadCount)
  },

  openInteractionItem: function (event) {
    const index = Number(event.currentTarget.dataset.index)
    const item = this.data.interactionList[index]

    if (!item) {
      return
    }

    const targetUrl = buildInteractionUrl(item)
    if (!targetUrl) {
      pageUtils.showTopTips(this, this.data.t.navigationUnsupported)
      return
    }

    if (!item.isRead) {
      this.updateInteractionReadState(item.id, true)
      messagesApi.markMessageRead(item.id).catch(() => {
        this.refreshInteraction().catch(function () {})
      })
    }

    wx.navigateTo({
      url: targetUrl
    })
  },

  markAllInteractionRead: function () {
    if (Number(this.data.interactionUnreadCount || 0) <= 0) {
      return
    }

    this._interactionMetaSeq = (this._interactionMetaSeq || 0) + 1
    // Drop in-flight list responses: they may still carry unread items.
    this._interactionSeq = (this._interactionSeq || 0) + 1
    this.setData({
      interactionLoading: false,
      interactionUnreadCount: 0,
      interactionList: (this.data.interactionList || []).map(function (item) {
        return Object.assign({}, item, {
          isRead: true,
          readLabel: i18n.t('inboxPage.read')
        })
      })
    })
    this.syncSharedUnreadBadge(0, this.data.directUnreadCount)

    messagesApi
      .markAllMessagesRead()
      .then((result) => {
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }
        // Queries started while the write was pending may carry the old count.
        this._interactionMetaSeq = (this._interactionMetaSeq || 0) + 1
        this._interactionSeq = (this._interactionSeq || 0) + 1
        this.setData({ interactionLoading: false, interactionUnreadCount: 0 })
        this.syncSharedUnreadBadge(0, this.data.directUnreadCount)
      })
      .catch(() => {
        this.refreshInteraction().catch(function () {})
      })
  },

  refreshInteraction: function () {
    return Promise.all([this.loadInteractionMeta(), this.loadInteractionList(1, true)])
  },

  onLoad: function (options) {
    // Home opens the tab that its count belongs to.
    if (options && options.tab === 'interaction') {
      this.switchTab({ currentTarget: { dataset: { key: 'interaction' } } })
    }
    this.loadAnnouncementList(1, true)
    this.loadInteractionMeta()
    this.loadDirectMeta()
  },

  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
    socialRealtime.ensureConnected()
    this.loadDirectMeta()
    this.loadInteractionMeta()
    this.loadAnnouncementMeta()
  },

  onPullDownRefresh: function () {
    var self = this
    var refreshTask
    if (this.data.activeTab === 'announcement') {
      refreshTask = Promise.all([this.loadAnnouncementMeta(), this.loadAnnouncementList(1, true)])
    } else {
      refreshTask = this.refreshInteraction()
        .then(function () {
          self.setData({ interactionLoaded: true })
        })
        .catch(function () {
          // Keep interactionLoaded unchanged on refresh failure
        })
    }

    refreshTask.finally(function () {
      wx.stopPullDownRefresh()
    })
  },

  onReachBottom: function () {
    if (this.data.activeTab === 'announcement') {
      if (!this.data.announcementFinished && !this.data.announcementLoading) {
        this.loadAnnouncementList(this.data.announcementCurrentPage + 1, false)
      }
      return
    }

    if (
      this.data.interactionLoaded &&
      !this.data.interactionFinished &&
      !this.data.interactionLoading
    ) {
      this.loadInteractionList(this.data.interactionCurrentPage + 1, false)
    }
  },

  onShareAppMessage: function () {
    return {
      title: this.data.t.shareTitle,
      path: '/pages/inbox/inbox'
    }
  },

  refreshI18n: function () {
    this.setData({
      t: {
        navTitle: i18n.t('inboxPage.navTitle'),
        tabAnnouncement: i18n.t('inboxPage.tabAnnouncement'),
        loadingAnnouncement: i18n.t('inboxPage.loadingAnnouncement'),
        noMoreAnnouncement: i18n.t('inboxPage.noMoreAnnouncement'),
        noAnnouncement: i18n.t('inboxPage.noAnnouncement'),
        unreadCount: i18n.t('inboxPage.unreadCount'),
        markAllRead: i18n.t('inboxPage.markAllRead'),
        loadingInteraction: i18n.t('inboxPage.loadingInteraction'),
        noMoreInteraction: i18n.t('inboxPage.noMoreInteraction'),
        noInteraction: i18n.t('inboxPage.noInteraction'),
        navigationUnsupported: i18n.t('inboxPage.navigationUnsupported'),
        shareTitle: i18n.t('inboxPage.shareTitle'),
        retry: i18n.t('common.retry'),
        loadFailed: i18n.t('common.loadFailed')
      },
      inboxTabs: getInboxTabs()
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  }
})
