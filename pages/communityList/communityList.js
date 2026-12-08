const {
  normalizeCommunityModuleId,
  getCommunityModule
} = require('../../constants/community.js')
const { fetchProfileOptions } = require('../../constants/profile.js')
const communityApi = require('../../services/apis/community.js')
const { getModuleHandler } = require('../../services/community/registry.js')
const pageUtils = require('../../utils/page.js')
const i18n = require('../../utils/i18n.js')
var themeUtil = require('../../utils/theme')

var MAX_AUTO_FILTER_PAGES = 5

function normalizeItem(moduleId, item) {
  var handler = getModuleHandler(moduleId)
  if (handler && handler.normalizeItem) {
    return handler.normalizeItem(item)
  }

  const rawItem = item || {}

  return {
    id: rawItem.id,
    title: rawItem.title || i18n.t('community.list.unnamedContent'),
    summary: rawItem.content || '',
    raw: rawItem
  }
}

function buildItemTypeOptions(moduleId) {
  var handler = getModuleHandler(moduleId)
  if (handler && handler.buildItemTypeOptions) {
    return handler.buildItemTypeOptions()
  }

  return []
}

function filterFeedList(moduleId, rawList, activeTab, activeItemType) {
  var list = Array.isArray(rawList) ? rawList : []
  var feedHandler = getModuleHandler(moduleId)
  if (feedHandler && feedHandler.filterFeedResults) {
    return feedHandler.filterFeedResults(list, activeTab, { itemType: activeItemType })
  }
  return list
}

function hasFilterActive(moduleId, searchKeyword, activeTabIndex, activeItemType) {
  if (String(searchKeyword || '').trim()) {
    return true
  }
  if (moduleId === 'marketplace' && Number(activeTabIndex || 0) > 0) {
    return true
  }
  if (moduleId === 'lostandfound' && Number(activeItemType) >= 0) {
    return true
  }
  return false
}

function getRawItemId(item) {
  if (!item || typeof item !== 'object') {
    return null
  }
  if (item.id !== undefined && item.id !== null) {
    return String(item.id)
  }
  if (item.profileId !== undefined && item.profileId !== null) {
    return String(item.profileId)
  }
  if (item.orderId !== undefined && item.orderId !== null) {
    return String(item.orderId)
  }
  return null
}

var SOCIAL_MODULES = ['topic', 'express', 'secret', 'dating', 'photograph']

function appendUniqueRawItems(baseList, pageList) {
  var existing = Array.isArray(baseList) ? baseList : []
  var incoming = Array.isArray(pageList) ? pageList : []
  var seen = {}
  existing.forEach(function (item) {
    var itemId = getRawItemId(item)
    if (itemId !== null) {
      seen[itemId] = true
    }
  })
  return existing.concat(
    incoming.filter(function (item) {
      var itemId = getRawItemId(item)
      if (itemId === null) {
        return true
      }
      if (seen[itemId]) {
        return false
      }
      seen[itemId] = true
      return true
    })
  )
}

function buildNoResultsText(searchKeyword) {
  var trimmed = String(searchKeyword || '').trim()
  if (!trimmed) {
    return ''
  }
  return i18n.tReplace('community.list.noResultsWithKeyword', { keyword: trimmed })
}

