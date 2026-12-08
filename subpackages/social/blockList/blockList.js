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
    users: [],
    nextCursor: null,
    hasMore: false,
    loading: false,
    loadFailed: false,
    loadError: '',
    errorMessage: null
  },

  _loadSeq: 0,

  refreshI18n: function () {
    this.setData({
      t: {
        navTitle: i18n.t('social.blocks.navTitle'),
        empty: i18n.t('social.blocks.empty'),
        unblock: i18n.t('social.actions.unblock'),
        loading: i18n.t('common.loading'),
        retry: i18n.t('common.retry'),
        loadFailed: i18n.t('common.loadFailed')
      }
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  },

  loadList: function (reset) {
    if (!reset && this.data.loading) {
      return Promise.resolve()
    }
    const seq = (this._loadSeq || 0) + 1
    this._loadSeq = seq
    this.setData({ loading: true })
    return socialApi
      .getBlocks({
        cursor: reset ? null : this.data.nextCursor,
        limit: 20
      })
      .then((result) => {
        if (seq !== this._loadSeq) {
          return
        }
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }
        const page = socialUtils.normalizePage(result.data)
        return socialAvatar.attachDisplayAvatars(page.items).then((users) => {
          if (seq !== this._loadSeq) {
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
        if (seq !== this._loadSeq) {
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
    return this.loadList(true)
  },

  openProfile: function (event) {
    socialUtils.openUserProfile(event.currentTarget.dataset.id)
  },

  unblock: function (event) {
    const userId = event.currentTarget.dataset.id
    socialApi
      .unblockUser(userId)
      .then((result) => {
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }
        return this.loadList(true)
      })
      .catch((error) => {
        pageUtils.showTopTips(this, (error && error.message) || i18n.t('common.loadFailed'))
      })
  },

  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
    this.loadList(true)
  },

  onPullDownRefresh: function () {
    this.loadList(true).finally(function () {
      wx.stopPullDownRefresh()
    })
  },

  onReachBottom: function () {
    if (this.data.hasMore && !this.data.loading) {
      this.loadList(false)
    }
  }
})
