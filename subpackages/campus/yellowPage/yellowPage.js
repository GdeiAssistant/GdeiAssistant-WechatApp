const dataApi = require('../../../services/apis/data.js')
const pageUtils = require('../../../utils/page.js')
var themeUtil = require('../../../utils/theme')
var i18n = require('../../../utils/i18n')

function groupYellowPage(result) {
  const typeList = (result && result.type) || []
  const pageList = (result && result.data) || []

  return typeList
    .map(function (typeItem) {
      return {
        typeCode: typeItem.typeCode,
        typeName: typeItem.typeName,
        items: pageList.filter(function (pageItem) {
          return pageItem.typeCode === typeItem.typeCode
        })
      }
    })
    .filter(function (group) {
      return group.items.length > 0
    })
}

function resolveItemPhone(item, term) {
  const major = String((item && item.majorPhone) || '').trim()
  const minor = String((item && item.minorPhone) || '').trim()
  if (
    term &&
    minor &&
    minor.toLowerCase().indexOf(term) !== -1 &&
    (!major || major.toLowerCase().indexOf(term) === -1)
  ) {
    return {
      actionPhone: minor,
      displayPhone: major ? minor + ' / ' + major : minor
    }
  }
  const primary = major || minor
  return {
    actionPhone: primary,
    displayPhone: major && minor ? major + ' / ' + minor : primary
  }
}