Page({
  data: {
    themeClass: '',
    moduleId: '',
    moduleConfig: null,
    searchKeyword: '',
    inputKeyword: '',
    tabs: [],
    activeTabIndex: 0,
    itemTypeOptions: [],
    activeItemType: -1,
    rawItems: [],
    items: [],
    currentPage: 1,
    pageSize: 10,
    finished: false,
    loading: false,
    loaded: false,
    loadFailed: false,
    loadMoreFailed: false,
    loadErrorText: '',
    hasActiveFilter: false,
    noResultsText: '',
    errorMessage: null,
    stats: null,
    t: {}
  },

  buildTabs: function(moduleId) {
    var handler = getModuleHandler(moduleId)
    if (handler && handler.buildListTabs) {
      return handler.buildListTabs()
    }

    return []
  },

  getActiveTab: function() {
    return (this.data.tabs || [])[this.data.activeTabIndex] || null
  },

  buildFeedOptions: function(pageNumber) {
    const moduleId = this.data.moduleId
    const activeTab = this.getActiveTab()
    const options = {
      start: (pageNumber - 1) * this.data.pageSize,
      size: this.data.pageSize,
      keyword: this.data.searchKeyword
    }

    var handler = getModuleHandler(moduleId)
    if (handler && handler.buildFeedOptions) {
      return handler.buildFeedOptions(options, activeTab)
    }

    return options
  },

  loadStatsIfNeeded: function() {
    if (this.data.moduleId !== 'photograph') {
      return
    }

    const requestId = (this._statsRequestSeq || 0) + 1
    this._statsRequestSeq = requestId

    communityApi.getPhotographStats().then((result) => {
      if (requestId !== this._statsRequestSeq) {
        return
      }
      if (result && result.success) {
        const patch = { stats: result.data || null }
        if (this._statsError && this.data.errorMessage === this._statsError) {
          patch.errorMessage = null
        }
        this._statsError = null
        this.setData(patch)
        return
      }
      this.showStatsError((result && result.message) || i18n.t('common.loadFailed'))
    }).catch((error) => {
      if (requestId !== this._statsRequestSeq) {
        return
      }
      this.showStatsError((error && error.message) || i18n.t('common.loadFailed'))
    })
  },

  showStatsError: function(message) {
    this._statsError = message
    pageUtils.showTopTips(this, message)
  },

  // A feed response must not clear a stats failure tip it did not cause.
  keptStatsError: function() {
    return this._statsError && this.data.errorMessage === this._statsError ? this._statsError : null
  },

  loadFeed: function(pageNumber, reset, autoPageCount, carriedRawItems) {
    const autoDepth = Number(autoPageCount || 0)
    if (!reset && autoDepth === 0 && (this.data.loading || this.data.finished)) {
      return Promise.resolve()
    }

    const moduleId = this.data.moduleId
    const options = this.buildFeedOptions(pageNumber)
    const requestId = autoDepth > 0 ? this._feedRequestSeq : (this._feedRequestSeq || 0) + 1
    this._feedRequestSeq = requestId

    const startPatch = {
      loading: true,
      loadMoreFailed: false
    }
    if (reset) {
      startPatch.loadFailed = false
      startPatch.loadErrorText = ''
      startPatch.errorMessage = this.keptStatsError()
    }
    this.setData(startPatch)

    if (autoDepth === 0 && typeof wx.showNavigationBarLoading === 'function') {
      wx.showNavigationBarLoading()
    }

    let feedPromise
    try {
      feedPromise = Promise.resolve(communityApi.getFeed(moduleId, options))
    } catch (syncError) {
      feedPromise = Promise.reject(syncError)
    }

    return feedPromise.then((result) => {
      if (requestId !== this._feedRequestSeq) {
        return
      }

      if (!result || !result.success) {
        if (typeof wx.stopPullDownRefresh === 'function') {
          wx.stopPullDownRefresh()
        }
        if (typeof wx.hideNavigationBarLoading === 'function') {
          wx.hideNavigationBarLoading()
        }
        const message = (result && result.message) || i18n.t('common.loadFailed')
        const hasExistingItems = Boolean((this.data.items || []).length)
        if (reset || !hasExistingItems) {
          this.setData({
            loading: false,
            loaded: hasExistingItems ? this.data.loaded : false,
            loadFailed: true,
            loadMoreFailed: false,
            loadErrorText: message
          })
        } else {
          this.setData({
            loading: false,
            loadMoreFailed: true,
            loadErrorText: message
          })
        }
        pageUtils.showTopTips(this, message)
        return
      }

      const rawPageList = Array.isArray(result.data) ? result.data : []
      const baseRawItems = reset ? (carriedRawItems || []) : (this.data.rawItems || [])
      const isTradeModule = moduleId === 'marketplace' || moduleId === 'lostandfound'
      const nextRawItems = SOCIAL_MODULES.indexOf(moduleId) !== -1
        ? appendUniqueRawItems(baseRawItems, rawPageList)
        : baseRawItems.concat(rawPageList)
      const filteredList = filterFeedList(
        moduleId,
        nextRawItems,
        this.getActiveTab(),
        this.data.activeItemType
      )
      const normalizedList = filteredList.map(function(item) {
        return normalizeItem(moduleId, item)
      })
      const isFinished = rawPageList.length < this.data.pageSize
      const shouldAutoLoadMore =
        isTradeModule &&
        !isFinished &&
        normalizedList.length === 0 &&
        rawPageList.length > 0 &&
        autoDepth < MAX_AUTO_FILTER_PAGES

      if (shouldAutoLoadMore) {
        if (!reset) {
          this.setData({
            rawItems: nextRawItems,
            items: normalizedList,
            currentPage: pageNumber,
            finished: false,
            loading: true,
            loaded: false,
            loadFailed: false,
            loadMoreFailed: false,
            loadErrorText: '',
            errorMessage: this.keptStatsError()
          })
        }
        return this.loadFeed(pageNumber + 1, reset, autoDepth + 1, nextRawItems)
      }

      if (typeof wx.stopPullDownRefresh === 'function') {
        wx.stopPullDownRefresh()
      }
      if (typeof wx.hideNavigationBarLoading === 'function') {
        wx.hideNavigationBarLoading()
      }

      this.setData({
        rawItems: nextRawItems,
        items: normalizedList,
        currentPage: pageNumber,
        finished: isFinished,
        loading: false,
        loaded: true,
        loadFailed: false,
        loadMoreFailed: false,
        loadErrorText: '',
        errorMessage: this.keptStatsError()
      })
    }).catch((error) => {
      if (requestId !== this._feedRequestSeq) {
        return
      }
      if (typeof wx.stopPullDownRefresh === 'function') {
        wx.stopPullDownRefresh()
      }
      if (typeof wx.hideNavigationBarLoading === 'function') {
        wx.hideNavigationBarLoading()
      }
      const message = (error && error.message) || i18n.t('common.loadFailed')
      const hasExistingItems = Boolean((this.data.items || []).length)
      if (reset || !hasExistingItems) {
        this.setData({
          loading: false,
          loaded: hasExistingItems ? this.data.loaded : false,
          loadFailed: true,
          loadMoreFailed: false,
          loadErrorText: message
        })
      } else {
        this.setData({
          loading: false,
          loadMoreFailed: true,
          loadErrorText: message
        })
      }
      pageUtils.showTopTips(this, message)
    })
  },

  switchTab: function(event) {
    const nextIndex = Number(event.currentTarget.dataset.index)
    if (nextIndex === this.data.activeTabIndex) {
      return
    }

    this.setData({
      activeTabIndex: nextIndex,
      rawItems: [],
      items: [],
      currentPage: 1,
      finished: false,
      loaded: false,
      loadFailed: false,
      loadMoreFailed: false,
      loadErrorText: '',
      hasActiveFilter: hasFilterActive(
        this.data.moduleId,
        this.data.searchKeyword,
        nextIndex,
        this.data.activeItemType
      )
    })
    this.loadFeed(1, true)
  },

  selectItemType: function(event) {
    const rawValue = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset.value
      : -1
    const nextValue = Number(rawValue)
    const normalizedValue = Number.isNaN(nextValue) ? -1 : nextValue
    if (normalizedValue === this.data.activeItemType) {
      return
    }

    const nextHasFilter = hasFilterActive(
      this.data.moduleId,
      this.data.searchKeyword,
      this.data.activeTabIndex,
      normalizedValue
    )

    if (this.data.loadFailed) {
      this.setData({
        activeItemType: normalizedValue,
        hasActiveFilter: nextHasFilter
      })
      this.loadFeed(1, true)
      return
    }

    const filteredList = filterFeedList(
      this.data.moduleId,
      this.data.rawItems || [],
      this.getActiveTab(),
      normalizedValue
    )
    const moduleId = this.data.moduleId
    this.setData({
      activeItemType: normalizedValue,
      hasActiveFilter: nextHasFilter,
      items: filteredList.map(function(item) {
        return normalizeItem(moduleId, item)
      })
    })
    if (
      filteredList.length === 0 &&
      !this.data.finished &&
      !this.data.loading &&
      !this.data.loadFailed
    ) {
      this.loadFeed(this.data.currentPage + 1, false)
    }
  },

  handleSearchInput: function(event) {
    this.setData({
      inputKeyword: event.detail.value
    })
  },

  submitSearch: function() {
    const nextKeyword = String(this.data.inputKeyword || '').trim()
    const keepShown =
      SOCIAL_MODULES.indexOf(this.data.moduleId) !== -1 && nextKeyword === this.data.searchKeyword
    const resetPatch = keepShown
      ? {}
      : {
          rawItems: [],
          items: [],
          currentPage: 1,
          finished: false,
          loaded: false
        }
    this.setData(Object.assign({
      searchKeyword: nextKeyword,
      loadFailed: false,
      loadMoreFailed: false,
      loadErrorText: '',
      hasActiveFilter: hasFilterActive(
        this.data.moduleId,
        nextKeyword,
        this.data.activeTabIndex,
        this.data.activeItemType
      ),
      noResultsText: buildNoResultsText(nextKeyword)
    }, resetPatch))
    this.loadFeed(1, true)
  },

  clearSearch: function() {
    this.setData({
      inputKeyword: '',
      searchKeyword: '',
      rawItems: [],
      items: [],
      currentPage: 1,
      finished: false,
      loaded: false,
      loadFailed: false,
      loadMoreFailed: false,
      loadErrorText: '',
      hasActiveFilter: hasFilterActive(
        this.data.moduleId,
        '',
        this.data.activeTabIndex,
        this.data.activeItemType
      ),
      noResultsText: ''
    })
    this.loadFeed(1, true)
  },

  resetFilter: function() {
    const nextTabIndex = this.data.moduleId === 'marketplace' ? 0 : this.data.activeTabIndex
    this.setData({
      inputKeyword: '',
      searchKeyword: '',
      activeTabIndex: nextTabIndex,
      activeItemType: -1,
      rawItems: [],
      items: [],
      currentPage: 1,
      finished: false,
      loaded: false,
      loadFailed: false,
      loadMoreFailed: false,
      loadErrorText: '',
      hasActiveFilter: false,
      noResultsText: ''
    })
    this.loadFeed(1, true)
  },

  retryLoad: function() {
    return this.loadFeed(1, true)
  },

  retryLoadMore: function() {
    if (this.data.finished || this.data.loading) {
      return Promise.resolve()
    }
    return this.loadFeed(this.data.currentPage + 1, false)
  },

  openDetail: function(event) {
    const index = Number(event.currentTarget.dataset.index)
    const item = this.data.items[index]
    if (!item) {
      return
    }

    wx.navigateTo({
      url: '/pages/communityDetail/communityDetail?module=' + this.data.moduleId + '&id=' + item.id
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

  openCenter: function() {
    wx.navigateTo({
      url: '/pages/communityCenter/communityCenter?module=' + this.data.moduleId
    })
  },

  refreshI18n: function() {
    var moduleConfig = this.data.moduleId ? getCommunityModule(this.data.moduleId) : this.data.moduleConfig
    var tabs = this.data.moduleId ? this.buildTabs(this.data.moduleId) : this.data.tabs
    var itemTypeOptions = this.data.moduleId ? buildItemTypeOptions(this.data.moduleId) : this.data.itemTypeOptions

    var tData = {
      search: i18n.t('community.list.search'),
      clear: i18n.t('community.list.clear'),
      loading: i18n.t('community.list.loading'),
      loadMore: i18n.t('community.list.loadMore'),
      noMore: i18n.t('community.list.noMore'),
      emptyTitle: i18n.t('community.list.emptyTitle'),
      emptySummary: i18n.t('community.list.emptySummary'),
      noResultsTitle: i18n.t('community.list.noResultsTitle'),
      noResultsHint: i18n.t('community.list.noResultsHint'),
      clearFilter: i18n.t('community.list.clearFilter'),
      loadFailedTitle: i18n.t('community.list.loadFailedTitle'),
      loadFailedHint: i18n.t('community.list.loadFailedHint'),
      retry: i18n.t('community.list.retry'),
      loadMoreFailed: i18n.t('community.list.loadMoreFailed'),
      like: i18n.t('community.list.like'),
      comment: i18n.t('community.list.comment'),
      publishBtn: moduleConfig ? i18n.tReplace('community.list.publishBtn', { title: moduleConfig.title }) : '',
      myBtn: i18n.t('community.list.myBtn'),
      statPhotos: i18n.t('community.list.statPhotos'),
      statComments: i18n.t('community.list.statComments'),
      statLikes: i18n.t('community.list.statLikes')
    }

    this.setData({
      moduleConfig: moduleConfig,
      tabs: tabs,
      itemTypeOptions: itemTypeOptions,
      noResultsText: buildNoResultsText(this.data.searchKeyword),
      items: (this.data.items || []).map((item) => item.raw ? normalizeItem(this.data.moduleId, item.raw) : item),
      t: tData
    })

    if (moduleConfig) {
      wx.setNavigationBarTitle({
        title: moduleConfig.title
      })
    }
  },

  onLoad: function(options) {
    const moduleId = normalizeCommunityModuleId(options && options.module ? options.module : '')
    const moduleConfig = getCommunityModule(moduleId)
    if (!moduleConfig) {
      wx.showModal({
        title: i18n.t('community.common.notice'),
        content: i18n.t('community.common.unknownModule'),
        showCancel: false,
        success: function() {
          wx.navigateBack({
            delta: 1
          })
        }
      })
      return
    }

    wx.setNavigationBarTitle({
      title: moduleConfig.title
    })

    fetchProfileOptions().catch(function() {
      return null
    }).finally(() => {
      this.setData({
        moduleId: moduleId,
        moduleConfig: moduleConfig,
        tabs: this.buildTabs(moduleId),
        itemTypeOptions: buildItemTypeOptions(moduleId),
        activeTabIndex: 0,
        activeItemType: -1,
        rawItems: [],
        items: [],
        loaded: false,
        loadFailed: false,
        loadMoreFailed: false,
        loadErrorText: '',
        hasActiveFilter: false,
        noResultsText: ''
      })

      this.refreshI18n()
      this.loadStatsIfNeeded()
      this.loadFeed(1, true)
    })
  },

  onShow: function() {
    themeUtil.applyTheme(this)
    this.refreshI18n()
    if (this.data.moduleId) {
      this.loadStatsIfNeeded()
    }
  },

  onUnload: function() {
    this._feedRequestSeq = (this._feedRequestSeq || 0) + 1
    this._statsRequestSeq = (this._statsRequestSeq || 0) + 1
  },

  onPullDownRefresh: function() {
    if (this.data.moduleId === 'marketplace' || this.data.moduleId === 'lostandfound') {
      return this.loadFeed(1, true)
    }
    if (typeof wx.stopPullDownRefresh === 'function') {
      wx.stopPullDownRefresh()
    }
    return Promise.resolve()
  },

  onReachBottom: function() {
    if (this.data.finished || this.data.loading || this.data.loadFailed) {
      return Promise.resolve()
    }

    return this.loadFeed(this.data.currentPage + 1, false)
  },

  onShareAppMessage: function() {
    return {
      title: this.data.moduleConfig ? this.data.moduleConfig.title : i18n.t('community.common.campusCommunity'),
      path: '/pages/communityList/communityList?module=' + this.data.moduleId
    }
  }
})
