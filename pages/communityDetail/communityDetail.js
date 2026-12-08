const {
  normalizeCommunityModuleId,
  getCommunityModule,
  getCommunityPageTitle
} = require('../../constants/community.js')
const { fetchProfileOptions } = require('../../constants/profile.js')
const communityApi = require('../../services/apis/community.js')
const socialAvatar = require('../../services/social-avatar.js')
const { getModuleHandler } = require('../../services/community/registry.js')
const pageUtils = require('../../utils/page.js')
const { createSubmitGuard } = require('../../utils/debounce.js')
const i18n = require('../../utils/i18n.js')
var themeUtil = require('../../utils/theme')

const commentGuard = createSubmitGuard()
const guessGuard = createSubmitGuard()
const pickGuard = createSubmitGuard()

let secretVoicePlayer = null

const COMMENT_MAX_LENGTH = 50
const EXPRESS_GUESS_MAX_LENGTH = 10
const DATING_PICK_MAX_LENGTH = 50

function isSocialModule(moduleId) {
  return ['topic', 'express', 'secret', 'dating', 'photograph'].indexOf(moduleId) !== -1
}

function formatExpressGuessHint(detail) {
  return i18n.tReplace('community.detail.guessHint', {
    guessCount: Number((detail && detail.guessCount) || 0),
    correctCount: Number((detail && detail.correctCount) || 0)
  })
}

function buildDetail(moduleId, payload) {
  var handler = getModuleHandler(moduleId)
  if (handler && handler.buildDetailView) {
    return handler.buildDetailView(payload)
  }
  return {
    title: i18n.t('community.detail.detail'),
    description: ''
  }
}

