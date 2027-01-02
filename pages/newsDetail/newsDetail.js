const storageKeys = require('../../constants/storage.js')
const infoApi = require('../../services/apis/info.js')
const messagesApi = require('../../services/apis/messages.js')
const pageUtils = require('../../utils/page.js')
var themeUtil = require('../../utils/theme')
var i18n = require('../../utils/i18n')

Page({
  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
  },

  refreshI18n: function () {
    this.setData({
      t: {
        loadingDetail: i18n.t('newsDetailPage.loadingDetail'),
        loadFailed: i18n.t('newsDetailPage.loadFailed'),
        noContent: i18n.t('newsDetailPage.noContent'),
        announcement: i18n.t('newsDetailPage.announcement'),
        news: i18n.t('newsDetailPage.news'),
        retry: i18n.t('common.retry')
      }
    })
    if (this.data.mode === 'announcement') {
      wx.setNavigationBarTitle({ title: this.data.t.announcement })
    } else {
      wx.setNavigationBarTitle({ title: this.data.t.news })
    }
  },

  data: {
    themeClass: '',
    fontStyle: '',
    t: {},
    detailId: '',
    newsItem: null,
    loading: false,
    loadFailed: false,
    loadError: '',
    errorMessage: null,
    mode: 'news'
  },

  _detailSeq: 0,

  loadDetail: function (id, mode) {
    if (!id) {
      return Promise.resolve()
    }

    const seq = (this._detailSeq || 0) + 1
    this._detailSeq = seq
    this.setData({ loading: true })

    const requestTask =
      mode === 'announcement'
        ? function () {
            return messagesApi.getAnnouncementDetail(id)
          }
        : function () {
            return infoApi.getNewsDetail(id)
          }

    return pageUtils
      .runWithNavigationLoading(this, requestTask, {
        loadingKey: ''
      })
      .then((result) => {
        if (seq !== this._detailSeq) {
          return
        }
        if (!result || !result.success) {
          throw new Error((result && result.message) || this.data.t.loadFailed || i18n.t('newsDetailPage.loadFailed'))
        }

        const payload = result.data || {}
        const currentItem = this.data.newsItem || {}
        this.setData({
          newsItem: Object.assign({}, currentItem, payload, {
            publishDate: payload.publishDate || payload.publishTime || currentItem.publishDate || '',
            navigationTitle: mode === 'announcement' ? this.data.t.announcement : this.data.t.news
          }),
          loading: false,
          loadFailed: false,
          loadError: '',
          errorMessage: null
        })
        if (mode === 'announcement') {
          // A failed receipt only leaves the unread count as it was.
          messagesApi.markAnnouncementRead(id).catch(function () {})
        }
      })
      .catch((error) => {
        if (seq !== this._detailSeq) {
          return
        }
        const message = (error && error.message) || this.data.t.loadFailed || i18n.t('newsDetailPage.loadFailed')
        pageUtils.showTopTips(this, message)
        this.setData({
          loading: false,
          loadFailed: true,
          loadError: message,
          errorMessage: message
        })
      })
  },

  retryLoad: function () {
    const id = this.data.detailId || (this.data.newsItem && this.data.newsItem.id) || ''
    return this.loadDetail(id, this.data.mode)
  },

  // Called by the switch between translation and original.
  reloadContent: function () {
    return this.retryLoad()
  },

  onLoad: function (options) {
    const newsItem = wx.getStorageSync(storageKeys.newsDetailItem)
    const mode = options && options.mode === 'announcement' ? 'announcement' : 'news'
    const detailId = (options && options.id ? decodeURIComponent(options.id) : '') || (newsItem && newsItem.id) || ''
    this.setData({
      newsItem: newsItem || null,
      detailId: detailId,
      mode: mode,
      loadFailed: false,
      loadError: ''
    })
    this.refreshI18n()
    this.loadDetail(detailId, mode)
  },

  onShareAppMessage: function () {
    const navigationTitle = this.data.newsItem && this.data.newsItem.navigationTitle
    return {
      title:
        this.data.newsItem && this.data.newsItem.title
          ? this.data.newsItem.title
          : this.data.t.news,
      path:
        navigationTitle === this.data.t.announcement ? '/pages/inbox/inbox' : '/pages/news/news'
    }
  }
})
