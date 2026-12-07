const config = require('../../../config/index.js')
var themeUtil = require('../../../utils/theme')
var i18n = require('../../../utils/i18n')

Page({
  data: {
    themeClass: '',
    fontStyle: '',
    t: {},
    peUrl: config.peExternalUrl
  },

  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
  },

  refreshI18n: function () {
    this.setData({
      t: {
        navTitle: i18n.t('pePage.navTitle'),
        eyebrow: i18n.t('pePage.eyebrow'),
        title: i18n.t('pePage.title'),
        lead: i18n.t('pePage.lead'),
        hint: i18n.t('pePage.hint'),
        copyButton: i18n.t('pePage.copyButton'),
        copiedToast: i18n.t('pePage.copiedToast'),
        finePrint: i18n.t('pePage.finePrint'),
        shareTitle: i18n.t('pePage.shareTitle')
      }
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  },

  copyLink: function () {
    var copiedToast = this.data.t.copiedToast || i18n.t('pePage.copiedToast')
    wx.setClipboardData({
      data: config.peExternalUrl,
      success: function () {
        if (typeof wx.showToast === 'function') {
          wx.showToast({
            title: copiedToast,
            icon: 'success'
          })
        }
      }
    })
  },

  onShareAppMessage: function () {
    return {
      title: this.data.t.shareTitle || i18n.t('pePage.shareTitle'),
      path: '/subpackages/campus/pe/pe'
    }
  }
})
