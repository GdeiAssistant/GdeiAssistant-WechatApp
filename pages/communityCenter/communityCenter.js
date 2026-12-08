const { normalizeCommunityModuleId, getCommunityModule, getCommunityPageTitle } = require('../../constants/community.js')
const communityApi = require('../../services/apis/community.js')
const { getModuleHandler } = require('../../services/community/registry.js')
const userApi = require('../../services/apis/user.js')
const pageUtils = require('../../utils/page.js')
const { maskAccount } = require('../../utils/mask.js')
const i18n = require('../../utils/i18n.js')
var themeUtil = require('../../utils/theme')

function buildTabs(moduleId) {
  var handler = getModuleHandler(moduleId)
  if (handler && handler.buildCenterTabs) {
    return handler.buildCenterTabs()
  }

  return []
}

function normalizeStandardItem(item, options) {
  const config = options || {}
  return {
    id: config.id,
    title: config.title || i18n.t('community.list.unnamedContent'),
    subtitle: config.subtitle || '',
    summary: config.summary || '',
    cover: config.cover || '',
    priceText: config.priceText || '',
    badgeText: config.badgeText || '',
    statusTone: config.statusTone || '',
    actions: config.actions || [],
    canOpenDetail: config.canOpenDetail !== false
  }
}

function formatSecretPublishText(publishTime, timer) {
  const baseText = String(publishTime || '').trim()
  if (Number(timer) === 1) {
    var autoDeleteText = i18n.t('community.list.autoDelete24h')
    return baseText ? baseText + ' \u00b7 ' + autoDeleteText : autoDeleteText
  }
  return baseText
}

function mergeTabItems(currentItems, normalized) {
  var merged = {}
  Object.keys(normalized).forEach(function(tabKey) {
    var existing = currentItems[tabKey] || []
    var knownIds = {}
    existing.forEach(function(item) {
      if (item.id !== undefined && item.id !== null) {
        knownIds[String(item.id)] = true
      }
    })
    merged[tabKey] = existing.concat((normalized[tabKey] || []).filter(function(item) {
      return item.id === undefined || item.id === null || !knownIds[String(item.id)]
    }))
  })
  Object.keys(currentItems).forEach(function(tabKey) {
    if (!merged[tabKey]) {
      merged[tabKey] = currentItems[tabKey]
    }
  })
  return merged
}