function filterYellowPageGroups(groups, activeTypeCode, query) {
  const source = Array.isArray(groups) ? groups : []
  const term = String(query === undefined || query === null ? '' : query)
    .trim()
    .toLowerCase()
  const hasCategory = activeTypeCode !== null && activeTypeCode !== undefined && activeTypeCode !== ''

  return source
    .filter(function (group) {
      return !hasCategory || String(group.typeCode) === String(activeTypeCode)
    })
    .map(function (group) {
      const matchedItems = (group.items || [])
        .filter(function (item) {
          if (!term) return true
          const haystack = [
            group.typeName,
            item.section,
            item.address,
            item.majorPhone,
            item.minorPhone,
            item.email,
            item.website
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
          return haystack.indexOf(term) !== -1
        })
        .map(function (item) {
          return Object.assign({}, item, resolveItemPhone(item, term))
        })
      return {
        typeCode: group.typeCode,
        typeName: group.typeName,
        items: matchedItems
      }
    })
    .filter(function (group) {
      return group.items.length > 0
    })
}

Page({
  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
  },

  refreshI18n: function () {
    const trimmed = String(this.data.searchQuery || '').trim()
    const noResultsText = trimmed
      ? i18n.tReplace('yellowPagePage.noResultsWithKeyword', { keyword: trimmed })
      : ''
    this.setData({
      t: {
        navTitle: i18n.t('yellowPagePage.navTitle'),
        searchPlaceholder: i18n.t('yellowPagePage.searchPlaceholder'),
        categoryAll: i18n.t('yellowPagePage.categoryAll'),
        call: i18n.t('yellowPagePage.call'),
        copy: i18n.t('yellowPagePage.copy'),
        copiedToast: i18n.t('yellowPagePage.copiedToast'),
        emptyHint: i18n.t('yellowPagePage.emptyHint'),
        clearFilter: i18n.t('yellowPagePage.clearFilter'),
        loadFailedTitle: i18n.t('yellowPagePage.loadFailedTitle'),
        loadFailedHint: i18n.t('yellowPagePage.loadFailedHint'),
        retry: i18n.t('yellowPagePage.retry'),
        directoryEmptyTitle: i18n.t('yellowPagePage.directoryEmptyTitle'),
        directoryEmptyHint: i18n.t('yellowPagePage.directoryEmptyHint'),
        shareTitle: i18n.t('yellowPagePage.shareTitle')
      },
      trimmedSearchQuery: trimmed,
      noResultsText: noResultsText
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  },

  data: {
    themeClass: '',
    t: {},
    loading: false,
    loaded: false,
    loadFailed: false,
    loadErrorText: '',
    groupedYellowPages: [],
    filteredGroups: [],
    activeTypeCode: '',
    searchQuery: '',
    trimmedSearchQuery: '',
    noResultsText: '',
    errorMessage: null
  },

  applyFilters: function () {
    const trimmed = String(this.data.searchQuery || '').trim()
    const filtered = filterYellowPageGroups(
      this.data.groupedYellowPages,
      this.data.activeTypeCode,
      trimmed
    )
    const noResultsText = trimmed
      ? i18n.tReplace('yellowPagePage.noResultsWithKeyword', { keyword: trimmed })
      : ''
    this.setData({
      filteredGroups: filtered,
      trimmedSearchQuery: trimmed,
      noResultsText: noResultsText
    })
  },

  loadYellowPage: function () {
    const generation = (this.requestGeneration || 0) + 1
    this.requestGeneration = generation
    this.setData({
      loadFailed: false,
      loadErrorText: '',
      errorMessage: null
    })
    return pageUtils
      .runWithNavigationLoading(this, () => {
        return dataApi.getYellowPage()
      })
      .then((result) => {
        if (generation !== this.requestGeneration) return
        if (result && result.success && result.data) {
          const grouped = groupYellowPage(result.data)
          this.setData({
            groupedYellowPages: grouped,
            loaded: true,
            loadFailed: false,
            loadErrorText: ''
          })
          this.applyFilters()
        } else {
          const message = (result && result.message) || i18n.t('yellowPagePage.loadFailedHint')
          this.setData({
            loaded: false,
            loadFailed: true,
            loadErrorText: message,
            groupedYellowPages: [],
            filteredGroups: []
          })
          pageUtils.showTopTips(this, message)
        }
      })
      .catch((error) => {
        if (generation !== this.requestGeneration) return
        const message = (error && error.message) || i18n.t('yellowPagePage.loadFailedHint')
        this.setData({
          loaded: false,
          loadFailed: true,
          loadErrorText: message,
          groupedYellowPages: [],
          filteredGroups: []
        })
        pageUtils.showTopTips(this, message)
      })
  },

  // Called by the switch between translation and original.
  reloadContent: function () {
    return this.loadYellowPage()
  },

  retryLoad: function () {
    return this.loadYellowPage()
  },

  onSearchInput: function (event) {
    this.setData({
      searchQuery: event && event.detail ? event.detail.value || '' : ''
    })
    this.applyFilters()
  },

  clearSearch: function () {
    this.setData({ searchQuery: '' })
    this.applyFilters()
  },

  selectCategory: function (event) {
    const rawCode =
      event && event.currentTarget && event.currentTarget.dataset
        ? event.currentTarget.dataset.typeCode
        : ''
    const nextCode = rawCode === undefined || rawCode === null ? '' : String(rawCode)
    this.setData({ activeTypeCode: nextCode })
    this.applyFilters()
  },

  resetFilter: function () {
    this.setData({
      searchQuery: '',
      activeTypeCode: ''
    })
    this.applyFilters()
  },

  handleItemTap: function (event) {
    const phoneNumber =
      event && event.currentTarget && event.currentTarget.dataset
        ? event.currentTarget.dataset.phone
        : ''
    if (!phoneNumber) {
      return
    }

    wx.makePhoneCall({
      phoneNumber: phoneNumber
    })
  },

  copyPhone: function (event) {
    const value =
      event && event.currentTarget && event.currentTarget.dataset
        ? String(event.currentTarget.dataset.value || '').trim()
        : ''
    if (!value) {
      return
    }

    const toastTitle = (this.data.t && this.data.t.copiedToast) || i18n.t('yellowPagePage.copiedToast')
    wx.setClipboardData({
      data: value,
      success: function () {
        if (typeof wx.showToast === 'function') {
          wx.showToast({
            title: toastTitle,
            icon: 'none'
          })
        }
      }
    })
  },

  onLoad: function () {
    this.loadYellowPage()
  },

  onShareAppMessage: function () {
    return {
      title: this.data.t.shareTitle,
      path: '/subpackages/campus/yellowPage/yellowPage'
    }
  }
})
