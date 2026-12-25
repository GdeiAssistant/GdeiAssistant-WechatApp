const endpoints = require('../../endpoints.js')
const { trimValue, getMaxLengthMessage, findLabel } = require('../format.js')
const { postForm } = require('../../request-form.js')
const { request } = require('../../request.js')
const { encodeForm } = require('../../../utils/form.js')
const { maskAddress, maskContactId, maskPhone } = require('../../../utils/mask.js')
const i18n = require('../../../utils/i18n.js')
const {
  getLostFoundModeDictionaryOptions,
  getLostFoundItemDictionaryOptions
} = require('../../../constants/community.js')

var LOST_FOUND_NAME_MAX_LENGTH = 25
var LOST_FOUND_DESCRIPTION_MAX_LENGTH = 100
var LOST_FOUND_LOCATION_MAX_LENGTH = 30
var LOST_FOUND_QQ_MAX_LENGTH = 20
var LOST_FOUND_WECHAT_MAX_LENGTH = 20
var CONTACT_PHONE_MAX_LENGTH = 11

module.exports = {
  getFeed: function (options) {
    var config = options || {}
    var start = Number(config.start || 0)
    var keyword = String(config.keyword || '').trim()

    if (keyword) {
      return postForm(endpoints.community.lostAndFound.search(config.mode || 0, start), {
        keyword: keyword
      })
    }
    return request({
      url:
        Number(config.mode || 0) === 0
          ? endpoints.community.lostAndFound.lost(start)
          : endpoints.community.lostAndFound.found(start),
      method: 'GET',
      authRequired: true
    })
  },

  getDetail: function (id) {
    return request({
      url: endpoints.community.lostAndFound.detail(id),
      method: 'GET',
      authRequired: true
    })
  },

  getCenter: async function () {
    const result = { success: true, data: {} }
    result.data.lost = []
    result.data.found = []
    result.data.didfound = []
    let start = 0
    do {
      const page = await request({
        url: endpoints.community.lostAndFound.profile,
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
      result.data.lost.push(...(data.lost || []))
      result.data.found.push(...(data.found || []))
      result.data.didfound.push(...(data.didfound || []))
      if (data.hasMore !== true) break
      if (!Number.isInteger(data.nextStart) || data.nextStart <= start)
        throw new Error('Invalid next page')
      start = data.nextStart
    } while (true)
    return result
  },

  publish: function (payload) {
    return postForm(endpoints.community.lostAndFound.publish, payload)
  },

  buildListTabs: function () {
    return getLostFoundModeDictionaryOptions()
  },

  buildItemTypeOptions: function () {
    return [{ label: i18n.t('community.list.allItems'), value: -1 }].concat(
      getLostFoundItemDictionaryOptions()
    )
  },

  normalizeItem: function (item) {
    var rawItem = item || {}
    var isLost = Number(rawItem.lostType) === 0
    var isRecovered = Number(rawItem.state) === 1
    return {
      id: rawItem.id,
      title: rawItem.name || i18n.t('community.list.unnamedItem'),
      summary: rawItem.description || '',
      cover:
        rawItem.pictureURL && rawItem.pictureURL.length
          ? rawItem.pictureURL[0]
          : '/image/cover-empty.svg',
      badgeText: isLost ? i18n.t('community.list.lost') : i18n.t('community.list.found'),
      modeLabel: isLost
        ? i18n.t('community.lostFoundMode.lostNotice')
        : i18n.t('community.lostFoundMode.foundNotice'),
      subBadgeText: findLabel(
        getLostFoundItemDictionaryOptions(),
        rawItem.itemType,
        i18n.t('community.category.other')
      ),
      statusTone: isRecovered ? 'muted' : isLost ? 'kapok' : 'jade',
      state: rawItem.state !== undefined && rawItem.state !== null ? Number(rawItem.state) : 0,
      stateLabel: isRecovered ? i18n.t('community.center.tabRecovered') : '',
      metaText: maskAddress(rawItem.location || ''),
      timeText: rawItem.publishTime || '',
      raw: rawItem
    }
  },

  buildFeedOptions: function (baseOptions, activeTab) {
    var options = Object.assign({}, baseOptions)
    options.mode = activeTab ? Number(activeTab.value) : 0
    return options
  },

  filterFeedResults: function (list, activeTab, extraFilters) {
    var itemType =
      extraFilters && extraFilters.itemType !== undefined && extraFilters.itemType !== null
        ? Number(extraFilters.itemType)
        : -1
    if (itemType >= 0) {
      return list.filter(function (item) {
        return item && item.itemType !== undefined && Number(item.itemType) === itemType
      })
    }
    return list
  },

  buildCenterTabs: function () {
    return [
      { key: 'lost', label: i18n.t('community.center.tabLost') },
      { key: 'found', label: i18n.t('community.center.tabFound') },
      { key: 'didfound', label: i18n.t('community.center.tabRecovered') }
    ]
  },

  normalizeCenterData: function (payload, normalizeStandardItem) {
    return {
      lost: (payload.lost || []).map(function (item) {
        return normalizeStandardItem(item, {
          id: item.id,
          title: item.name,
          subtitle: item.publishTime,
          summary: maskAddress(item.location),
          cover:
            item.pictureURL && item.pictureURL.length
              ? item.pictureURL[0]
              : '/image/cover-empty.svg',
          badgeText: i18n.t('community.lostFoundMode.lostNotice'),
          statusTone: 'kapok',
          actions: [
            { id: 'edit', label: i18n.t('community.center.actionEdit') },
            { id: 'didfound', label: i18n.t('community.center.actionConfirmFound') }
          ]
        })
      }),
      found: (payload.found || []).map(function (item) {
        return normalizeStandardItem(item, {
          id: item.id,
          title: item.name,
          subtitle: item.publishTime,
          summary: maskAddress(item.location),
          cover:
            item.pictureURL && item.pictureURL.length
              ? item.pictureURL[0]
              : '/image/cover-empty.svg',
          badgeText: i18n.t('community.lostFoundMode.foundNotice'),
          statusTone: 'jade',
          actions: [
            { id: 'edit', label: i18n.t('community.center.actionEdit') },
            { id: 'didfound', label: i18n.t('community.center.actionConfirmFound') }
          ]
        })
      }),
      didfound: (payload.didfound || []).map(function (item) {
        return normalizeStandardItem(item, {
          id: item.id,
          title: item.name,
          subtitle: item.publishTime,
          summary: maskAddress(item.location),
          cover:
            item.pictureURL && item.pictureURL.length
              ? item.pictureURL[0]
              : '/image/cover-empty.svg',
          badgeText: i18n.t('community.center.tabRecovered'),
          statusTone: 'muted',
          actions: [],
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
    var wechat = trimValue(form.wechat)
    var phone = trimValue(form.phone)

    var lengthChecks = [
      {
        value: name,
        requiredKey: 'community.publish.v.itemNameRequired',
        max: LOST_FOUND_NAME_MAX_LENGTH,
        tooLongKey: 'community.publish.v.itemNameTooLong'
      },
      {
        value: description,
        requiredKey: 'community.publish.v.itemDescRequired',
        max: LOST_FOUND_DESCRIPTION_MAX_LENGTH,
        tooLongKey: 'community.publish.v.itemDescTooLong'
      },
      {
        value: location,
        requiredKey: 'community.publish.v.locationRequired2',
        max: LOST_FOUND_LOCATION_MAX_LENGTH,
        tooLongKey: 'community.publish.v.locationTooLong2'
      },
      {
        value: qq,
        max: LOST_FOUND_QQ_MAX_LENGTH,
        tooLongKey: 'community.publish.v.qqTooLong2'
      },
      {
        value: wechat,
        max: LOST_FOUND_WECHAT_MAX_LENGTH,
        tooLongKey: 'community.publish.v.wechatTooLong'
      },
      {
        value: phone,
        max: CONTACT_PHONE_MAX_LENGTH,
        tooLongKey: 'community.publish.v.phoneTooLong2'
      }
    ]
    for (var i = 0; i < lengthChecks.length; i += 1) {
      var check = lengthChecks[i]
      if (check.requiredKey && !check.value) {
        return i18n.t(check.requiredKey)
      }
      var maxMessage = getMaxLengthMessage(
        check.value,
        check.max,
        i18n.tReplace(check.tooLongKey, { max: check.max })
      )
      if (maxMessage) {
        return maxMessage
      }
    }
    if (!qq && !wechat && !phone) {
      return i18n.t('community.publish.v.contactRequired')
    }
    if (!isEditMode && !images.length) return i18n.t('community.publish.v.imageRequired')
    return ''
  },

  buildPublishPayload: function (data, uploadFiles) {
    var form = data.form || {}
    var isEditMode = data.isEditMode
    var images = data.images || []
    var lostFoundModeOptions = data.lostFoundModeOptions || []
    var lostFoundModeIndex = data.lostFoundModeIndex || 0
    var lostFoundItemOptions = data.lostFoundItemOptions || []
    var lostFoundItemIndex = data.lostFoundItemIndex || 0

    if (isEditMode) {
      return Promise.resolve({
        name: String(form.name || '').trim(),
        description: String(form.description || '').trim(),
        location: String(form.location || '').trim(),
        lostType: lostFoundModeOptions[lostFoundModeIndex].value,
        itemType: lostFoundItemOptions[lostFoundItemIndex].value,
        qq: String(form.qq || '').trim(),
        wechat: String(form.wechat || '').trim(),
        phone: String(form.phone || '').trim()
      })
    }
    return uploadFiles(images).then(function (imageKeys) {
      return {
        name: String(form.name || '').trim(),
        description: String(form.description || '').trim(),
        location: String(form.location || '').trim(),
        lostType: lostFoundModeOptions[lostFoundModeIndex].value,
        itemType: lostFoundItemOptions[lostFoundItemIndex].value,
        qq: String(form.qq || '').trim(),
        wechat: String(form.wechat || '').trim(),
        phone: String(form.phone || '').trim(),
        imageKeys: imageKeys
      }
    })
  },

  buildDetailView: function (payload) {
    var item = payload.item || {}
    var profile = payload.profile || {}
    var isLost = Number(item.lostType) === 0
    var isRecovered = Number(item.state) === 1
    var locationLabel = isLost
      ? i18n.t('community.detail.lostLocation')
      : i18n.t('community.detail.foundLocation')
    return {
      images: item.pictureURL || [],
      title: item.name || i18n.t('community.detail.lostDetail'),
      subtitle:
        locationLabel +
        '\uff1a' +
        (maskAddress(item.location || '') || i18n.t('community.detail.notFilled')),
      description: item.description || '',
      publishTime: item.publishTime || '',
      sellerName: profile.nickname || profile.username || i18n.t('community.list.anonStudent'),
      sellerAvatar: profile.avatarURL || '/image/avatar-default.svg',
      authorId: profile.authorId || payload.authorId || null,
      qq: item.qq || '',
      qqText: maskContactId(item.qq || ''),
      wechat: item.wechat || '',
      wechatText: maskContactId(item.wechat || ''),
      phone: item.phone || '',
      phoneText: maskPhone(item.phone || ''),
      typeLabel: findLabel(
        getLostFoundItemDictionaryOptions(),
        item.itemType,
        i18n.t('community.category.other')
      ),
      badgeText: isLost
        ? i18n.t('community.lostFoundMode.lostNotice')
        : i18n.t('community.lostFoundMode.foundNotice'),
      statusTone: isRecovered ? 'muted' : isLost ? 'kapok' : 'jade',
      stateLabel: isRecovered ? i18n.t('community.center.tabRecovered') : '',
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