Page({
  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
  },
  data: {
    themeClass: '',
    moduleId: '',
    moduleConfig: null,
    detailId: '',
    detail: null,
    imageSwiperIndex: 0,
    comments: [],
    commentsLoading: false,
    commentsLoadFailed: false,
    commentsErrorText: '',
    guessHintText: '',
    loading: true,
    loadFailed: false,
    loadErrorText: '',
    errorMessage: null,
    commentInput: '',
    guessInput: '',
    pickInput: '',
    playingVoice: false,
    t: {}
  },

  refreshI18n: function () {
    var moduleConfig = this.data.moduleId
      ? getCommunityModule(this.data.moduleId)
      : this.data.moduleConfig

    var tData = {
      loading: i18n.t('community.list.loading'),
      publishTime: i18n.t('community.detail.publishTime'),
      contactInfo: i18n.t('community.detail.contactInfo'),
      copy: i18n.t('community.detail.copy'),
      call: i18n.t('community.detail.call'),
      publisher: i18n.t('community.detail.publisher'),
      secretInteraction: i18n.t('community.detail.secretInteraction'),
      playVoice: i18n.t('community.detail.playVoice'),
      stopVoice: i18n.t('community.detail.stopVoice'),
      cancelLike: i18n.t('community.detail.cancelLike'),
      like: i18n.t('community.list.like'),
      liked: i18n.t('community.detail.liked'),
      comment: i18n.t('community.list.comment'),
      interactionData: i18n.t('community.detail.interactionData'),
      guessPlaceholder: i18n.t('community.detail.guessPlaceholder'),
      submitBtn: i18n.t('common.submit'),
      guessHint: i18n.t('community.detail.guessHint'),
      taskInfo: i18n.t('community.detail.taskInfo'),
      myRole: i18n.t('community.detail.myRole'),
      pickupPoint: i18n.t('community.detail.pickupPoint'),
      deliveryAddr: i18n.t('community.detail.deliveryAddr'),
      pickupCode: i18n.t('community.detail.pickupCode'),
      contactPhone: i18n.t('community.detail.contactPhone'),
      errandFee: i18n.t('community.detail.errandFee'),
      remarksLabel: i18n.t('community.detail.remarksLabel'),
      acceptOrder: i18n.t('community.detail.acceptOrder'),
      confirmComplete: i18n.t('community.detail.confirmComplete'),
      hometown: i18n.t('community.detail.hometown'),
      contactNotVisible: i18n.t('community.detail.contactNotVisible'),
      pickPlaceholder: i18n.t('community.detail.pickPlaceholder'),
      sendPick: i18n.t('community.detail.sendPick'),
      commentSection: i18n.t('community.detail.commentSection'),
      postComment: i18n.t('community.detail.postComment'),
      commentPlaceholder: i18n.t('community.detail.commentPlaceholder'),
      submitComment: i18n.t('community.detail.submitComment'),
      contactQQ: i18n.t('community.center.contactQQ'),
      contactWechat: i18n.t('community.center.contactWechat'),
      contactMaskedHint: i18n.t('community.detail.contactMaskedHint'),
      share: i18n.t('community.detail.share'),
      copyContact: i18n.t('community.detail.copyContact'),
      copiedToast: i18n.t('community.detail.copiedToast'),
      loadFailedTitle: i18n.t('community.detail.loadFailedTitle'),
      loadFailedHint: i18n.t('community.list.loadFailedHint'),
      retry: i18n.t('community.list.retry'),
      noComments: i18n.t('community.detail.noComments'),
      commentsLoadFailed: i18n.t('community.detail.commentsLoadFailed'),
      authorProfile: i18n.t('social.entry.authorProfile')
    }

    this.setData({
      moduleConfig: moduleConfig,
      t: tData
    })

    if (this.data.moduleId === 'delivery' && this.data.detail && this._detailPayload) {
      const localizedDetail = buildDetail('delivery', this._detailPayload)
      this.setData({
        detail: Object.assign({}, this.data.detail, {
          title: localizedDetail.title,
          badgeText: localizedDetail.badgeText,
          statusTone: localizedDetail.statusTone,
          userRoleTitle: localizedDetail.userRoleTitle,
          statusDescription: localizedDetail.statusDescription,
          sensitiveHint: localizedDetail.sensitiveHint
        })
      })
    } else if (
      (this.data.moduleId === 'marketplace' || this.data.moduleId === 'lostandfound') &&
      this.data.detail &&
      this._detailPayload
    ) {
      const localizedDetail = buildDetail(this.data.moduleId, this._detailPayload)
      this.setData({
        detail: Object.assign({}, localizedDetail, {
          sellerAvatar: this.data.detail.sellerAvatar || localizedDetail.sellerAvatar
        })
      })
    } else if (isSocialModule(this.data.moduleId) && this.data.detail && this._detailPayload) {
      const localizedDetail = buildDetail(this.data.moduleId, this._detailPayload)
      const current = this.data.detail
      const mergedDetail = Object.assign({}, localizedDetail, {
        liked: current.liked !== undefined ? current.liked : localizedDetail.liked,
        likeCount: current.likeCount !== undefined ? current.likeCount : localizedDetail.likeCount,
        commentCount:
          current.commentCount !== undefined ? current.commentCount : localizedDetail.commentCount,
        guessCount:
          current.guessCount !== undefined ? current.guessCount : localizedDetail.guessCount,
        correctCount:
          current.correctCount !== undefined ? current.correctCount : localizedDetail.correctCount
      })
      this.setData({
        detail: mergedDetail,
        guessHintText: formatExpressGuessHint(mergedDetail)
      })
    }

    if (moduleConfig && this.data.moduleId) {
      wx.setNavigationBarTitle({
        title: getCommunityPageTitle(this.data.moduleId, 'detail', moduleConfig.title)
      })
    }
  },

  loadComments: function () {
    if (['secret', 'express', 'photograph'].indexOf(this.data.moduleId) === -1) {
      return Promise.resolve()
    }

    const commentsRequestId = (this._commentsRequestSeq || 0) + 1
    this._commentsRequestSeq = commentsRequestId
    this.setData({
      commentsLoading: true,
      commentsLoadFailed: false,
      commentsErrorText: ''
    })

    var request
    try {
      request = Promise.resolve(communityApi.getComments(this.data.moduleId, this.data.detailId))
    } catch (syncError) {
      request = Promise.reject(syncError)
    }

    return request
      .then((result) => {
        if (commentsRequestId !== this._commentsRequestSeq) {
          return
        }
        if (result && result.success) {
          const normalizedComments = (Array.isArray(result.data) ? result.data : []).map(
            function (item, index) {
              return Object.assign(
                {
                  id: item.id || item.commentId || 'comment_' + index,
                  nickname: item.nickname || i18n.t('community.list.anonStudent'),
                  comment: item.comment || '',
                  publishTime: item.publishTime || item.createTime || ''
                },
                item
              )
            }
          )
          this.setData({
            comments: normalizedComments,
            commentsLoading: false,
            commentsLoadFailed: false,
            commentsErrorText: ''
          })
          return
        }
        const message = (result && result.message) || i18n.t('community.detail.commentsLoadFailed')
        this.setData({
          commentsLoading: false,
          commentsLoadFailed: true,
          commentsErrorText: message
        })
        pageUtils.showTopTips(this, message)
      })
      .catch((error) => {
        if (commentsRequestId !== this._commentsRequestSeq) {
          return
        }
        const message = (error && error.message) || i18n.t('community.detail.commentsLoadFailed')
        this.setData({
          commentsLoading: false,
          commentsLoadFailed: true,
          commentsErrorText: message
        })
        pageUtils.showTopTips(this, message)
      })
  },

  retryComments: function () {
    return this.loadComments()
  },

  loadDetail: function () {
    const requestId = (this._detailRequestSeq || 0) + 1
    this._detailRequestSeq = requestId
    this._commentsRequestSeq = (this._commentsRequestSeq || 0) + 1

    this.setData({
      loading: true,
      loadFailed: false,
      loadErrorText: '',
      commentsLoading: false,
      commentsLoadFailed: false,
      commentsErrorText: '',
      errorMessage: null
    })
    if (typeof wx.showNavigationBarLoading === 'function') {
      wx.showNavigationBarLoading()
    }

    let detailRendered = false
    let detailPromise
    try {
      detailPromise = Promise.resolve(
        communityApi.getDetail(this.data.moduleId, this.data.detailId)
      )
    } catch (syncError) {
      detailPromise = Promise.reject(syncError)
    }

    return detailPromise
      .then(async (result) => {
        if (requestId !== this._detailRequestSeq) {
          return
        }
        if (!result || !result.success) {
          if (typeof wx.hideNavigationBarLoading === 'function') {
            wx.hideNavigationBarLoading()
          }
          const message = (result && result.message) || i18n.t('common.loadFailed')
          this.setData({
            loading: false,
            loadFailed: true,
            loadErrorText: message
          })
          pageUtils.showTopTips(this, message)
          return
        }

        var payload = result.data || {}
        var detail = buildDetail(this.data.moduleId, payload)
        if (detail.authorId && detail.sellerAvatar) {
          detail.sellerAvatar = await socialAvatar.resolve(detail.sellerAvatar)
        }
        if (requestId !== this._detailRequestSeq) {
          return
        }
        if (typeof wx.hideNavigationBarLoading === 'function') {
          wx.hideNavigationBarLoading()
        }
        this._detailPayload = payload
        detailRendered = true
        var commentsHandler = getModuleHandler(this.data.moduleId)
        this.setData({
          commentsLoading:
            ['secret', 'express', 'photograph'].indexOf(this.data.moduleId) !== -1 &&
            !(commentsHandler && commentsHandler.commentsInDetail),
          detail: detail,
          guessHintText: formatExpressGuessHint(detail),
          imageSwiperIndex: 0,
          loading: false,
          loadFailed: false,
          loadErrorText: '',
          errorMessage: null
        })

        // If the handler declares commentsInDetail, extract comments from the
        // detail payload instead of making a separate getComments() request.
        var handler = getModuleHandler(this.data.moduleId)
        if (handler && handler.commentsInDetail) {
          var embeddedComments = payload.photographCommentList || payload.commentList || []
          var normalizedComments = (Array.isArray(embeddedComments) ? embeddedComments : []).map(
            function (item, index) {
              return Object.assign(
                {
                  id: item.id || item.commentId || 'comment_' + index,
                  nickname: item.nickname || i18n.t('community.list.anonStudent'),
                  comment: item.comment || '',
                  publishTime: item.publishTime || item.createTime || ''
                },
                item
              )
            }
          )
          this.setData({ comments: normalizedComments })
          return
        }

        return this.loadComments()
      })
      .catch((error) => {
        if (detailRendered) {
          // Detail is already on screen; a later failure must not hide it, only show a tip.
          if (requestId === this._detailRequestSeq && error && error.message) {
            pageUtils.showTopTips(this, error.message)
          }
          return
        }
        if (requestId !== this._detailRequestSeq) {
          return
        }
        if (typeof wx.hideNavigationBarLoading === 'function') {
          wx.hideNavigationBarLoading()
        }
        const message = (error && error.message) || i18n.t('common.loadFailed')
        this.setData({
          loading: false,
          loadFailed: true,
          loadErrorText: message
        })
        pageUtils.showTopTips(this, message)
      })
  },

  retryLoad: function () {
    return this.loadDetail()
  },

  handleImageSwiperChange: function (event) {
    const current = Number((event && event.detail && event.detail.current) || 0)
    this.setData({
      imageSwiperIndex: Number.isNaN(current) ? 0 : current
    })
  },

  ensureProfileOptions: function () {
    if (this.data.moduleId !== 'marketplace' && this.data.moduleId !== 'lostandfound') {
      return Promise.resolve()
    }

    return fetchProfileOptions().catch(function () {
      return null
    })
  },

  setFieldValue: function (event) {
    const field = event.currentTarget.dataset.field
    this.setData({
      [field]: event.detail.value
    })
  },

  previewImages: function (event) {
    const index = Number(event.currentTarget.dataset.index || 0)
    const images = this.data.detail && this.data.detail.images ? this.data.detail.images : []
    if (!images.length) {
      return
    }
    wx.previewImage({
      current: images[index] || images[0],
      urls: images
    })
  },

  openAuthorProfile: function (event) {
    // Anonymous treehole/express must not expose identity entry points.
    if (this.data.moduleId === 'secret' || this.data.moduleId === 'express') {
      return
    }
    const authorId = event.currentTarget.dataset.authorId
    if (!authorId) {
      return
    }
    wx.navigateTo({
      url: '/subpackages/social/userProfile/userProfile?id=' + encodeURIComponent(authorId)
    })
  },

  copyValue: function (event) {
    const value = String(event.currentTarget.dataset.value || '').trim()
    if (!value) {
      return
    }
    const toastTitle =
      (this.data.t && this.data.t.copiedToast) || i18n.t('community.detail.copiedToast')
    wx.setClipboardData({
      data: value,
      success: function () {
        if (typeof wx.showToast === 'function') {
          wx.showToast({
            title: toastTitle,
            icon: 'success'
          })
        }
      }
    })
  },

  callPhone: function () {
    const phone = this.data.detail && this.data.detail.phone ? this.data.detail.phone : ''
    if (!phone) {
      return
    }
    wx.makePhoneCall({
      phoneNumber: phone
    })
  },

  toggleLike: function () {
    if (!this.data.detail || !this.data.detail.canLike) {
      return
    }

    const nextValue = this.data.moduleId === 'secret' ? !this.data.detail.liked : true
    if (this.data.moduleId !== 'secret' && this.data.detail.liked) {
      return
    }
    if (this._likeInFlight) {
      return
    }
    this._likeInFlight = true

    return communityApi
      .toggleLike(this.data.moduleId, this.data.detailId, nextValue)
      .then((result) => {
        if (!result.success) {
          pageUtils.showTopTips(this, result.message || i18n.t('community.common.operationFailed'))
          return
        }

        const currentDetail = Object.assign({}, this.data.detail)
        if (this.data.moduleId === 'secret') {
          currentDetail.liked = nextValue
          currentDetail.likeCount = Math.max(
            0,
            Number(currentDetail.likeCount || 0) + (nextValue ? 1 : -1)
          )
        } else {
          currentDetail.liked = true
          currentDetail.likeCount = Number(currentDetail.likeCount || 0) + 1
        }
        this.setData({
          detail: currentDetail
        })
      })
      .catch((error) => {
        pageUtils.showTopTips(this, error.message)
      })
      .then(() => {
        this._likeInFlight = false
      })
  },

  submitComment: function () {
    if (!commentGuard.acquire()) return

    const comment = String(this.data.commentInput || '').trim()
    if (!comment) {
      pageUtils.showTopTips(this, i18n.t('community.detail.commentEmpty'))
      commentGuard.release()
      return
    }
    if (comment.length > COMMENT_MAX_LENGTH) {
      pageUtils.showTopTips(
        this,
        i18n.tReplace('community.detail.commentTooLong', { max: COMMENT_MAX_LENGTH })
      )
      commentGuard.release()
      return
    }

    communityApi
      .submitComment(this.data.moduleId, this.data.detailId, comment)
      .then((result) => {
        if (!result.success) {
          pageUtils.showTopTips(this, result.message || i18n.t('community.detail.commentFailed'))
          return
        }

        this.setData({
          commentInput: ''
        })

        const currentDetail = Object.assign({}, this.data.detail || {})
        currentDetail.commentCount = Number(currentDetail.commentCount || 0) + 1
        this.setData({
          detail: currentDetail
        })
        this.loadComments()
      })
      .catch((error) => {
        pageUtils.showTopTips(this, error.message)
      })
      .finally(function () {
        commentGuard.release()
      })
  },

  submitGuess: function () {
    if (!guessGuard.acquire()) return

    const guessedName = String(this.data.guessInput || '').trim()
    if (!guessedName) {
      pageUtils.showTopTips(this, i18n.t('community.detail.guessEmpty'))
      guessGuard.release()
      return
    }
    if (guessedName.length > EXPRESS_GUESS_MAX_LENGTH) {
      pageUtils.showTopTips(
        this,
        i18n.tReplace('community.detail.guessTooLong', { max: EXPRESS_GUESS_MAX_LENGTH })
      )
      guessGuard.release()
      return
    }

    communityApi
      .guessExpress(this.data.detailId, guessedName)
      .then((result) => {
        if (!result.success) {
          pageUtils.showTopTips(this, result.message || i18n.t('community.detail.submitFailed'))
          return
        }

        const currentDetail = Object.assign({}, this.data.detail || {})
        currentDetail.guessCount = Number(currentDetail.guessCount || 0) + 1
        if (result.data === true) {
          currentDetail.correctCount = Number(currentDetail.correctCount || 0) + 1
          wx.showToast({
            title: i18n.t('community.detail.guessCorrect'),
            icon: 'success'
          })
        } else {
          wx.showToast({
            title: i18n.t('community.detail.guessWrong'),
            icon: 'none'
          })
        }
        this.setData({
          guessInput: '',
          detail: currentDetail,
          guessHintText: formatExpressGuessHint(currentDetail)
        })
      })
      .catch((error) => {
        pageUtils.showTopTips(this, error.message)
      })
      .finally(function () {
        guessGuard.release()
      })
  },

  acceptDelivery: function () {
    communityApi
      .acceptDeliveryOrder(this.data.detailId)
      .then((result) => {
        if (!result.success) {
          pageUtils.showTopTips(this, result.message || i18n.t('community.detail.acceptFailed'))
          return
        }
        wx.showToast({
          title: i18n.t('community.detail.acceptSuccess'),
          icon: 'success'
        })
        // 延时刷新，避免 toast 遮挡刷新后的新状态
        setTimeout(() => this.loadDetail(), 1600)
      })
      .catch((error) => {
        pageUtils.showTopTips(this, error.message)
      })
  },

  finishDelivery: function () {
    const tradeId = this.data.detail && this.data.detail.tradeId ? this.data.detail.tradeId : null
    if (!tradeId) {
      return
    }
    communityApi
      .finishDeliveryTrade(tradeId)
      .then((result) => {
        if (!result.success) {
          pageUtils.showTopTips(this, result.message || i18n.t('community.detail.confirmFailed'))
          return
        }
        wx.showToast({
          title: i18n.t('community.detail.confirmSuccess'),
          icon: 'success'
        })
        // 延时刷新，避免 toast 遮挡刷新后的新状态
        setTimeout(() => this.loadDetail(), 1600)
      })
      .catch((error) => {
        pageUtils.showTopTips(this, error.message)
      })
  },

  submitPick: function () {
    if (!pickGuard.acquire()) return

    const content = String(this.data.pickInput || '').trim()
    if (!content) {
      pageUtils.showTopTips(this, i18n.t('community.detail.pickEmpty'))
      pickGuard.release()
      return
    }
    if (content.length > DATING_PICK_MAX_LENGTH) {
      pageUtils.showTopTips(
        this,
        i18n.tReplace('community.detail.pickTooLong', { max: DATING_PICK_MAX_LENGTH })
      )
      pickGuard.release()
      return
    }

    communityApi
      .submitDatingPick(this.data.detailId, content)
      .then((result) => {
        if (!result.success) {
          pageUtils.showTopTips(this, result.message || i18n.t('community.detail.sendFailed'))
          return
        }
        wx.showToast({
          title: i18n.t('community.detail.sendSuccess'),
          icon: 'success'
        })
        this.setData({
          pickInput: ''
        })
        this.loadDetail()
      })
      .catch((error) => {
        pageUtils.showTopTips(this, error.message)
      })
      .finally(function () {
        pickGuard.release()
      })
  },

  toggleSecretVoice: function () {
    const detail = this.data.detail || {}
    if (this.data.moduleId !== 'secret' || Number(detail.type) !== 1 || !detail.voiceURL) {
      return
    }

    if (!secretVoicePlayer) {
      secretVoicePlayer = wx.createInnerAudioContext()
      secretVoicePlayer.onEnded(() => {
        this.setData({
          playingVoice: false
        })
      })
      secretVoicePlayer.onStop(() => {
        this.setData({
          playingVoice: false
        })
      })
      secretVoicePlayer.onError(() => {
        this.setData({
          playingVoice: false
        })
        pageUtils.showTopTips(this, i18n.t('community.detail.voicePlayFailed'))
      })
    }

    if (this.data.playingVoice) {
      secretVoicePlayer.stop()
      this.setData({
        playingVoice: false
      })
      return
    }

    secretVoicePlayer.src = detail.voiceURL
    secretVoicePlayer.play()
    this.setData({
      playingVoice: true
    })
  },

  onLoad: function (options) {
    const moduleId = normalizeCommunityModuleId(options && options.module ? options.module : '')
    const moduleConfig = getCommunityModule(moduleId)
    if (!moduleConfig || !options.id) {
      wx.showModal({
        title: i18n.t('community.common.notice'),
        content: i18n.t('community.detail.incompleteParams'),
        showCancel: false
      })
      return
    }

    wx.setNavigationBarTitle({
      title: getCommunityPageTitle(moduleId, 'detail', moduleConfig.title)
    })

    this.setData({
      moduleId: moduleId,
      moduleConfig: moduleConfig,
      detailId: options.id
    })
    this.refreshI18n()
    this.ensureProfileOptions().finally(() => {
      this.loadDetail()
    })
  },

  onUnload: function () {
    this._detailRequestSeq = (this._detailRequestSeq || 0) + 1
    this._commentsRequestSeq = (this._commentsRequestSeq || 0) + 1
    this._detailPayload = null
    if (secretVoicePlayer) {
      secretVoicePlayer.stop()
      if (typeof secretVoicePlayer.destroy === 'function') {
        secretVoicePlayer.destroy()
      }
      secretVoicePlayer = null
    }
  },

  onShareAppMessage: function () {
    return {
      title:
        this.data.detail && this.data.detail.title
          ? this.data.detail.title
          : this.data.moduleConfig
            ? this.data.moduleConfig.title
            : i18n.t('community.common.campusCommunity'),
      path:
        '/pages/communityDetail/communityDetail?module=' +
        this.data.moduleId +
        '&id=' +
        this.data.detailId
    }
  }
})
