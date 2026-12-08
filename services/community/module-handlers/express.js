const endpoints = require('../../endpoints.js')
const { findLabel } = require('../format.js')
const { requestForm, postForm } = require('../../request-form.js')
const { request } = require('../../request.js')
const { encodeForm } = require('../../../utils/form.js')
const { getExpressGenderOptions } = require('../../../constants/community.js')
const i18n = require('../../../utils/i18n.js')

module.exports = {
  getFeed: function (options) {
    var config = options || {}
    var start = Number(config.start || 0)
    var size = Number(config.size || 10)
    var keyword = String(config.keyword || '').trim()

    return request({
      url: keyword
        ? endpoints.community.express.keyword(encodeURIComponent(keyword), start, size)
        : endpoints.community.express.list(start, size),
      method: 'GET',
      authRequired: true
    })
  },

  getDetail: function (id) {
    return request({
      url: endpoints.community.express.detail(id),
      method: 'GET',
      authRequired: true
    })
  },

  getCenter: function (options) {
    var config = options || {}
    var start = Number(config.start || 0)
    var size = Number(config.size || 10)

    return request({
      url: endpoints.community.express.profile(start, size),
      method: 'GET',
      authRequired: true
    })
  },

  publish: function (payload) {
    return postForm(endpoints.community.express.publish, payload)
  },

  buildListTabs: function () {
    return []
  },

  normalizeItem: function (item) {
    var rawItem = item || {}
    return {
      id: rawItem.id,
      title:
        (rawItem.nickname || i18n.t('community.list.anonStudent')) +
        ' -> ' +
        (rawItem.name || 'TA'),
      summary: rawItem.content || '',
      likeCount: Number(rawItem.likeCount || 0),
      commentCount: Number(rawItem.commentCount || 0),
      timeText: rawItem.publishTime || '',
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
            (item.nickname || i18n.t('community.list.anonStudent')) + ' -> ' + (item.name || 'TA'),
          subtitle: item.publishTime,
          summary: item.content,
          actions: []
        })
      })
    }
  },

  showSummaryProfile: false,

  searchable: true,

  validateForm: function () {
    return i18n.t('community.publish.v.moduleNotSupported')
  },

  buildPublishPayload: function () {
    return Promise.reject(new Error(i18n.t('community.publish.v.moduleNotSupported')))
  },

  buildDetailView: function (payload) {
    var item = payload || {}
    var genderOptions = getExpressGenderOptions()
    var selfGenderText =
      item.selfGender !== undefined && item.selfGender !== null
        ? findLabel(genderOptions, item.selfGender, '')
        : ''
    var personGenderText =
      item.personGender !== undefined && item.personGender !== null
        ? findLabel(genderOptions, item.personGender, '')
        : ''
    var subtitle =
      selfGenderText && personGenderText
        ? selfGenderText + ' -> ' + personGenderText
        : selfGenderText || personGenderText
    return {
      title: (item.nickname || i18n.t('community.list.anonStudent')) + ' -> ' + (item.name || 'TA'),
      subtitle: subtitle,
      description: item.content || '',
      publishTime: item.publishTime || '',
      likeCount: Number(item.likeCount || 0),
      commentCount: Number(item.commentCount || 0),
      liked: !!item.liked,
      canLike: true,
      canGuess: !!item.canGuess,
      guessCount: Number(item.guessSum || 0),
      correctCount: Number(item.guessCount || 0)
    }
  },

  getComments: function (id) {
    return request({
      url: endpoints.community.express.comments(id),
      method: 'GET',
      authRequired: true
    })
  },

  submitComment: function (id, comment) {
    return requestForm({
      url: endpoints.community.express.comment(id),
      method: 'POST',
      authRequired: true,
      data: encodeForm({ comment: comment })
    })
  },

  toggleLike: function (id) {
    return request({
      url: endpoints.community.express.like(id),
      method: 'POST',
      authRequired: true
    })
  }
}
