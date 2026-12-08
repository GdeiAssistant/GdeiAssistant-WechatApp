const {
  getFeatureSections,
  getExtraFeatureSections,
  getFeatureMap,
  getMockCredentialsHint
} = require('../../constants/features.js')
const auth = require('../../services/auth.js')
const campusCredentialApi = require('../../services/apis/campusCredential.js')
const dataSource = require('../../services/data-source.js')
const featureConfig = require('../../services/feature-config.js')
const pageUtils = require('../../utils/page.js')
var themeUtil = require('../../utils/theme')
const i18n = require('../../utils/i18n.js')

function buildFeatureSections() {
  const featureVisibility = featureConfig.getFeatureVisibility()
  const featureMap = getFeatureMap()
  const extraSections =
    typeof getExtraFeatureSections === 'function' ? getExtraFeatureSections() : []
  return getFeatureSections()
    .concat(extraSections)
    .map(function (section) {
      return {
        id: section.id,
        title: section.title,
        features: section.featureIds
          .map(function (featureId) {
            const feature = featureMap[featureId]
            if (!feature) return null
            return {
              id: feature.id,
              title: feature.title,
              visible: featureVisibility[feature.id] !== false
            }
          })
          .filter(Boolean)
      }
    })
    .filter(function (section) {
      return section.features.length > 0
    })
}

function createCampusCredentialState(patch) {
  return Object.assign(
    {
      hasSession: false,
      loaded: false,
      hasActiveConsent: false,
      hasSavedCredential: false,
      quickAuthEnabled: false,
      consentedAt: '',
      revokedAt: '',
      policyDate: '',
      effectiveDate: '',
      maskedCampusAccount: ''
    },
    patch || {}
  )
}

