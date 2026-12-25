const endpoints = require('../../endpoints.js')
const { trimValue, getMaxLengthMessage, findLabel, formatPrice } = require('../format.js')
const { postForm } = require('../../request-form.js')
const { request } = require('../../request.js')
const { encodeForm } = require('../../../utils/form.js')
const { maskAddress, maskContactId, maskPhone } = require('../../../utils/mask.js')
const i18n = require('../../../utils/i18n.js')
const { getSecondhandCategoryOptions } = require('../../../constants/community.js')

var SECONDHAND_NAME_MAX_LENGTH = 25
var SECONDHAND_DESCRIPTION_MAX_LENGTH = 100
var SECONDHAND_LOCATION_MAX_LENGTH = 30
var SECONDHAND_QQ_MAX_LENGTH = 20
var SECONDHAND_PRICE_MAX = 9999.99
var CONTACT_PHONE_MAX_LENGTH = 11

function isValidSecondhandPrice(value) {
  var price = Number(value || 0)
  return Number.isFinite(price) && price > 0 && price <= SECONDHAND_PRICE_MAX
}

module.exports = {
  getFeed: function (options) {
    var config = options || {}
    var start = Number(config.start || 0)
    var keyword = String(config.keyword || '').trim()

    if (keyword) {
      return request({
        url: endpoints.community.secondhand.keyword(encodeURIComponent(keyword), start),
        method: 'GET',
        authRequired: true
      })
    }
    if (typeof config.type === 'number' && config.type >= 0) {
      return request({
        url: endpoints.community.secondhand.type(config.type, start),
        method: 'GET',
        authRequired: true
      })
    }
    return request({
      url: endpoints.community.secondhand.list(start),
      method: 'GET',
      authRequired: true
    })
  },

  getDetail: function (id) {
    return request({
      url: endpoints.community.secondhand.detail(id),
      method: 'GET',
      authRequired: true
    })
  },

  getCenter: async function () {
    const result = { success: true, data: {} }
    result.data.doing = []
    result.data.sold = []
    result.data.off = []
    let start = 0
    do {
      const page = await request({
        url: endpoints.community.secondhand.profile,
        method: 'GET',
        authRequired: true,
        data: { start }
      })
      if (!page || !page.success) {
        return {
          success: false,
          data: null,
          message: (page && page.message) || i18n.t('common.loadFailed')
        }
      }
      const data = page.data || {}
      result.data.doing.push(...(data.doing || []))
      result.data.sold.push(...(data.sold || []))
      result.data.off.push(...(data.off || []))
      if (data.hasMore !== true) break
      if (!Number.isInteger(data.nextStart) || data.nextStart <= start)
        throw new Error('Invalid next page')
      start = data.nextStart
    } while (true)
    return result
  },

  publish: function (payload) {
    return postForm(endpoints.community.secondhand.publish, payload)
  },

  buildListTabs: function () {
    return getSecondhandCategoryOptions()
  },

  normalizeItem: function (item) {
    var rawItem = item || {}
    return {
      id: rawItem.id,
      title: rawItem.name || i18n.t('community.list.unnamedProduct'),
      summary: rawItem.description || '',
      cover:
        rawItem.pictureURL && rawItem.pictureURL.length
          ? rawItem.pictureURL[0]
          : '/image/cover-empty.svg',
      priceText: formatPrice(rawItem.price),
      badgeText: findLabel(
        getSecondhandCategoryOptions(),
        rawItem.type,
        i18n.t('community.list.secondhand')
      ),
      metaText: maskAddress(rawItem.location || ''),
      timeText: rawItem.publishTime || '',
      raw: rawItem
    }
  },

  buildFeedOptions: function (baseOptions, activeTab) {
    var options = Object.assign({}, baseOptions)
    options.type = activeTab && Number(activeTab.value) >= 0 ? Number(activeTab.value) : null
    return options
  },

  filterFeedResults: function (list, activeTab) {
    var categoryValue = activeTab && Number(activeTab.value) >= 0 ? Number(activeTab.value) : -1
    if (categoryValue >= 0) {
      return list.filter(function (item) {
        return item && item.type !== undefined && Number(item.type) === categoryValue
      })
    }
    return list
  },

  buildCenterTabs: function () {
    return [
      { key: 'doing', label: i18n.t('community.center.tabSelling') },
      { key: 'sold', label: i18n.t('community.center.tabSold') },
      { key: 'off', label: i18n.t('community.center.tabOffShelf') }
    ]
  },

  normalizeCenterData: function (payload, normalizeStandardItem) {
    return {
      doing: (payload.doing || []).map(function (item) {
        return normalizeStandardItem(item, {
          id: item.id,
          title: item.name,
          subtitle: item.publishTime,
          summary: maskAddress(item.location),
          cover:
            item.pictureURL && item.pictureURL.length
              ? item.pictureURL[0]
              : '/image/cover-empty.svg',
          priceText: Number(item.price || 0).toFixed(2),
          badgeText: i18n.t('community.center.tabSelling'),
          statusTone: 'jade',
          actions: [
            { id: 'edit', label: i18n.t('community.center.actionEdit') },
            { id: 'state:0', label: i18n.t('community.center.actionOffShelf') },
            { id: 'state:2', label: i18n.t('community.center.actionSold') }
          ]
        })
      }),
      sold: (payload.sold || []).map(function (item) {
        return normalizeStandardItem(item, {
          id: item.id,
          title: item.name,
          subtitle: item.publishTime,
          summary: maskAddress(item.location),
          cover:
            item.pictureURL && item.pictureURL.length
              ? item.pictureURL[0]
              : '/image/cover-empty.svg',
          priceText: Number(item.price || 0).toFixed(2),
          badgeText: i18n.t('community.center.tabSold'),
          statusTone: 'muted',
          actions: [],
          canOpenDetail: false
        })
      }),
      off: (payload.off || []).map(function (item) {
        return normalizeStandardItem(item, {
          id: item.id,
          title: item.name,
          subtitle: item.publishTime,
          summary: maskAddress(item.location),
          cover:
            item.pictureURL && item.pictureURL.length
              ? item.pictureURL[0]
              : '/image/cover-empty.svg',
          priceText: Number(item.price || 0).toFixed(2),
          badgeText: i18n.t('community.center.tabOffShelf'),
          statusTone: 'muted',
          actions: [
            { id: 'edit', label: i18n.t('community.center.actionEdit') },
            { id: 'state:1', label: i18n.t('community.center.actionRelist') }
          ],
          canOpenDetail: false
        })
      })
    }
  },

  showSummaryProfile: true,

  searchable: true,

  validateForm: function (data) {
    var form = data.form || {}
    var isEditMode = data.isEditMode
    var images = data.images || []

    var name = trimValue(form.name)
    var description = trimValue(form.description)
    var location = trimValue(form.location)
    var qq = trimValue(form.qq)
    var phone = trimValue(form.phone)

    if (!name) return i18n.t('community.publish.v.productNameRequired')
    if (
      getMaxLengthMessage(
        name,
        SECONDHAND_NAME_MAX_LENGTH,
        i18n.tReplace('community.publish.v.productNameTooLong', { max: SECONDHAND_NAME_MAX_LENGTH })
      )
    )
      return getMaxLengthMessage(
        name,
        SECONDHAND_NAME_MAX_LENGTH,
        i18n.tReplace('community.publish.v.productNameTooLong', { max: SECONDHAND_NAME_MAX_LENGTH })
      )
    if (!description) return i18n.t('community.publish.v.productDescRequired')
    if (
      getMaxLengthMessage(
        description,
        SECONDHAND_DESCRIPTION_MAX_LENGTH,
        i18n.tReplace('community.publish.v.productDescTooLong', {
          max: SECONDHAND_DESCRIPTION_MAX_LENGTH
        })
      )
    )
      return getMaxLengthMessage(
        description,
        SECONDHAND_DESCRIPTION_MAX_LENGTH,
        i18n.tReplace('community.publish.v.productDescTooLong', {
          max: SECONDHAND_DESCRIPTION_MAX_LENGTH
        })
      )
    if (!isValidSecondhandPrice(form.price)) return i18n.t('community.publish.v.priceInvalid')
    if (!location) return i18n.t('community.publish.v.locationRequired')
    if (
      getMaxLengthMessage(
        location,
        SECONDHAND_LOCATION_MAX_LENGTH,
        i18n.tReplace('community.publish.v.locationTooLong', {
          max: SECONDHAND_LOCATION_MAX_LENGTH
        })
      )
    )
      return getMaxLengthMessage(
        location,
        SECONDHAND_LOCATION_MAX_LENGTH,
        i18n.tReplace('community.publish.v.locationTooLong', {
          max: SECONDHAND_LOCATION_MAX_LENGTH
        })
      )
    if (!qq) return i18n.t('community.publish.v.qqRequired')
    if (
      getMaxLengthMessage(
        qq,
        SECONDHAND_QQ_MAX_LENGTH,
        i18n.tReplace('community.publish.v.qqTooLong', { max: SECONDHAND_QQ_MAX_LENGTH })
      )
    )
      return getMaxLengthMessage(
        qq,
        SECONDHAND_QQ_MAX_LENGTH,
        i18n.tReplace('community.publish.v.qqTooLong', { max: SECONDHAND_QQ_MAX_LENGTH })
      )
    if (
      getMaxLengthMessage(
        phone,
        CONTACT_PHONE_MAX_LENGTH,
        i18n.tReplace('community.publish.v.phoneTooLong', { max: CONTACT_PHONE_MAX_LENGTH })
      )
    )
      return getMaxLengthMessage(
        phone,
        CONTACT_PHONE_MAX_LENGTH,
        i18n.tReplace('community.publish.v.phoneTooLong', { max: CONTACT_PHONE_MAX_LENGTH })
      )
    if (!isEditMode && !images.length) return i18n.t('community.publish.v.imageRequired')
    return ''
  },

  buildPublishPayload: function (data, uploadFiles) {
    var form = data.form || {}
    var isEditMode = data.isEditMode
    var images = data.images || []
    var secondhandTypeOptions = data.secondhandTypeOptions || []
    var secondhandTypeIndex = data.secondhandTypeIndex || 0

    if (isEditMode) {
      return Promise.resolve({
        name: String(form.name || '').trim(),
        description: String(form.description || '').trim(),
        price: Number(form.price || 0),
        location: String(form.location || '').trim(),
        type: secondhandTypeOptions[secondhandTypeIndex].value,
        qq: String(form.qq || '').trim(),
        phone: String(form.phone || '').trim()
      })
    }
    return uploadFiles(images).then(function (imageKeys) {
      return {
        name: String(form.name || '').trim(),
        description: String(form.description || '').trim(),
        price: Number(form.price || 0),
        location: String(form.location || '').trim(),
        type: secondhandTypeOptions[secondhandTypeIndex].value,
        qq: String(form.qq || '').trim(),
        phone: String(form.phone || '').trim(),
        imageKeys: imageKeys
      }
    })
  },

  buildDetailView: function (payload) {
    var item = payload.item || {}
    var profile = payload.profile || {}
    var hasType = item.type !== undefined && item.type !== null && item.type !== ''
    return {
      images: item.pictureURL || [],
      title: item.name || i18n.t('community.detail.productDetail'),
      subtitle: maskAddress(item.location || ''),
      description: item.description || '',
      priceText: Number(item.price || 0).toFixed(2),
      typeLabel: hasType ? findLabel(getSecondhandCategoryOptions().slice(1), item.type, '') : '',
      publishTime: item.publishTime || '',
      sellerName: profile.displayName || i18n.t('community.list.anonStudent'),
      sellerAvatar: profile.avatarURL || '/image/avatar-default.svg',
      authorId: profile.authorId || item.authorId || null,
      qq: item.qq || '',
      qqText: maskContactId(item.qq || ''),
      wechat: '',
      wechatText: '',
      phone: item.phone || '',
      phoneText: maskPhone(item.phone || ''),
      canLike: false
    }
  },

  getComments: function () {
    return Promise.resolve({ success: true, data: [] })
  },

  submitComment: function () {
    return Promise.reject(new Error(i18n.t('community.common.commentUnsupported')))
  },

  toggleLike: function () {
    return Promise.reject(new Error(i18n.t('community.common.likeUnsupported')))
  }
}
