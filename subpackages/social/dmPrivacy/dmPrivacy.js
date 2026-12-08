const socialApi = require('../../../services/apis/social.js')
const pageUtils = require('../../../utils/page.js')
const socialUtils = require('../../../utils/social.js')
const themeUtil = require('../../../utils/theme')
const i18n = require('../../../utils/i18n.js')

Page({
  data: {
    themeClass: '',
    fontStyle: '',
    t: {},
    dmPolicy: 'MUTUAL',
    options: [],
    loading: false,
    loadFailed: false,
    loadError: '',
    errorMessage: null
  },

  _loadSeq: 0,

  refreshI18n: function () {
    this.setData({
      t: {
        navTitle: i18n.t('social.privacy.navTitle'),
        hint: i18n.t('social.privacy.hint'),
        selected: i18n.t('social.privacy.selected'),
        retry: i18n.t('common.retry'),
        loadFailed: i18n.t('common.loadFailed')
      },
      options: socialUtils.DM_POLICY_OPTIONS.map(function (value) {
        return {
          value: value,
          label: socialUtils.dmPolicyLabel(value),
          desc: i18n.t('social.privacy.desc.' + value.toLowerCase())
        }
      })
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  },

  loadPrivacy: function () {
    const seq = (this._loadSeq || 0) + 1
    this._loadSeq = seq
    this.setData({ loading: true })
    return socialApi
      .getPrivacy()
      .then((result) => {
        if (seq !== this._loadSeq) {
          return
        }
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }
        this.setData({
          dmPolicy: (result.data && result.data.dmPolicy) || 'MUTUAL',
          loading: false,
          loadFailed: false,
          loadError: '',
          errorMessage: null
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
    return this.loadPrivacy()
  },

  selectPolicy: function (event) {
    const value = event.currentTarget.dataset.value
    if (!value || value === this.data.dmPolicy) {
      return
    }
    socialApi
      .updatePrivacy(value)
      .then((result) => {
        if (!result || !result.success) {
          throw new Error((result && result.message) || i18n.t('common.loadFailed'))
        }
        this._loadSeq = (this._loadSeq || 0) + 1
        this.setData({
          dmPolicy: result.data.dmPolicy,
          loading: false,
          loadFailed: false,
          loadError: ''
        })
        wx.showToast({ title: i18n.t('social.privacy.saved'), icon: 'success' })
      })
      .catch((error) => {
        pageUtils.showTopTips(this, (error && error.message) || i18n.t('common.loadFailed'))
      })
  },

  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
    this.loadPrivacy()
  }
})