Page({
  data: {
    themeClass: '',
    moduleId: '',
    moduleConfig: null,
    tabs: [],
    activeTabKey: '',
    itemsByTab: {},
    activeItems: [],
    summaryProfile: null,
    hasShownOnce: false,
    loading: true,
    loadFailed: false,
    loadErrorText: '',
    loadingMore: false,
    loadMoreFailed: false,
    loadMoreErrorText: '',
    hasMore: true,
    pageStart: 0,
    pageSize: 20,
    errorMessage: null,
    t: {}
  },

  setActiveTab: function(tabKey) {
    const itemsByTab = this.data.itemsByTab || {}
    this.setData({
      activeTabKey: tabKey,
      activeItems: itemsByTab[tabKey] || []
    })
  },

  normalizeCenterData: function(moduleId, payload) {
    var handler = getModuleHandler(moduleId)
    if (handler && handler.normalizeCenterData) {
      return handler.normalizeCenterData(payload, normalizeStandardItem)
    }

    return {
      default: []
    }
  },

  loadSummaryProfile: function(requestId) {
    var handler = getModuleHandler(this.data.moduleId)
    var shouldShowProfile = handler ? !!handler.showSummaryProfile : (['marketplace', 'lostandfound'].indexOf(this.data.moduleId) !== -1)
    var expectedSeq = requestId !== undefined ? requestId : (this._centerRequestSeq || 0)

    if (!shouldShowProfile) {
      if (expectedSeq === (this._centerRequestSeq || 0)) {
        this.setData({
          summaryProfile: null
        })
      }
      return Promise.resolve()
    }

    return userApi.getProfile().then((result) => {
      if (expectedSeq !== (this._centerRequestSeq || 0)) {
        return
      }
      if (!result || !result.success) {
        return
      }

      const profile = result.data || {}
      this.setData({
        summaryProfile: {
          avatar: profile.avatar || '/image/default.png',
          nickname: profile.nickname || maskAccount(profile.username) || i18n.t('community.center.me'),
          introduction: profile.introduction || ''
        }
      })
    }).catch(() => {})
  },

  loadCenter: function() {
    var self = this
    const requestId = (self._centerRequestSeq || 0) + 1
    self._centerRequestSeq = requestId
    self._loadMoreRequestSeq = (self._loadMoreRequestSeq || 0) + 1
    self._activeLoadMoreSeq = 0
    const previousPaging = {
      pageStart: self.data.pageStart,
      hasMore: self.data.hasMore
    }

    self.setData({
      loading: true,
      loadingMore: false,
      loadMoreFailed: false,
      loadMoreErrorText: '',
      loadFailed: false,
      loadErrorText: '',
      errorMessage: null
    })
    if (typeof wx.showNavigationBarLoading === 'function') {
      wx.showNavigationBarLoading()
    }

    return Promise.all([
      communityApi.getCenter(this.data.moduleId, { start: 0, size: this.data.pageSize }),
      this.loadSummaryProfile(requestId)
    ]).then((resultList) => {
      if (requestId !== self._centerRequestSeq) {
        return
      }
      if (typeof wx.stopPullDownRefresh === 'function') {
        wx.stopPullDownRefresh()
      }
      if (typeof wx.hideNavigationBarLoading === 'function') {
        wx.hideNavigationBarLoading()
      }
      const result = resultList[0]
      if (!result || !result.success) {
        const message = (result && result.message) || i18n.t('common.loadFailed')
        self.setData({
          loading: false,
          loadFailed: true,
          loadErrorText: message,
          pageStart: previousPaging.pageStart,
          hasMore: previousPaging.hasMore
        })
        pageUtils.showTopTips(self, message)
        return
      }

      var items = result.data || []
      var isPagedArray = Array.isArray(items)
      self._centerPages = [items]
      const itemsByTab = self.normalizeCenterData(self.data.moduleId, items)
      const defaultTab = self.data.tabs.length ? self.data.tabs[0].key : 'default'
      self.setData({
        itemsByTab: itemsByTab,
        loading: false,
        loadFailed: false,
        loadErrorText: '',
        loadMoreFailed: false,
        loadMoreErrorText: '',
        errorMessage: null,
        pageStart: isPagedArray ? items.length : 0,
        hasMore: isPagedArray ? items.length >= self.data.pageSize : false
      })
      self.setActiveTab(self.data.activeTabKey || defaultTab)
    }).catch((error) => {
      if (requestId !== self._centerRequestSeq) {
        return
      }
      if (typeof wx.stopPullDownRefresh === 'function') {
        wx.stopPullDownRefresh()
      }
      if (typeof wx.hideNavigationBarLoading === 'function') {
        wx.hideNavigationBarLoading()
      }
      const message = (error && error.message) || i18n.t('common.loadFailed')
      self.setData({
        loading: false,
        loadFailed: true,
        loadErrorText: message,
        pageStart: previousPaging.pageStart,
        hasMore: previousPaging.hasMore
      })
      pageUtils.showTopTips(self, message)
    })
  },

  retryLoad: function() {
    return this.loadCenter()
  },

  loadMoreCenter: function() {
    var self = this
    if (self.data.loading || self.data.loadingMore || !self.data.hasMore) return Promise.resolve()

    const requestId = self._centerRequestSeq || 0
    const loadMoreSeq = (self._loadMoreRequestSeq || 0) + 1
    self._loadMoreRequestSeq = loadMoreSeq
    self._activeLoadMoreSeq = loadMoreSeq
    self.setData({ loadingMore: true, loadMoreFailed: false, loadMoreErrorText: '' })

    return communityApi.getCenter(self.data.moduleId, { start: self.data.pageStart, size: self.data.pageSize })
      .then(function(result) {
        if (
          requestId !== (self._centerRequestSeq || 0) ||
          loadMoreSeq !== (self._loadMoreRequestSeq || 0)
        ) {
          if (!self._unloaded && (!self._activeLoadMoreSeq || self._activeLoadMoreSeq === loadMoreSeq)) {
            if (self._activeLoadMoreSeq === loadMoreSeq) {
              self._activeLoadMoreSeq = 0
            }
            self.setData({ loadingMore: false })
          }
          return
        }
        self._activeLoadMoreSeq = 0
        if (!result || !result.success) {
          const message = (result && result.message) || i18n.t('common.loadFailed')
          pageUtils.showTopTips(self, message)
          self.setData({ loadingMore: false, loadMoreFailed: true, loadMoreErrorText: message })
          return
        }

        var newItems = result.data || []
        var normalized = self.normalizeCenterData(self.data.moduleId, newItems)
        var mergedItems = mergeTabItems(self.data.itemsByTab || {}, normalized)
        self._centerPages = (self._centerPages || []).concat([newItems])

        self.setData({
          itemsByTab: mergedItems,
          loadingMore: false,
          loadMoreFailed: false,
          loadMoreErrorText: '',
          pageStart: self.data.pageStart + (Array.isArray(newItems) ? newItems.length : 0),
          hasMore: Array.isArray(newItems) ? newItems.length >= self.data.pageSize : false
        })
        self.setActiveTab(self.data.activeTabKey)
      })
      .catch(function(error) {
        if (
          requestId !== (self._centerRequestSeq || 0) ||
          loadMoreSeq !== (self._loadMoreRequestSeq || 0)
        ) {
          if (!self._unloaded && (!self._activeLoadMoreSeq || self._activeLoadMoreSeq === loadMoreSeq)) {
            if (self._activeLoadMoreSeq === loadMoreSeq) {
              self._activeLoadMoreSeq = 0
            }
            self.setData({ loadingMore: false })
          }
          return
        }
        self._activeLoadMoreSeq = 0
        const message = (error && error.message) || i18n.t('common.loadFailed')
        self.setData({ loadingMore: false, loadMoreFailed: true, loadMoreErrorText: message })
        pageUtils.showTopTips(self, message)
      })
  },

  switchTab: function(event) {
    const nextTabKey = event.currentTarget.dataset.key
    this.setActiveTab(nextTabKey)
  },

  openDetail: function(event) {
    const itemId = event.currentTarget.dataset.id
    const itemIndex = Number(event.currentTarget.dataset.index)
    const item = this.data.activeItems[itemIndex]
    if (!itemId) {
      return
    }

    if (item && item.canOpenDetail === false) {
      return
    }

    wx.navigateTo({
      url: '/pages/communityDetail/communityDetail?module=' + this.data.moduleId + '&id=' + itemId
    })
  },

  handleAction: function(event) {
    const action = event.currentTarget.dataset.action
    const itemId = event.currentTarget.dataset.id

    if (!action || !itemId) {
      return
    }

    if (action === 'edit') {
      wx.navigateTo({
        url: '/pages/communityPublish/communityPublish?module=' + this.data.moduleId + '&mode=edit&id=' + itemId
      })
      return
    }

    if (action.indexOf('state:') === 0) {
      const state = Number(action.split(':')[1])
      communityApi.updateSecondhandState(itemId, state).then((result) => {
        if (!result.success) {
          pageUtils.showTopTips(this, result.message || i18n.t('community.common.operationFailed'))
          return
        }
        this.loadCenter()
      }).catch((error) => {
        pageUtils.showTopTips(this, error.message)
      })
      return
    }

    if (action === 'didfound') {
      communityApi.markLostAndFoundDone(itemId).then((result) => {
        if (!result.success) {
          pageUtils.showTopTips(this, result.message || i18n.t('community.common.operationFailed'))
          return
        }
        this.loadCenter()
      }).catch((error) => {
        pageUtils.showTopTips(this, error.message)
      })
      return
    }

    if (action === 'acceptPick' || action === 'rejectPick') {
      communityApi.updateDatingPickState(itemId, action === 'acceptPick' ? 1 : -1).then((result) => {
        if (!result.success) {
          pageUtils.showTopTips(this, result.message || i18n.t('community.common.operationFailed'))
          return
        }
        this.loadCenter()
      }).catch((error) => {
        pageUtils.showTopTips(this, error.message)
      })
      return
    }

    if (action === 'hideProfile') {
      communityApi.updateDatingProfileState(itemId, 0).then((result) => {
        if (!result.success) {
          pageUtils.showTopTips(this, result.message || i18n.t('community.common.operationFailed'))
          return
        }
        this.loadCenter()
      }).catch((error) => {
        pageUtils.showTopTips(this, error.message)
      })
    }
  },

  copyValue: function(event) {
    const value = String(event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset.value || ''
      : '').trim()
    if (!value) {
      return
    }
    const toastTitle =
      (this.data.t && this.data.t.copiedToast) || i18n.t('community.detail.copiedToast')
    wx.setClipboardData({
      data: value,
      success: function() {
        if (typeof wx.showToast === 'function') {
          wx.showToast({
            title: toastTitle,
            icon: 'success'
          })
        }
      }
    })
  },

  openPublish: function() {
    if (!this.data.moduleConfig || this.data.moduleConfig.publishEnabled === false) {
      pageUtils.showTopTips(this, i18n.t('community.publish.v.moduleNotSupported'))
      return
    }
    wx.navigateTo({
      url: '/pages/communityPublish/communityPublish?module=' + this.data.moduleId
    })
  },

  refreshI18n: function() {
    var moduleConfig = this.data.moduleId ? getCommunityModule(this.data.moduleId) : this.data.moduleConfig
    var tabs = this.data.moduleId ? buildTabs(this.data.moduleId) : this.data.tabs

    var tData = {
      loading: i18n.t('community.list.loading'),
      loadMore: i18n.t('community.list.loadMore'),
      loadingMore: i18n.t('community.list.loading'),
      noMore: i18n.t('community.list.noMore'),
      emptyTitle: i18n.t('community.list.emptyTitle'),
      emptySummaryCenter: i18n.t('community.center.emptySummary'),
      continuePublish: i18n.t('community.center.continuePublish'),
      contactQQ: i18n.t('community.center.contactQQ'),
      contactWechat: i18n.t('community.center.contactWechat'),
      contactPending: i18n.t('community.center.contactPending'),
      loadFailedTitle: i18n.t('community.list.loadFailedTitle'),
      loadFailedHint: i18n.t('community.list.loadFailedHint'),
      loadMoreFailed: i18n.t('community.list.loadMoreFailed'),
      copy: i18n.t('community.detail.copy'),
      copiedToast: i18n.t('community.detail.copiedToast'),
      retry: i18n.t('community.list.retry')
    }

    const patch = {
      moduleConfig: moduleConfig,
      tabs: tabs,
      t: tData
    }
    if (this.data.moduleId && this._centerPages) {
      const moduleId = this.data.moduleId
      const itemsByTab = this._centerPages.reduce((merged, pagePayload) => {
        return mergeTabItems(merged, this.normalizeCenterData(moduleId, pagePayload))
      }, {})
      const activeKey = this.data.activeTabKey || (tabs.length ? tabs[0].key : 'default')
      patch.itemsByTab = itemsByTab
      patch.activeItems = itemsByTab[activeKey] || []
    }
    this.setData(patch)

    if (moduleConfig) {
      wx.setNavigationBarTitle({
        title: getCommunityPageTitle(this.data.moduleId, 'center', moduleConfig.title)
      })
    }
  },

  onLoad: function(options) {
    this._unloaded = false
    const moduleId = normalizeCommunityModuleId(options && options.module ? options.module : '')
    const moduleConfig = getCommunityModule(moduleId)
    if (!moduleConfig) {
      wx.showModal({
        title: i18n.t('community.common.notice'),
        content: i18n.t('community.common.unknownModule'),
        showCancel: false
      })
      return
    }

    const tabs = buildTabs(moduleId)
    const requestedTabKey = options && options.tab ? String(options.tab) : ''
    const initialTabKey = tabs.filter(function(tab) {
      return tab.key === requestedTabKey
    })[0] ? requestedTabKey : (tabs.length ? tabs[0].key : 'default')

    wx.setNavigationBarTitle({
      title: getCommunityPageTitle(moduleId, 'center', moduleConfig.title)
    })

    this.setData({
      moduleId: moduleId,
      moduleConfig: moduleConfig,
      tabs: tabs,
      activeTabKey: initialTabKey
    })
    this.refreshI18n()
    this.loadCenter()
  },

  onShow: function() {
    themeUtil.applyTheme(this)
    this.refreshI18n()
    if (!this.data.hasShownOnce) {
      this.setData({
        hasShownOnce: true
      })
      return
    }

    if (this.data.moduleId) {
      this.loadCenter()
    }
  },

  onUnload: function() {
    this._unloaded = true
    this._centerRequestSeq = (this._centerRequestSeq || 0) + 1
    this._loadMoreRequestSeq = (this._loadMoreRequestSeq || 0) + 1
    this._activeLoadMoreSeq = 0
    this._centerPages = null
  },

  onPullDownRefresh: function() {
    if (this.data.moduleId === 'marketplace' || this.data.moduleId === 'lostandfound') {
      return this.loadCenter()
    } else if (typeof wx.stopPullDownRefresh === 'function') {
      wx.stopPullDownRefresh()
    }
    return Promise.resolve()
  },

  onShareAppMessage: function() {
    return {
      title: this.data.moduleConfig ? this.data.moduleConfig.title : i18n.t('community.common.campusCommunity'),
      path: '/pages/communityCenter/communityCenter?module=' + this.data.moduleId
    }
  }
})
