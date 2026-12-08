const endpoints = require('../../endpoints.js')
const { requestForm, postForm } = require('../../request-form.js')
const { request } = require('../../request.js')
const { encodeForm } = require('../../../utils/form.js')
const i18n = require('../../../utils/i18n.js')

function formatSecretPublishText(publishTime, timer) {
  const baseText = String(publishTime || '').trim()
  if (Number(timer) === 1) {
    var autoDeleteText = i18n.t('community.list.autoDelete24h')
    return baseText ? baseText + ' \u00b7 ' + autoDeleteText : autoDeleteText
  }
  return baseText
}

module.exports = {
  getFeed: function (options) {
    var config = options || {}
    var start = Number(config.start || 0)
    var size = Number(config.size || 10)

    return request({
      url: endpoints.community.secret.list(start, size),
      method: 'GET',
      authRequired: true
    })
  },

  getDetail: function (id) {
    return request({
      url: endpoints.community.secret.detail(id),
      method: 'GET',
      authRequired: true
    })
  },

  getCenter: function (options) {
    var config = options || {}
    var start = Number(config.start || 0)
    var size = Number(config.size || 20)

    return request({
      url: endpoints.community.secret.profilePaged(start, size),
      method: 'GET',
      authRequired: true
    })
  },

  publish: function (payload) {
    return postForm(endpoints.community.secret.publish, payload)
  },

  buildListTabs: function () {
    return []
  },

  normalizeItem: function (item) {
    var rawItem = item || {}
    return {
      id: rawItem.id,
      title:
        Number(rawItem.type) === 1
          ? i18n.t('community.list.voiceSecret')
          : i18n.t('community.list.anonSecret'),
      summary:
        Number(rawItem.type) === 1
          ? i18n.t('community.list.tapVoiceSecret')
          : rawItem.content || '',
      likeCount: Number(rawItem.likeCount || 0),
      commentCount: Number(rawItem.commentCount || 0),
      timeText: formatSecretPublishText(rawItem.publishTime, rawItem.timer),
      raw: rawItem
    }
  },

  buildFeedOptions: function (baseOptions) {
    return Object.assign({}, baseOptions)
  },

  buildCenterTabs: function () {
    return []
  },

  normalizeCenterData: function (payload, normalizeStandardItem) {
    return {
      default: (payload || []).map(function (item) {
        return normalizeStandardItem(item, {
          id: item.id,
          title:
            Number(item.type) === 1
              ? i18n.t('community.center.voiceSecret')
              : i18n.t('community.center.textSecret'),
          subtitle: formatSecretPublishText(item.publishTime, item.timer),
          summary: Number(item.type) === 1 ? i18n.t('community.center.tapPlayVoice') : item.content,
          actions: []
        })
      })
    }
  },

  showSummaryProfile: false,

  searchable: false,

  validateForm: function () {
    return i18n.t('community.publish.v.moduleNotSupported')
  },

  buildPublishPayload: function () {
    return Promise.reject(new Error(i18n.t('community.publish.v.moduleNotSupported')))
  },

  buildDetailView: function (payload) {
    var item = payload || {}
    var isVoice = Number(item.type) === 1
    return {
      type: Number(item.type || 0),
      theme: Number(item.theme || 1),
      timer: Number(item.timer || 0),
      title: isVoice ? i18n.t('community.list.voiceSecret') : i18n.t('community.list.anonSecret'),
      badgeText: isVoice
        ? i18n.t('community.center.voiceSecret')
        : i18n.t('community.center.textSecret'),
      description: isVoice ? i18n.t('community.detail.voiceSecretDesc') : item.content || '',
      publishTime: formatSecretPublishText(item.publishTime, item.timer),
      voiceURL: item.voiceURL || '',
      liked: Boolean(Number(item.liked)),
      likeCount: Number(item.likeCount || 0),
      commentCount: Number(item.commentCount || 0),
      canLike: true
    }
  },

  getComments: function (id) {
    return request({
      url: endpoints.community.secret.comments(id),
      method: 'GET',
      authRequired: true
    })
  },

  submitComment: function (id, comment) {
    return requestForm({
      url: endpoints.community.secret.comment(id),
      method: 'POST',
      authRequired: true,
      data: encodeForm({ comment: comment })
    })
  },

  toggleLike: function (id, value) {
    return requestForm({
      url: endpoints.community.secret.like(id),
      method: 'POST',
      authRequired: true,
      data: encodeForm({ like: value ? 1 : 0 })
    })
  }
}
