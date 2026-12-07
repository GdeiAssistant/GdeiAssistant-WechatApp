const storageKeys = require('../../constants/storage.js')
const { getMockCredentialsHint } = require('../../constants/features.js')
const utils = require('../../utils/util.js')
const auth = require('../../services/auth.js')
const authApi = require('../../services/apis/auth.js')
const dataSource = require('../../services/data-source.js')
const { createSubmitGuard } = require('../../utils/debounce.js')
var themeUtil = require('../../utils/theme')
var i18n = require('../../utils/i18n')

const loginGuard = createSubmitGuard()

Page({
  data: {
    themeClass: '',
    themeColor: '#2F6B4F',
    isDarkTheme: false,
    fontStyle: '',
    t: {},
    ready: false,
    versionCode: '',
    useMockData: false,
    canUseDemoMode: false,
    mockCredentialsHint: '',
    campusCredentialConsent: false,
    showPassword: false
  },

  refreshI18n: function () {
    this.setData({
      t: {
        navTitle: i18n.t('login.navTitle'),
        appName: i18n.t('login.appName'),
        subtitle: i18n.t('login.subtitle'),
        accountLabel: i18n.t('login.accountLabel'),
        passwordLabel: i18n.t('login.password'),
        showPassword: i18n.t('login.showPassword'),
        hidePassword: i18n.t('login.hidePassword'),
        usernamePlaceholder: i18n.t('login.usernamePlaceholder'),
        passwordPlaceholder: i18n.t('login.passwordPlaceholder'),
        button: i18n.t('login.button'),
        campusCredentialConsentText: i18n.t('login.campusCredentialConsentText'),
        campusCredentialConsentSummary: i18n.t('login.campusCredentialConsentSummary'),
        campusCredentialConsentDetailAction: i18n.t('login.campusCredentialConsentDetailAction'),
        campusCredentialConsentDetailTitle: i18n.t('login.campusCredentialConsentDetailTitle'),
        campusCredentialConsentRequired: i18n.t('login.campusCredentialConsentRequired'),
        debugSettings: i18n.t('login.debugSettings'),
        useMockData: i18n.t('login.useMockData'),
        moreSettings: i18n.t('login.moreSettings')
      },
      mockCredentialsHint: getMockCredentialsHint()
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  },

  togglePasswordVisibility: function () {
    this.setData({
      showPassword: !this.data.showPassword
    })
  },

  showCampusCredentialConsentDetail: function () {
    wx.showModal({
      title: this.data.t.campusCredentialConsentDetailTitle,
      content: this.data.t.campusCredentialConsentText,
      showCancel: false
    })
  },

  formSubmit: function (e) {
    if (!loginGuard.acquire()) return

    const username = String(e.detail.value.username || '').trim()
    const password = String(e.detail.value.password || '').trim()

    if (!username) {
      utils.showNoActionModal(i18n.t('login.fillCredentials'), i18n.t('login.usernameEmpty'))
      loginGuard.release()
      return
    }

    if (!password) {
      utils.showNoActionModal(i18n.t('login.fillCredentials'), i18n.t('login.passwordEmpty'))
      loginGuard.release()
      return
    }

    if (!this.data.campusCredentialConsent) {
      utils.showNoActionModal(
        i18n.t('login.fillCredentials'),
        i18n.t('login.campusCredentialConsentRequired')
      )
      loginGuard.release()
      return
    }

    wx.showNavigationBarLoading()
    const payload = {
      username,
      password
    }
    if (this.data.campusCredentialConsent) {
      payload.campusCredentialConsent = true
      payload.consentScene = 'LOGIN'
      payload.policyDate = '2026-04-25'
      payload.effectiveDate = '2026-05-11'
    }

    authApi
      .loginWithCampus(payload)
      .then((result) => {
        wx.hideNavigationBarLoading()
        if (result.success && result.data && result.data.token) {
          wx.setStorageSync(storageKeys.username, username)
          auth.setSessionToken(result.data.token)
          wx.switchTab({
            url: '/pages/index/index'
          })
          return
        }
        utils.showModal(i18n.t('login.loginFailed'), result.message || i18n.t('login.defaultError'))
      })
      .catch((error) => {
        wx.hideNavigationBarLoading()
        utils.showModal(i18n.t('login.loginFailed'), error.message)
      })
      .finally(function () {
        loginGuard.release()
      })
  },

  refreshRuntimeState: function () {
    this.setData({
      canUseDemoMode: dataSource.canUseDemoMode(),
      useMockData: dataSource.isMockMode()
    })
  },

  handleConsentChange: function (event) {
    const values =
      event && event.detail && Array.isArray(event.detail.value) ? event.detail.value : []
    this.setData({
      campusCredentialConsent: values.indexOf('agree') !== -1
    })
  },

  handleDataSourceChange: function (event) {
    if (!dataSource.canUseDemoMode()) {
      dataSource.setDataSourceMode(dataSource.DATA_SOURCE_MODES.remote)
      this.refreshRuntimeState()
      this.refreshI18n()
      return
    }

    const useMockData = !!event.detail.value
    dataSource.setDataSourceMode(
      useMockData ? dataSource.DATA_SOURCE_MODES.mock : dataSource.DATA_SOURCE_MODES.remote
    )
    auth.clearSession()
    this.refreshRuntimeState()
    this.refreshI18n()
  },

  onLoad: function () {
    let versionCode = ''
    try {
      versionCode = wx.getAccountInfoSync().miniProgram.version || ''
    } catch (error) {
      versionCode = ''
    }

    this.setData({ versionCode: versionCode })
    this.refreshRuntimeState()
    this.refreshI18n()

    auth
      .validateSessionToken()
      .then((valid) => {
        if (valid) {
          wx.switchTab({
            url: '/pages/index/index'
          })
          return
        }

        auth.clearSession()
        this.setData({
          ready: true
        })
      })
      .catch(() => {
        auth.clearSession()
        this.setData({
          ready: true
        })
      })
  },

  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshRuntimeState()
    this.refreshI18n()
  }
})
