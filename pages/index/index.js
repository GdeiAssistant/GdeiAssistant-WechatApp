const { getSystemActions } = require('../../constants/features.js')
const storageKeys = require('../../constants/storage.js')
const auth = require('../../services/auth.js')
const dataSource = require('../../services/data-source.js')
const campusApi = require('../../services/apis/campus.js')
const messagesApi = require('../../services/apis/messages.js')
const socialApi = require('../../services/apis/social.js')
const socialRealtime = require('../../services/social-realtime.js')
const userApi = require('../../services/apis/user.js')
const featureConfig = require('../../services/feature-config.js')
var themeUtil = require('../../utils/theme')
var tabBarUtil = require('../../utils/tab-bar')
var i18n = require('../../utils/i18n')
var homeSchedule = require('../../utils/schedule.js')

function formatInboxBadge(unreadCount) {
  const count = Number(unreadCount || 0)
  if (count <= 0) {
    return ''
  }
  return count > 99 ? '99+' : String(count)
}

Page({
  data: {
    themeClass: 'theme-light accent-banyan',
    themeAccent: 'banyan',
    themeColor: '#0E7C61',
    isDarkTheme: false,
    fontStyle: '',
    t: {},
    avatar: null,
    nickname: null,
    homeSections: [],
    systemActions: [],
    hiddenFeatureIds: [],
    inboxUnreadCount: 0,
    inboxBadgeText: '',
    cardBalance: '--',
    cardStatusText: '',
    cardStatusNormal: true,
    currentWeek: 0,
    weekKnown: false,
    weekRuler: [],
    weekRulerLabel: '',
    weekBadgeText: '',
    todayAgenda: [],
    todayClasses: [],
    todayRows: [],
    todayHeadline: '',
    todayDateText: '',
    todayClassCount: 0,
    todayClassCountText: '',
    scheduleLoaded: false,
    scheduleLoading: true,
    scheduleFailed: false,
    scheduleUnavailable: false,
    skeletonRows: [1, 2],
    latestNotice: null
  },

  refreshI18n: function () {
    var scheduleStateText = this.data.scheduleFailed
      ? i18n.t('common.loadFailed')
      : this.data.scheduleUnavailable
        ? i18n.t('index.scheduleUnavailable')
        : i18n.t('common.loading')
    var weekBadgeText = this.data.scheduleLoaded
      ? i18n.tReplace('index.weekBadge', { week: this.data.currentWeek || 1 })
      : scheduleStateText
    var todayClassCountText = this.data.scheduleLoaded
      ? i18n.tReplace('index.todayClassCount', { count: this.data.todayClassCount || 0 })
      : scheduleStateText
    var locale = i18n.getCurrentLocale()
    var weekRulerLabel = ''
    if (this.data.weekKnown && this.data.currentWeek > 0) {
      weekRulerLabel = homeSchedule.getWeekRulerLabel(this.data.currentWeek, 20, locale)
    }
    var todayDateText = homeSchedule.formatHomeDate(locale)
    var todayRows = this.data.todayRows
    var todayHeadline = ''
    if (this.data.scheduleLoaded) {
      todayRows = homeSchedule.buildAgendaRows(this.data.todayClasses, locale)
      todayHeadline = homeSchedule.buildHeadline(this.data.todayClasses, locale)
    }
    this.setData({
      t: {
        appName: i18n.t('index.appName'),
        navTitle: i18n.t('index.navTitle'),
        viewProfile: i18n.t('index.viewProfile'),
        settingsSection: i18n.t('index.settingsSection'),
        campusTagline: i18n.t('index.campusTagline'),
        campusCardTitle: i18n.t('index.campusCardTitle'),
        cardBalanceLabel: i18n.t('index.cardBalanceLabel'),
        cardStatusNormal: i18n.t('index.cardStatusNormal'),
        cardStatusAbnormal: i18n.t('index.cardStatusAbnormal'),
        cardDetailBtn: i18n.t('index.cardDetailBtn'),
        todayAgendaTitle: i18n.t('index.todayAgendaTitle'),
        noAgendaToday: i18n.t('index.noAgendaToday'),
        scheduleLoadFailed: i18n.t('common.loadFailed'),
        scheduleUnavailable: i18n.t('index.scheduleUnavailable'),
        retry: i18n.t('index.retry'),
        firstClassToday: i18n.t('index.firstClassToday'),
        loadingText: i18n.t('common.loading'),
        viewFullSchedule: i18n.t('index.viewFullSchedule'),
        noticeLabel: i18n.t('index.noticeLabel'),
        inboxLabel: i18n.t('index.inboxLabel'),
        footerNote: i18n.t('index.footerNote'),
        copyright: i18n.t('common.copyright'),
        rightsReserved: i18n.t('common.rightsReserved')
      },
      weekBadgeText: weekBadgeText,
      weekRulerLabel: weekRulerLabel,
      todayClassCountText: todayClassCountText,
      todayDateText: todayDateText,
      todayRows: todayRows,
      todayHeadline: todayHeadline,
      systemActions: getSystemActions()
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  },

  logout: function () {
    wx.showModal({
      title: i18n.t('index.logoutTitle'),
      content: i18n.t('index.logoutContent'),
      success: function (res) {
        if (!res.confirm) {
          return
        }

        auth.logout().finally(() => {
          auth.clearSession()
          wx.reLaunch({
            url: '/pages/login/login'
          })
        })
      }
    })
  },

  handleActionTap: function (event) {
    const action = event.currentTarget.dataset.action
    if (action === 'logout') {
      this.logout()
    }
  },

  openProfile: function () {
    wx.switchTab({
      url: '/pages/profile/profile'
    })
  },

  openInbox: function () {
    wx.navigateTo({
      url: '/pages/inbox/inbox'
    })
  },

  openCard: function () {
    wx.navigateTo({
      url: '/pages/card/card'
    })
  },

  openSchedule: function () {
    wx.navigateTo({
      url: '/pages/schedule/schedule'
    })
  },

  openAnnouncement: function () {
    var notice = this.data.latestNotice
    if (notice && notice.id) {
      wx.setStorageSync(storageKeys.newsDetailItem, {
        id: notice.id,
        title: notice.title || '',
        publishDate: notice.publishDate || '',
        content: notice.content || '',
        navigationTitle: i18n.t('info.announcement')
      })
      wx.navigateTo({
        url: '/pages/newsDetail/newsDetail?mode=announcement&id=' + encodeURIComponent(String(notice.id))
      })
      return
    }
    wx.navigateTo({
      url: '/pages/inbox/inbox'
    })
  },

  loadHomeSections: function () {
    const hiddenFeatureIds = this.data.hiddenFeatureIds || []
    const homeSections = featureConfig
      .getHomeSections()
      .map(function (section) {
        return {
          id: section.id,
          title: section.title,
          features: section.features.filter(function (feature) {
            return hiddenFeatureIds.indexOf(feature.id) === -1
          })
        }
      })
      .filter(function (section) {
        return section.features.length > 0
      })

    this.setData({
      homeSections: homeSections
    })
  },

  loadProfile: function () {
    const page = this
    var defaultNickname = i18n.t('index.defaultNickname')

    userApi
      .getAvatar()
      .then(function (result) {
        page.setData({
          avatar: result.success && result.data ? result.data : '../../image/default.png'
        })
      })
      .catch(function () {
        page.setData({
          avatar: '../../image/default.png'
        })
      })

    userApi
      .getProfile()
      .then(function (result) {
        page.setData({
          nickname:
            result.success && result.data && result.data.nickname
              ? result.data.nickname
              : defaultNickname
        })
      })
      .catch(function () {
        page.setData({
          nickname: defaultNickname
        })
      })
  },

  applyScheduleFailure: function () {
    var failedText = i18n.t('common.loadFailed')
    this.setData({
      scheduleLoaded: false,
      scheduleLoading: false,
      scheduleFailed: true,
      scheduleUnavailable: false,
      todayAgenda: [],
      todayClasses: [],
      todayRows: [],
      todayHeadline: '',
      weekKnown: false,
      weekRuler: [],
      weekRulerLabel: '',
      todayClassCount: 0,
      weekBadgeText: failedText,
      todayClassCountText: failedText
    })
  },

  applyScheduleUnavailable: function () {
    this.setData({
      scheduleLoaded: false,
      scheduleLoading: false,
      scheduleFailed: false,
      scheduleUnavailable: true,
      todayAgenda: [],
      todayClasses: [],
      todayRows: [],
      todayHeadline: '',
      weekKnown: false,
      weekRuler: [],
      weekRulerLabel: '',
      todayClassCount: 0,
      weekBadgeText: '',
      todayClassCountText: ''
    })
  },

  applyScheduleSuccess: function (data) {
    var locale = i18n.getCurrentLocale()
    var rawWeek = data.week
    var weekKnown = rawWeek !== undefined && rawWeek !== null && Number(rawWeek) > 0
    var week = weekKnown ? Number(rawWeek) : 0
    var list = Array.isArray(data.scheduleList) ? data.scheduleList : []
    var todayCol = homeSchedule.getBeijingDayIndex()
    var todayClasses = list.filter(function (item) {
      return Number(item.column) === todayCol
    })
    var todayRows = homeSchedule.buildAgendaRows(todayClasses, locale)
    var headline = homeSchedule.buildHeadline(todayClasses, locale)
    var ruler = weekKnown ? homeSchedule.buildWeekRuler(week, 20) : []
    var rulerLabel = weekKnown ? homeSchedule.getWeekRulerLabel(week, 20, locale) : ''

    this.setData({
      currentWeek: week,
      weekKnown: weekKnown,
      weekRuler: ruler,
      weekRulerLabel: rulerLabel,
      weekBadgeText: weekKnown ? i18n.tReplace('index.weekBadge', { week: week }) : '',
      todayAgenda: todayClasses.slice(0, 3),
      todayClasses: todayClasses,
      todayRows: todayRows,
      todayHeadline: headline,
      todayClassCount: todayClasses.length,
      todayClassCountText: i18n.tReplace('index.todayClassCount', {
        count: todayClasses.length
      }),
      scheduleLoaded: true,
      scheduleLoading: false,
      scheduleFailed: false,
      scheduleUnavailable: false
    })
  },

  loadEditorialSummary: function () {
    const canFetchCampus =
      typeof dataSource.isMockMode === 'function' &&
      (dataSource.isMockMode() || typeof wx.request === 'function')
    if (!canFetchCampus) {
      this.applyScheduleUnavailable()
      return
    }

    const page = this
    if (typeof campusApi.getCardInfo === 'function') {
      campusApi
        .getCardInfo()
        .then(function (res) {
          if (res && res.success && res.data) {
            var lostState = String(res.data.cardLostState || '').toLowerCase()
            var isAbnormal =
              lostState.indexOf('lost') !== -1 ||
              lostState.indexOf('挂失') !== -1 ||
              lostState.indexOf('掛失') !== -1 ||
              lostState.indexOf('紛失') !== -1 ||
              lostState.indexOf('분실') !== -1
            page.setData({
              cardBalance:
                res.data.cardBalance !== undefined && res.data.cardBalance !== null
                  ? String(res.data.cardBalance)
                  : '--',
              cardStatusText: res.data.cardLostState || i18n.t('index.cardStatusNormal'),
              cardStatusNormal: !isAbnormal
            })
          }
        })
        .catch(function () {})
    }

    this.setData({
      scheduleFailed: false,
      scheduleUnavailable: false,
      scheduleLoading: true
    })
    try {
      campusApi
        .getSchedule()
        .then(function (res) {
          if (res && res.success && res.data) {
            page.applyScheduleSuccess(res.data)
            return
          }
          if (res && res.success && !res.data) {
            page.applyScheduleUnavailable()
            return
          }
          page.applyScheduleFailure()
        })
        .catch(function () {
          page.applyScheduleFailure()
        })
    } catch (error) {
      page.applyScheduleFailure()
    }

    if (typeof messagesApi.getAnnouncementList === 'function') {
      messagesApi
        .getAnnouncementList(0, 1)
        .then(function (res) {
          if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
            page.setData({
              latestNotice: res.data[0]
            })
          }
        })
        .catch(function () {})
    }
  },

  retrySchedule: function () {
    if (this.data.scheduleLoading) {
      return
    }
    this.setData({
      scheduleLoading: true,
      scheduleFailed: false,
      scheduleUnavailable: false
    })
    this.loadEditorialSummary()
  },

  loadInboxStatus: function () {
    Promise.all([
      messagesApi.getUnreadCount().catch(function () {
        return { success: true, data: 0 }
      }),
      socialApi.getUnread().catch(function () {
        return { success: true, data: { total: 0 } }
      })
    ])
      .then((results) => {
        const interactionUnread =
          results[0] && results[0].success ? Number(results[0].data || 0) : 0
        const directUnread =
          results[1] && results[1].success
            ? Number((results[1].data && results[1].data.total) || 0)
            : 0
        const unreadCount = interactionUnread + directUnread
        this.setData({
          inboxUnreadCount: unreadCount,
          inboxBadgeText: formatInboxBadge(unreadCount)
        })
      })
      .catch(() => {
        this.setData({
          inboxUnreadCount: 0,
          inboxBadgeText: ''
        })
      })
  },

  onLoad: function () {
    this.setData({ hiddenFeatureIds: [] })
  },

  onShow: function () {
    themeUtil.applyTheme(this)
    tabBarUtil.syncTabBar(this, 0)
    this.refreshI18n()
    this.loadProfile()
    this.loadInboxStatus()
    this.loadHomeSections()
    this.loadEditorialSummary()
    if (auth.getSessionToken()) {
      socialRealtime.ensureConnected()
    }
  },

  onShareAppMessage: function () {
    return {
      title: i18n.t('index.appName'),
      path: '/pages/login/login'
    }
  }
})
