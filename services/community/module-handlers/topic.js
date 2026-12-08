const endpoints = require('../../endpoints.js')
const { trimValue, getMaxLengthMessage } = require('../format.js')
const { postForm } = require('../../request-form.js')
const { request } = require('../../request.js')
const { encodeForm } = require('../../../utils/form.js')
const i18n = require('../../../utils/i18n.js')

var TOPIC_KEYWORD_MAX_LENGTH = 15
var TOPIC_CONTENT_MAX_LENGTH = 250

module.exports = {
  getFeed: function (options) {
    var config = options || {}
    var start = Number(config.start || 0)
    var size = Number(config.size || 10)
    var keyword = String(config.keyword || '').trim()

    return request({
      url: keyword
        ? endpoints.community.topic.keyword(encodeURIComponent(keyword), start, size)
        : endpoints.community.topic.list(start, size),
      method: 'GET',
      authRequired: true
    })
  },

  getDetail: function (id) {
    return request({
      url: endpoints.community.topic.detail(id),
      method: 'GET',
      authRequired: true
    })
  },

  getCenter: function (options) {
    var config = options || {}
    var start = Number(config.start || 0)
    var size = Number(config.size || 10)

    return request({
      url: endpoints.community.topic.profile(start, size),
      method: 'GET',
      authRequired: true
    })
  },

  publish: function (payload) {
    return postForm(endpoints.community.topic.publish, payload)
  },

  buildListTabs: function () {
    return []
  },

  normalizeItem: function (item) {
    var rawItem = item || {}
    return {
      id: rawItem.id,
      title: '#' + (rawItem.topic || i18n.t('community.list.campusTopic')),
      summary: rawItem.content || '',
      cover: rawItem.imageUrls && rawItem.imageUrls.length ? rawItem.imageUrls[0] : '',
      likeCount: Number(rawItem.likeCount || 0),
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
          title: '#' + (item.topic || i18n.t('community.list.campusTopic')),
          subtitle: item.publishTime,
          summary: item.content,
          cover: item.imageUrls && item.imageUrls.length ? item.imageUrls[0] : '',
          actions: []
        })
      })
    }
  },

  showSummaryProfile: false,

  searchable: true,

  imageLimit: 9,

  validateForm: function (data) {
    var form = data.form || {}

    var topic = trimValue(form.topic)
    var content = trimValue(form.content)

    if (!topic) return i18n.t('community.publish.v.topicRequired')
    if (
      getMaxLengthMessage(
        topic,
        TOPIC_KEYWORD_MAX_LENGTH,
        i18n.tReplace('community.publish.v.topicTooLong', { max: TOPIC_KEYWORD_MAX_LENGTH })
      )
    )
      return getMaxLengthMessage(
        topic,
        TOPIC_KEYWORD_MAX_LENGTH,
        i18n.tReplace('community.publish.v.topicTooLong', { max: TOPIC_KEYWORD_MAX_LENGTH })
      )
    if (!content) return i18n.t('community.publish.v.topicContentRequired')
    if (
      getMaxLengthMessage(
        content,
        TOPIC_CONTENT_MAX_LENGTH,
        i18n.tReplace('community.publish.v.topicContentTooLong', { max: TOPIC_CONTENT_MAX_LENGTH })
      )
    )
      return getMaxLengthMessage(
        content,
        TOPIC_CONTENT_MAX_LENGTH,
        i18n.tReplace('community.publish.v.topicContentTooLong', { max: TOPIC_CONTENT_MAX_LENGTH })
      )
    return ''
  },

  buildPublishPayload: function (data, uploadFiles) {
    var form = data.form || {}
    var images = data.images || []

    return uploadFiles(images).then(function (imageKeys) {
      return {
        topic: String(form.topic || '').trim(),
        content: String(form.content || '').trim(),
        imageKeys: imageKeys
      }
    })
  },

  buildDetailView: function (payload) {
    var item = payload || {}
    return {
      title: item.topic ? '#' + item.topic : i18n.t('community.detail.detail'),
      description: item.content || '',
      images: Array.isArray(item.imageUrls) ? item.imageUrls : [],
      publishTime: item.publishTime || '',
      likeCount: Number(item.likeCount || 0),
      liked: !!item.liked,
      authorId: item.authorId || null,
      canLike: true
    }
  },

  getComments: function () {
    return Promise.resolve({ success: true, data: [] })
  },

  submitComment: function () {
    return Promise.reject(new Error(i18n.t('community.common.commentUnsupported')))
  },

  toggleLike: function (id) {
    return request({
      url: endpoints.community.topic.like(id),
      method: 'POST',
      authRequired: true
    })
  }
}
