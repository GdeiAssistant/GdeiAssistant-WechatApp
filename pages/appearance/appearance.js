var themeUtil = require('../../utils/theme')
var i18n = require('../../utils/i18n')
const translation = require('../../utils/machine-translation.js')

Page({
  data: {
    t: {},
    themeClass: 'theme-light',
    themeColor: '#1F6B5C',
    isDarkTheme: false,
    fontStyle: '',
    themeMode: 'system',
    fontScaleStep: 1,
    fontScales: themeUtil.FONT_SCALES,
    currentLocale: '',
    locales: [
      { code: 'zh-CN', label: '简体中文' },
      { code: 'zh-HK', label: '繁體中文（港澳）' },
      { code: 'zh-TW', label: '繁體中文（台灣）' },
      { code: 'en', label: 'English' },
      { code: 'ja', label: '日本語' },
      { code: 'ko', label: '한국어' }
    ]
  },

  onLoad: function () {
    this.refreshI18n()
    themeUtil.applyTheme(this)
    this.setData({
      themeMode: themeUtil.getThemeMode(),
      fontScaleStep: themeUtil.getFontScaleStep(),
      currentLocale: i18n.getCurrentLocale()
    })
    wx.setNavigationBarTitle({ title: i18n.t('appearance.title') })
  },

  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
    this.setData({
      themeMode: themeUtil.getThemeMode(),
      fontScaleStep: themeUtil.getFontScaleStep(),
      currentLocale: i18n.getCurrentLocale()
    })
  },

  refreshI18n: function () {
    this.setData({
      t: {
        title: i18n.t('appearance.title'),
        themeLabel: i18n.t('appearance.theme.label'),
        themeSystem: i18n.t('appearance.theme.system'),
        themeLight: i18n.t('appearance.theme.light'),
        themeDark: i18n.t('appearance.theme.dark'),
        fontLabel: i18n.t('appearance.font.label'),
        fontSmall: i18n.t('appearance.font.small'),
        fontStandard: i18n.t('appearance.font.standard'),
        fontLarge: i18n.t('appearance.font.large'),
        fontXlarge: i18n.t('appearance.font.xlarge'),
        fontPreview: i18n.t('appearance.font.preview'),
        langLabel: i18n.t('appearance.language.label')
      }
    })
    wx.setNavigationBarTitle({ title: i18n.t('appearance.title') })
  },

  onThemeSelect: function (e) {
    var mode = e.currentTarget.dataset.mode
    themeUtil.setThemeMode(mode)
    themeUtil.applyTheme(this)
    this.setData({ themeMode: mode })
  },

  onFontChange: function (e) {
    var step = parseInt(e.detail.value, 10)
    themeUtil.setFontScaleStep(step)
    this.setData({
      fontScaleStep: step,
      fontStyle: themeUtil.buildFontStyle(step)
    })
  },

  onLocaleSelect: function (e) {
    var code = e.currentTarget.dataset.code
    i18n.setLocale(code)
    translation.resetAll()
    this.setData({ currentLocale: code })
    this.refreshI18n()
    wx.setNavigationBarTitle({ title: i18n.t('appearance.title') })
  }
})
