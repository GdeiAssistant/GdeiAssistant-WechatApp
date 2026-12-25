const utils = require('../../utils/util.js')
const campusApi = require('../../services/apis/campus.js')
var themeUtil = require('../../utils/theme')
var i18n = require('../../utils/i18n')
const navLoading = require('../../utils/nav-loading.js')

Page({
  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
  },
  refreshI18n: function () {
    this.setData({
      t: {
        navTitle: i18n.t('cardPage.navTitle'),
        transactionHistory: i18n.t('cardPage.transactionHistory'),
        reportLost: i18n.t('cardPage.reportLost'),
        studentId: i18n.t('cardPage.studentId'),
        balance: i18n.t('cardPage.balance'),
        interimBalance: i18n.t('cardPage.interimBalance'),
        freezeStatus: i18n.t('cardPage.freezeStatus'),
        lostStatus: i18n.t('cardPage.lostStatus')
      }
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  },
  data: {
    themeClass: '',
    t: {},
    card: null
  },

  getCardInfo: function() {
    const page = this
    navLoading.show()
    campusApi.getCardInfo().then((result) => {
      navLoading.hide()
      if (result.success) {
        page.setData({
          card: {
            name: result.data.name,
            number: result.data.number,
            cardBalance: result.data.cardBalance,
            cardInterimBalance: result.data.cardInterimBalance,
            cardNumber: result.data.cardNumber,
            cardLostState: result.data.cardLostState,
            cardFreezeState: result.data.cardFreezeState
          }
        })
      } else {
        utils.showModal(i18n.t('cardPage.queryFailed'), result.message)
      }
    }).catch((error) => {
      navLoading.hide()
      utils.showModal(i18n.t('cardPage.queryFailed'), error.message)
    })
  },

  onLoad: function() {
    this.getCardInfo()
  },

  onShareAppMessage: function() {
    return {
      title: i18n.t('cardPage.shareTitle'),
      path: '/pages/card/card'
    }
  }
})
