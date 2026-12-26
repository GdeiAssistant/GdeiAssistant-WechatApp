const moderationApi = require('../../services/apis/moderation.js')
const i18n = require('../../utils/i18n.js')

// An action sheet shows at most six items.
const REASONS = ['spam', 'abuse', 'sexual', 'fraud', 'privacy', 'other']

function reasonLabels() {
  return [
    i18n.t('report.reasons.spam'),
    i18n.t('report.reasons.abuse'),
    i18n.t('report.reasons.sexual'),
    i18n.t('report.reasons.fraud'),
    i18n.t('report.reasons.privacy'),
    i18n.t('report.reasons.other')
  ]
}

function toast(title, icon) {
  wx.showToast({ title: title, icon: icon || 'none', duration: 2500 })
}

/** Reports a post, or a user by public id when `module` is `social`. */
Component({
  properties: {
    module: String,
    targetId: String
  },

  data: {
    t: {}
  },

  lifetimes: {
    attached: function () {
      this.refreshI18n()
    }
  },

  pageLifetimes: {
    show: function () {
      this.refreshI18n()
    }
  },

  methods: {
    refreshI18n: function () {
      this.setData({ t: { action: i18n.t('report.action') } })
    },

    chooseReason: function () {
      wx.showActionSheet({
        alertText: i18n.t(this.data.module === 'social' ? 'report.titleUser' : 'report.title'),
        itemList: reasonLabels(),
        success: (result) => this.describe(REASONS[result.tapIndex])
      })
    },

    describe: function (reason) {
      wx.showModal({
        title: reasonLabels()[REASONS.indexOf(reason)],
        editable: true,
        placeholderText: i18n.t('report.detail'),
        success: (result) => {
          if (result.confirm) {
            this.submit(reason, String(result.content || '').trim().slice(0, 300))
          }
        }
      })
    },

    submit: function (reason, detail) {
      if (this._submitting) {
        return Promise.resolve()
      }
      this._submitting = true
      return moderationApi
        .reportContent({
          module: this.data.module,
          targetId: this.data.targetId,
          reason: reason,
          detail: detail
        })
        .then(function (result) {
          if (!result || !result.success) {
            throw new Error(result && result.message)
          }
          toast(i18n.t('report.success'))
        })
        .catch(function (error) {
          toast((error && error.message) || i18n.t('report.failed'))
        })
        .then(() => {
          this._submitting = false
        })
    }
  }
})
