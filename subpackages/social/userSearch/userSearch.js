const socialApi = require('../../../services/apis/social.js')
const socialAvatar = require('../../../services/social-avatar.js')
const pageUtils = require('../../../utils/page.js')
const socialUtils = require('../../../utils/social.js')
const themeUtil = require('../../../utils/theme')
const i18n = require('../../../utils/i18n.js')

Page({
  data: {
    themeClass: '',
    fontStyle: '',
    t: {},
    query: '',
    users: [],
    nextCursor: null,
    hasMore: false,
    loading: false,
    loadFailed: false,
    loadError: '',
    searched: false,
    errorMessage: null
  },

  _searchSeq: 0,

  refreshI18n: function () {
    this.setData({
      t: {
        navTitle: i18n.t('social.search.navTitle'),
        searchPlaceholder: i18n.t('social.search.placeholder'),
        noIntro: i18n.t('social.common.noIntro'),
        searchHint: i18n.t('social.search.hint'),
        empty: i18n.t('social.search.empty'),
        loading: i18n.t('common.loading'),
        loadMore: i18n.t('common.more'),
        retry: i18n.t('common.retry'),
        loadFailed: i18n.t('common.loadFailed')
      }
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  },

  onQueryInput: function (event) {
    this.setData({ query: event.detail.value })
  },

  onSearch: function () {
    this.loadUsers(true)
  },

  loadUsers: function (reset) {
    if (!reset && this.data.loading) {
      return Promise.resolve()
    }
    const seq = (this._searchSeq || 0) + 1
    this._searchSeq = seq
    const query = String(this.data.query || '').trim()
    this.setData({ loading: true, searched: true })
    return socialApi
      .searchUsers({
        query: query,
        cursor: reset ? null : this.data.nextCursor,
        limit: 20
      })
      .then((result) => {
        if (seq !== this._searchSeq) {
          return
        }
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }
        const page = socialUtils.normalizePage(result.data)
        return socialAvatar.attachDisplayAvatars(page.items).then((users) => {
          if (seq !== this._searchSeq) {
            return
          }
          this.setData({
            users: reset ? users : this.data.users.concat(users),
            nextCursor: page.nextCursor,
            hasMore: page.hasMore,
            loading: false,
            loadFailed: false,
            loadError: '',
            errorMessage: null
          })
        })
      })
      .catch((error) => {
        if (seq !== this._searchSeq) {
          return
        }
        const message = (error && error.message) || i18n.t('common.loadFailed')
        this.setData({
          loading: false,
          loadFailed: true,
          loadError: message
        })
        pageUtils.showTopTips(this, message)
      })
  },

  retryLoad: function () {
    return this.loadUsers(true)
  },

  loadMore: function () {
    if (this.data.hasMore && !this.data.loading) {
      this.loadUsers(false)
    }
  },

  openProfile: function (event) {
    socialUtils.openUserProfile(event.currentTarget.dataset.id)
  },

  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
  },

  onLoad: function () {
    this.refreshI18n()
    this.loadUsers(true)
  },

  onReachBottom: function () {
    this.loadMore()
  }
})