Page({
  data: {
    t: {},
    themeClass: '',
    themeColor: '#2F6B4F',
    fontStyle: '',
    useMockData: false,
    canUseDemoMode: false,
    dataSourceLabel: '',
    mockCredentialsHint: '',
    featureSections: [],
    errorMessage: null,
    campusCredentialLoading: false,
    campusCredentialFailed: false,
    campusCredentialMessage: '',
    campusCredentialActionLoading: false,
    campusCredential: createCampusCredentialState()
  },

  _credentialSeq: 0,

  refreshPageState: function () {
    this.setData({
      canUseDemoMode: dataSource.canUseDemoMode(),
      useMockData: dataSource.isMockMode(),
      dataSourceLabel: dataSource.getDataSourceLabel(),
      mockCredentialsHint: getMockCredentialsHint(),
      featureSections: buildFeatureSections()
    })
  },

  normalizeCampusCredentialStatus: function (rawStatus) {
    return createCampusCredentialState({
      hasSession: true,
      loaded: true,
      hasActiveConsent: !!(rawStatus && rawStatus.hasActiveConsent),
      hasSavedCredential: !!(rawStatus && rawStatus.hasSavedCredential),
      quickAuthEnabled: !!(rawStatus && rawStatus.quickAuthEnabled),
      consentedAt: rawStatus && rawStatus.consentedAt ? String(rawStatus.consentedAt) : '',
      revokedAt: rawStatus && rawStatus.revokedAt ? String(rawStatus.revokedAt) : '',
      policyDate: rawStatus && rawStatus.policyDate ? String(rawStatus.policyDate) : '',
      effectiveDate: rawStatus && rawStatus.effectiveDate ? String(rawStatus.effectiveDate) : '',
      maskedCampusAccount:
        rawStatus && rawStatus.maskedCampusAccount ? String(rawStatus.maskedCampusAccount) : ''
    })
  },

  loadCampusCredentialStatus: function (showErrorTip) {
    const seq = (this._credentialSeq || 0) + 1
    this._credentialSeq = seq
    var hasSession = !!auth.getSessionToken()
    if (!hasSession) {
      this.setData({
        campusCredential: createCampusCredentialState(),
        campusCredentialFailed: false,
        campusCredentialMessage: this.data.t.campusCredentialLoginFirst
      })
      return Promise.resolve()
    }

    this.setData({ campusCredentialLoading: true })
    return pageUtils
      .runWithNavigationLoading(
        this,
        () => {
          return campusCredentialApi.getCampusCredentialStatus()
        },
        { loadingKey: '' }
      )
      .then((result) => {
        if (seq !== this._credentialSeq) {
          return
        }
        if (!result || !result.success) {
          throw new Error((result && result.message) || this.data.t.campusCredentialLoadFailed)
        }

        this.setData({
          campusCredential: this.normalizeCampusCredentialStatus(result.data || {}),
          campusCredentialLoading: false,
          campusCredentialFailed: false,
          campusCredentialMessage: ''
        })
      })
      .catch((error) => {
        if (seq !== this._credentialSeq) {
          return
        }
        var message = (error && error.message) || this.data.t.campusCredentialLoadFailed
        var nextCredential =
          this.data.campusCredential && this.data.campusCredential.loaded
            ? Object.assign({}, this.data.campusCredential, { hasSession: true })
            : createCampusCredentialState({ hasSession: true })
        this.setData({
          campusCredential: nextCredential,
          campusCredentialLoading: false,
          campusCredentialFailed: true,
          campusCredentialMessage: message
        })
        if (showErrorTip) {
          pageUtils.showTopTips(this, message)
        }
      })
  },

  retryCampusCredential: function () {
    return this.loadCampusCredentialStatus(true)
  },

  runCampusCredentialAction: function (task, successMessage, localPatch) {
    if (this.data.campusCredentialActionLoading) {
      return Promise.resolve()
    }

    this.setData({ campusCredentialActionLoading: true })
    return Promise.resolve()
      .then(task)
      .then((result) => {
        if (!result || !result.success) {
          throw new Error((result && result.message) || this.data.t.campusCredentialActionFailed)
        }

        if (successMessage && wx.showToast) {
          wx.showToast({
            title: successMessage,
            icon: 'none'
          })
        }

        if (localPatch) {
          this._credentialSeq = (this._credentialSeq || 0) + 1
          const confirmed = result.data && typeof result.data === 'object' ? result.data : null
          const responsePatch = confirmed
            ? this.normalizeCampusCredentialStatus(
                Object.assign({}, this.data.campusCredential, confirmed)
              )
            : {}
          const patch = {}
          Object.keys(responsePatch).forEach(function (key) {
            if (key === 'hasSession' || key === 'loaded' || key in confirmed) {
              patch[key] = responsePatch[key]
            }
          })
          const local = Object.assign({}, localPatch)
          if (patch.revokedAt) {
            delete local.revokedAt
          }
          // Identity fields must not survive revoke/delete even if the refresh fails; a quick-auth
          // toggle keeps the saved credential, so its identity fields stay.
          const clearsCredential = localPatch.hasSavedCredential === false
          this.setData({
            campusCredential: Object.assign(
              {},
              this.data.campusCredential,
              clearsCredential ? { consentedAt: '', maskedCampusAccount: '', revokedAt: '' } : {},
              patch,
              local
            ),
            campusCredentialLoading: false
          })
        }
        return this.loadCampusCredentialStatus(false)
      })
      .catch((error) => {
        pageUtils.showTopTips(
          this,
          (error && error.message) || this.data.t.campusCredentialActionFailed
        )
        return this.loadCampusCredentialStatus(false)
      })
      .finally(() => {
        this.setData({ campusCredentialActionLoading: false })
      })
  },

  handleDataSourceChange: function (event) {
    if (!dataSource.canUseDemoMode()) {
      dataSource.setDataSourceMode(dataSource.DATA_SOURCE_MODES.remote)
      this.refreshPageState()
      return
    }

    const useMockData = !!event.detail.value
    dataSource.setDataSourceMode(
      useMockData ? dataSource.DATA_SOURCE_MODES.mock : dataSource.DATA_SOURCE_MODES.remote
    )
    auth.clearSession()
    this.refreshPageState()
    wx.showModal({
      title: this.data.t.switchSuccess,
      content: this.data.t.switchSuccessContent,
      showCancel: false,
      success: function () {
        wx.reLaunch({
          url: '/pages/login/login'
        })
      }
    })
  },

  handleFeatureSwitch: function (event) {
    const featureId = event.currentTarget.dataset.featureId
    const visible = !!event.detail.value
    featureConfig.setFeatureVisible(featureId, visible)
    this.refreshPageState()
  },

  handleCampusCredentialRevoke: function () {
    if (this.data.campusCredentialActionLoading || !this.data.campusCredential.hasSession) {
      return
    }

    wx.showModal({
      title: this.data.t.campusCredentialRevokeTitle,
      content: this.data.t.campusCredentialRevokeContent,
      success: (res) => {
        if (!res.confirm) {
          return
        }
        this.runCampusCredentialAction(
          function () {
            return campusCredentialApi.revokeCampusCredentialConsent()
          },
          this.data.t.campusCredentialRevokeSuccess,
          {
            hasActiveConsent: false,
            hasSavedCredential: false,
            quickAuthEnabled: false,
            revokedAt: new Date().toISOString()
          }
        )
      }
    })
  },

  handleCampusCredentialDelete: function () {
    if (this.data.campusCredentialActionLoading || !this.data.campusCredential.hasSession) {
      return
    }

    wx.showModal({
      title: this.data.t.campusCredentialDeleteTitle,
      content: this.data.t.campusCredentialDeleteContent,
      success: (res) => {
        if (!res.confirm) {
          return
        }
        this.runCampusCredentialAction(
          function () {
            return campusCredentialApi.deleteCampusCredential()
          },
          this.data.t.campusCredentialDeleteSuccess,
          { hasActiveConsent: false, hasSavedCredential: false, quickAuthEnabled: false }
        )
      }
    })
  },

  openAppearance: function () {
    wx.navigateTo({ url: '/pages/appearance/appearance' })
  },

  openDmPrivacy: function () {
    wx.navigateTo({ url: '/subpackages/social/dmPrivacy/dmPrivacy' })
  },

  openBlockList: function () {
    wx.navigateTo({ url: '/subpackages/social/blockList/blockList' })
  },

  handleLogout: function () {
    if (!this.data.campusCredential.hasSession) {
      return
    }
    wx.showModal({
      title: this.data.t.logoutTitle || i18n.t('index.logoutTitle'),
      content: this.data.t.logoutContent || i18n.t('index.logoutContent'),
      success: (res) => {
        if (!res.confirm) {
          return
        }
        const logoutTask =
          typeof auth.logout === 'function' ? auth.logout() : Promise.resolve(auth.clearSession())
        Promise.resolve(logoutTask).finally(() => {
          wx.reLaunch({
            url: '/pages/login/login'
          })
        })
      }
    })
  },

  handleQuickAuthSwitch: function (event) {
    if (!this.data.campusCredential.hasSession || this.data.campusCredentialActionLoading) {
      this.setData({
        'campusCredential.quickAuthEnabled': !!this.data.campusCredential.quickAuthEnabled
      })
      return
    }

    var enabled = !!(event && event.detail && event.detail.value)
    if (enabled && !this.data.campusCredential.hasActiveConsent) {
      this.setData({ 'campusCredential.quickAuthEnabled': false })
      pageUtils.showTopTips(this, this.data.t.campusCredentialEnableNeedConsent)
      return
    }

    if (enabled && !this.data.campusCredential.hasSavedCredential) {
      this.setData({ 'campusCredential.quickAuthEnabled': false })
      pageUtils.showTopTips(this, this.data.t.campusCredentialEnableNeedCredential)
      return
    }

    this.runCampusCredentialAction(
      function () {
        return campusCredentialApi.updateQuickAuth(enabled)
      },
      enabled
        ? this.data.t.campusCredentialQuickAuthEnabled
        : this.data.t.campusCredentialQuickAuthDisabled,
      { quickAuthEnabled: enabled }
    )
  },

  onLoad: function () {
    this.refreshI18n()
    this.refreshPageState()
    this.loadCampusCredentialStatus(false)
  },

  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
    this.refreshPageState()
    this.loadCampusCredentialStatus(false)
  },

  refreshI18n: function () {
    this.setData({
      t: {
        navTitle: i18n.t('settingsPage.navTitle'),
        eyebrow: i18n.t('settingsPage.eyebrow'),
        preferencesSection: i18n.t('settingsPage.preferencesSection'),
        appearanceTitle: i18n.t('appearance.title'),
        logoutTitle: i18n.t('index.logoutTitle'),
        logoutContent: i18n.t('index.logoutContent'),
        retry: i18n.t('common.retry'),
        dataSourceTitle: i18n.t('settingsPage.dataSourceTitle'),
        useMockData: i18n.t('settingsPage.useMockData'),
        currentMode: i18n.t('settingsPage.currentMode'),
        campusCredentialTitle: i18n.t('settingsPage.campusCredentialTitle'),
        campusCredentialDangerTitle: i18n.t('settingsPage.campusCredentialDangerTitle'),
        campusCredentialLoginFirst: i18n.t('settingsPage.campusCredentialLoginFirst'),
        campusCredentialLoadingText: i18n.t('settingsPage.campusCredentialLoadingText'),
        campusCredentialLoadFailed: i18n.t('settingsPage.campusCredentialLoadFailed'),
        campusCredentialAuthStatus: i18n.t('settingsPage.campusCredentialAuthStatus'),
        campusCredentialAuthorized: i18n.t('settingsPage.campusCredentialAuthorized'),
        campusCredentialUnauthorized: i18n.t('settingsPage.campusCredentialUnauthorized'),
        campusCredentialSaved: i18n.t('settingsPage.campusCredentialSaved'),
        campusCredentialQuickAuth: i18n.t('settingsPage.campusCredentialQuickAuth'),
        campusCredentialConsentedAt: i18n.t('settingsPage.campusCredentialConsentedAt'),
        campusCredentialRevokedAt: i18n.t('settingsPage.campusCredentialRevokedAt'),
        campusCredentialAccount: i18n.t('settingsPage.campusCredentialAccount'),
        campusCredentialYes: i18n.t('settingsPage.campusCredentialYes'),
        campusCredentialNo: i18n.t('settingsPage.campusCredentialNo'),
        campusCredentialRevoke: i18n.t('settingsPage.campusCredentialRevoke'),
        campusCredentialDelete: i18n.t('settingsPage.campusCredentialDelete'),
        campusCredentialRevokeTitle: i18n.t('settingsPage.campusCredentialRevokeTitle'),
        campusCredentialRevokeContent: i18n.t('settingsPage.campusCredentialRevokeContent'),
        campusCredentialDeleteTitle: i18n.t('settingsPage.campusCredentialDeleteTitle'),
        campusCredentialDeleteContent: i18n.t('settingsPage.campusCredentialDeleteContent'),
        campusCredentialRevokeSuccess: i18n.t('settingsPage.campusCredentialRevokeSuccess'),
        campusCredentialDeleteSuccess: i18n.t('settingsPage.campusCredentialDeleteSuccess'),
        campusCredentialQuickAuthEnabled: i18n.t('settingsPage.campusCredentialQuickAuthEnabled'),
        campusCredentialQuickAuthDisabled: i18n.t('settingsPage.campusCredentialQuickAuthDisabled'),
        campusCredentialEnableNeedConsent: i18n.t('settingsPage.campusCredentialEnableNeedConsent'),
        campusCredentialEnableNeedCredential: i18n.t(
          'settingsPage.campusCredentialEnableNeedCredential'
        ),
        campusCredentialActionFailed: i18n.t('settingsPage.campusCredentialActionFailed'),
        featureDisplayTitle: i18n.t('settingsPage.featureDisplayTitle'),
        privacySection: i18n.t('social.entry.privacy'),
        dmPrivacy: i18n.t('social.privacy.navTitle'),
        blockList: i18n.t('social.blocks.navTitle'),
        switchSuccess: i18n.t('settingsPage.switchSuccess'),
        switchSuccessContent: i18n.t('settingsPage.switchSuccessContent')
      }
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  }
})
