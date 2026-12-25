const storageKeys = require('../../constants/storage.js')
const auth = require('../../services/auth.js')
const dataSource = require('../../services/data-source.js')
const campusApi = require('../../services/apis/campus.js')
const communityApi = require('../../services/apis/community.js')
const messagesApi = require('../../services/apis/messages.js')
const socialApi = require('../../services/apis/social.js')
const socialRealtime = require('../../services/social-realtime.js')
const featureConfig = require('../../services/feature-config.js')
var themeUtil = require('../../utils/theme')
var tabBarUtil = require('../../utils/tab-bar')
var i18n = require('../../utils/i18n')
var homeSchedule = require('../../utils/schedule.js')
var homeChecklist = require('../../utils/home-checklist.js')
var navBar = require('../../utils/nav-bar.js')

var CHECKLIST_TARGETS = {
  delivery: '/pages/communityCenter/communityCenter?module=delivery',
  interaction: '/pages/inbox/inbox?tab=interaction',
  service: '/pages/inbox/inbox?tab=interaction',
  announcement: '/pages/inbox/inbox'
}

function resolved(result) {
  return result && typeof result === 'object' ? result : { success: false }
}

function settle(promise) {
  if (!promise || typeof promise.then !== 'function') {
    return Promise.resolve({ success: false })
  }
  return promise.then(resolved).catch(function () {
    return { success: false }
  })
}

function invoke(method, context, args) {
  if (typeof method !== 'function') {
    return Promise.resolve({ success: false })
  }
  try {
    return settle(method.apply(context, args || []))
  } catch (error) {
    return Promise.resolve({ success: false })
  }
}

function successCount(result) {
  if (!result || !result.success) return 0
  var value = Number(result.data)
  return Number.isFinite(value) && value > 0 ? value : 0
}

function unreadAnnouncementCount(list) {
  if (!Array.isArray(list)) return 0
  return list.filter(function (item) {
    if (!item || typeof item !== 'object') return false
    if (item.isRead === false || item.read === false || item.unread === true) return true
    return false
  }).length
}

function computeDateState(now) {
  var dateKey = ''
  var weekKey = ''
  if (typeof homeSchedule.getBeijingParts === 'function') {
    dateKey = homeSchedule.getBeijingParts(now).dateKey
  }
  if (typeof homeSchedule.getBeijingWeekKey === 'function') {
    weekKey = homeSchedule.getBeijingWeekKey(now)
  }
  return {
    dateKey: dateKey,
    weekKey: weekKey
  }
}

Page({
  data: {
    themeClass: 'theme-light',
    themeColor: '#1F6B5C',
    isDarkTheme: false,
    fontStyle: '',
    t: {},
    homeSections: [],
    hiddenFeatureIds: [],
    navHeight: 64,
    statusBarHeight: 20,
    cardBalance: '',
    currentWeek: 0,
    weekKnown: false,
    weekRuler: [],
    weekRulerLabel: '',
    scheduleList: [],
    todayDateText: '',
    todayDateKey: '',
    todayWeekdayText: '',
    firstClass: null,
    otherClasses: [],
    allClassesEnded: false,
    todayClassCount: 0,
    scheduleLoaded: false,
    scheduleLoading: true,
    scheduleFailed: false,
    scheduleUnavailable: false,
    skeletonRows: [1, 2],
    notices: [],
    searchQuery: '',
    homeEntries: [],
    entrySections: [],
    entriesEmpty: false,
    todoLoading: true,
    checklist: [],
    checklistCounts: {
      interaction: 0,
      service: 0,
      announcement: 0,
      deliveryPending: 0
    },
    checklistErrors: {},
    scrolled: false
  },

  clearNextClassTimer: function () {
    if (this._nextClassTimer && typeof clearTimeout === 'function') {
      clearTimeout(this._nextClassTimer)
    }
    this._nextClassTimer = null
  },

  scheduleNextClassEvaluation: function () {
    this.clearNextClassTimer()
    if (
      this._isVisible === false ||
      !this.data.scheduleLoaded ||
      !this._sectionTimes ||
      typeof setTimeout !== 'function'
    ) {
      return
    }
    var summary = homeSchedule.selectTodayCourseSummary(
      this.data.scheduleList,
      this._now,
      i18n.getCurrentLocale(),
      this._sectionTimes
    )
    if (!summary || !summary.nextReevaluateAt) {
      return
    }
    var nowMs =
      this._now !== undefined && this._now !== null
        ? this._now instanceof Date
          ? this._now.getTime()
          : Number(this._now)
        : Date.now()
    var delay = summary.nextReevaluateAt - nowMs
    if (delay <= 0) {
      return
    }
    var page = this
    this._nextClassTimer = setTimeout(function () {
      page._nextClassTimer = null
      if (page._isVisible === false) {
        return
      }
      page.reevaluateTodayCourses()
    }, delay)
  },

  reevaluateTodayCourses: function () {
    if (!this.data.scheduleLoaded) {
      return
    }
    var locale = i18n.getCurrentLocale()
    var todayView = homeSchedule.buildTodayView({
      scheduleList: this.data.scheduleList,
      scheduleLoaded: true,
      now: this._now,
      locale: locale,
      sectionTimes: this._sectionTimes
    })
    this.setData(todayView)
    this.scheduleNextClassEvaluation()
  },

  loadSectionTimes: function () {
    if (typeof campusApi.getSectionTimes !== 'function') {
      return
    }
    var currentToken = typeof auth.getSessionToken === 'function' ? auth.getSessionToken() : ''
    if (this._sectionTimesLoaded && this._sectionTimesToken === currentToken) {
      return
    }
    if (this._sectionTimesInflight && this._sectionTimesInflightToken === currentToken) {
      return
    }
    var page = this
    var requestId = (page._sectionTimesRequestId || 0) + 1
    page._sectionTimesRequestId = requestId
    page._sectionTimesInflight = true
    page._sectionTimesInflightToken = currentToken
    try {
      Promise.resolve(campusApi.getSectionTimes())
        .then(function (res) {
          if (page._sectionTimesRequestId !== requestId) {
            return
          }
          page._sectionTimesInflight = false
          if (res && res.success && homeSchedule.isValidSectionTimes(res.data)) {
            page._sectionTimes = res.data
            page._sectionTimesLoaded = true
            page._sectionTimesToken = currentToken
            if (page.data.scheduleLoaded) {
              page.reevaluateTodayCourses()
            }
          }
        })
        .catch(function () {
          if (page._sectionTimesRequestId === requestId) {
            page._sectionTimesInflight = false
          }
        })
    } catch (error) {
      page._sectionTimesInflight = false
    }
  },

  refreshI18n: function () {
    var locale = i18n.getCurrentLocale()
    var weekRulerLabel = ''
    if (this.data.weekKnown && this.data.currentWeek > 0) {
      weekRulerLabel = homeSchedule.getWeekRulerLabel(this.data.currentWeek, 20, locale)
    }
    var todayView = homeSchedule.buildTodayView({
      scheduleList: this.data.scheduleList,
      scheduleLoaded: this.data.scheduleLoaded,
      now: this._now,
      locale: locale,
      sectionTimes: this._sectionTimes
    })
    this.setData(
      Object.assign(
        {
          t: {
            appName: i18n.t('index.appName'),
            navTitle: i18n.t('index.navTitle'),
            noAgendaToday: i18n.t('index.noAgendaToday'),
            scheduleLoadFailed: i18n.t('common.loadFailed'),
            retry: i18n.t('index.retry'),
            footerNote: i18n.t('index.footerNote'),
            copyright: i18n.t('common.copyright'),
            rightsReserved: i18n.t('common.rightsReserved'),
            cardBalanceLabel: i18n.t('index.cardBalanceLabel'),
            searchLabel: i18n.t('home.searchLabel'),
            searchPlaceholder: i18n.t('home.searchPlaceholder'),
            searchClear: i18n.t('home.searchClear'),
            categoryStudy: i18n.t('home.categoryStudy'),
            categoryLifeService: i18n.t('home.categoryLifeService'),
            categorySocial: i18n.t('home.categorySocial'),
            allClassesEnded: i18n.t('home.allClassesEnded'),
            openWeek: i18n.t('home.openWeek'),
            todayUnavailable: i18n.t('home.todayUnavailable'),
            noticesTitle: i18n.t('info.announcement'),
            noticesMore: i18n.t('home.noticesMore'),
            entriesTitle: i18n.t('home.entriesTitle'),
            entriesEmpty: i18n.t('home.entriesEmpty')
          },
          weekRulerLabel: weekRulerLabel
        },
        todayView
      )
    )
    this.refreshEntries()
    this.refreshChecklist()
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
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

  openAnnouncement: function (event) {
    var notice = this.data.notices[event.currentTarget.dataset.index]
    if (!notice) return
    wx.setStorageSync(storageKeys.newsDetailItem, {
      id: notice.id,
      title: notice.title || '',
      publishDate: notice.publishDate || '',
      content: notice.content || '',
      navigationTitle: i18n.t('info.announcement')
    })
    wx.navigateTo({
      url:
        '/pages/newsDetail/newsDetail?mode=announcement&id=' + encodeURIComponent(String(notice.id))
    })
  },

  onSearchInput: function (event) {
    this.setData({
      searchQuery: event && event.detail ? event.detail.value || '' : ''
    })
    this.refreshEntries()
  },

  clearSearch: function () {
    this.setData({ searchQuery: '' })
    this.refreshEntries()
  },

  refreshEntries: function () {
    var t = this.data.t || {}
    var list = homeChecklist.filterEntries(this.data.homeEntries, this.data.searchQuery)
    var sectionTitles = {
      study: t.categoryStudy || '',
      life: t.categoryLifeService || '',
      social: t.categorySocial || ''
    }
    var orderedSections = (this.data.homeSections || []).map(function (section) {
      return {
        id: section.id,
        title: section.title || sectionTitles[section.id] || ''
      }
    })
    if (!orderedSections.length) {
      orderedSections = [
        { id: 'study', title: sectionTitles.study },
        { id: 'life', title: sectionTitles.life },
        { id: 'social', title: sectionTitles.social }
      ]
    }
    var sections = orderedSections
      .map(function (section) {
        return {
          id: section.id,
          title: section.title,
          items: list.filter(function (entry) {
            return entry.section === section.id || entry.category === section.id
          })
        }
      })
      .filter(function (section) {
        return section.items.length > 0
      })

    this.setData({
      entrySections: sections,
      entriesEmpty: sections.length === 0
    })
  },

  refreshChecklist: function () {
    var counts = this.data.checklistCounts || {}
    var items = homeChecklist.selectChecklistItems(
      {
        interaction: counts.interaction,
        service: counts.service,
        announcement: counts.announcement,
        deliveryPending: counts.deliveryPending,
        errors: this.data.checklistErrors || {}
      },
      function (key, params) {
        return i18n.tReplace(key, params)
      }
    )
    items.forEach(function (item) {
      item.to = CHECKLIST_TARGETS[item.key] || item.to || '/pages/inbox/inbox'
    })
    this.setData({ checklist: items })
  },

  loadChecklist: function () {
    var page = this
    var counts = {
      interaction: 0,
      service: 0,
      announcement: 0,
      deliveryPending: 0
    }
    var errors = {}

    this.setData({ todoLoading: true })

    var interactionTask = invoke(messagesApi.getUnreadCount, messagesApi).then(function (result) {
      counts.interaction = successCount(result)
      errors.interaction = !result.success
    })

    // Service notices have their own counter on hosts that expose one; older
    // hosts simply return no data and the row stays hidden.
    var serviceMethod =
      typeof messagesApi.getServiceUnreadCount === 'function'
        ? messagesApi.getServiceUnreadCount
        : messagesApi.getUnreadServiceCount
    var serviceTask = invoke(serviceMethod, messagesApi).then(function (result) {
      counts.service = successCount(result)
      if (result && result.success === false) errors.service = true
    })

    // Announcements do not always carry a read flag. Count only items the
    // server explicitly marks unread and never infer a count from the list.
    var announcementTask = invoke(messagesApi.getAnnouncementList, messagesApi, [0, 50]).then(
      function (result) {
        if (!result.success) {
          errors.announcement = true
          return
        }
        counts.announcement = unreadAnnouncementCount(result.data)
      }
    )

    var deliveryTask = invoke(communityApi && communityApi.getCenter, communityApi, [
      'delivery',
      {}
    ]).then(function (result) {
      if (result.success) {
        counts.deliveryPending = homeChecklist.countPendingDelivery(result.data)
      }
    })

    Promise.all([interactionTask, serviceTask, announcementTask, deliveryTask])
      .then(function () {
        page.setData({
          checklistCounts: counts,
          checklistErrors: errors,
          todoLoading: false
        })
        page.refreshChecklist()
      })
      .catch(function () {
        page.setData({ todoLoading: false })
        page.refreshChecklist()
      })
  },

  loadHomeSections: function () {
    const hiddenFeatureIds = this.data.hiddenFeatureIds || []
    const sourceSections =
      featureConfig && typeof featureConfig.getHomeSections === 'function'
        ? featureConfig.getHomeSections()
        : []
    const homeSections = sourceSections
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

    const entries = []
    homeSections.forEach(function (section) {
      section.features.forEach(function (feature) {
        entries.push({
          id: feature.id,
          title: feature.title,
          description: feature.description || '',
          icon: feature.icon,
          page: feature.page,
          section: section.id,
          category: feature.category || section.id
        })
      })
    })

    this.setData({
      homeSections: homeSections,
      homeEntries: entries
    })
    this.refreshEntries()
  },

  applyScheduleFailure: function () {
    this.clearNextClassTimer()
    this._scheduleDateKey = ''
    this._scheduleWeekKey = ''
    this.setData({
      scheduleLoaded: false,
      scheduleLoading: false,
      scheduleFailed: true,
      scheduleUnavailable: false,
      scheduleList: [],
      firstClass: null,
      otherClasses: [],
      allClassesEnded: false,
      weekKnown: false,
      weekRuler: [],
      weekRulerLabel: '',
      todayClassCount: 0
    })
  },

  applyScheduleUnavailable: function () {
    this.clearNextClassTimer()
    this._scheduleDateKey = ''
    this._scheduleWeekKey = ''
    this.setData({
      scheduleLoaded: false,
      scheduleLoading: false,
      scheduleFailed: false,
      scheduleUnavailable: true,
      scheduleList: [],
      firstClass: null,
      otherClasses: [],
      allClassesEnded: false,
      weekKnown: false,
      weekRuler: [],
      weekRulerLabel: '',
      todayClassCount: 0
    })
  },

  applyScheduleSuccess: function (data) {
    var locale = i18n.getCurrentLocale()
    var rawWeek = data.week
    var weekKnown = rawWeek !== undefined && rawWeek !== null && Number(rawWeek) > 0
    var week = weekKnown ? Number(rawWeek) : 0
    var list = Array.isArray(data.scheduleList) ? data.scheduleList : []
    var dateState = computeDateState(this._now)
    var ruler = weekKnown ? homeSchedule.buildWeekRuler(week, 20) : []
    var rulerLabel = weekKnown ? homeSchedule.getWeekRulerLabel(week, 20, locale) : ''
    var todayView = homeSchedule.buildTodayView({
      scheduleList: list,
      now: this._now,
      locale: locale,
      sectionTimes: this._sectionTimes
    })

    this._scheduleDateKey = dateState.dateKey
    this._scheduleWeekKey = dateState.weekKey

    this.setData(
      Object.assign(
        {
          currentWeek: week,
          weekKnown: weekKnown,
          weekRuler: ruler,
          weekRulerLabel: rulerLabel,
          scheduleList: list,
          scheduleLoaded: true,
          scheduleLoading: false,
          scheduleFailed: false,
          scheduleUnavailable: false
        },
        todayView
      )
    )
    this.scheduleNextClassEvaluation()
  },

  syncScheduleForDate: function () {
    var dateState = computeDateState(this._now)
    if (!dateState.dateKey) {
      return { dateChanged: false, weekChanged: false }
    }

    var locale = i18n.getCurrentLocale()
    if (
      this.data.scheduleLoaded &&
      this._scheduleWeekKey &&
      dateState.weekKey &&
      this._scheduleWeekKey !== dateState.weekKey
    ) {
      this.clearNextClassTimer()
      this._scheduleDateKey = ''
      this._scheduleWeekKey = ''
      this.setData(
        Object.assign(
          {
            scheduleLoaded: false,
            scheduleLoading: true,
            scheduleFailed: false,
            scheduleUnavailable: false,
            scheduleList: [],
            weekKnown: false,
            weekRuler: [],
            weekRulerLabel: ''
          },
          homeSchedule.buildTodayView({
            scheduleLoaded: false,
            now: this._now,
            locale: locale
          })
        )
      )
      return { dateChanged: true, weekChanged: true }
    }

    if (this.data.scheduleLoaded && this._scheduleDateKey !== dateState.dateKey) {
      this._scheduleDateKey = dateState.dateKey
      this.setData(
        homeSchedule.buildTodayView({
          scheduleList: this.data.scheduleList,
          now: this._now,
          locale: locale,
          sectionTimes: this._sectionTimes
        })
      )
      this.scheduleNextClassEvaluation()
      return { dateChanged: true, weekChanged: false }
    }

    if (this.data.todayDateKey && this.data.todayDateKey !== dateState.dateKey) {
      this.setData({
        todayDateText: homeSchedule.formatHomeDate(locale, this._now),
        todayDateKey: dateState.dateKey,
        todayWeekdayText: homeSchedule.formatWeekday(locale, this._now)
      })
      return { dateChanged: true, weekChanged: false }
    }

    return { dateChanged: false, weekChanged: false }
  },

  handleDateResume: function () {
    if (this._isVisible === false) {
      return
    }
    var change = this.syncScheduleForDate()
    if (change.weekChanged) {
      this.loadEditorialSummary()
    } else if (this.data.scheduleLoaded) {
      this.reevaluateTodayCourses()
    }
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
            page.setData({
              cardBalance:
                res.data.cardBalance !== undefined && res.data.cardBalance !== null
                  ? String(res.data.cardBalance)
                  : ''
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
    // Only the latest schedule request may update the page: a slower response from an
    // earlier week (e.g. resumed across a week boundary) must not overwrite a newer one.
    var scheduleRequestId = (page._scheduleRequestId || 0) + 1
    page._scheduleRequestId = scheduleRequestId
    var isStale = function () {
      return page._scheduleRequestId !== scheduleRequestId
    }
    try {
      campusApi
        .getSchedule()
        .then(function (res) {
          if (isStale()) {
            return
          }
          // A week-0 (all weeks) timetable cannot say what is on today.
          var outcome = homeSchedule.homeScheduleOutcome(res)
          if (outcome === 'loaded') page.applyScheduleSuccess(res.data)
          else if (outcome === 'unavailable') page.applyScheduleUnavailable()
          else page.applyScheduleFailure()
        })
        .catch(function () {
          if (!isStale()) {
            page.applyScheduleFailure()
          }
        })
    } catch (error) {
      page.applyScheduleFailure()
    }

    if (typeof messagesApi.getAnnouncementList === 'function') {
      messagesApi
        .getAnnouncementList(0, 2)
        .then(function (res) {
          if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
            page.setData({ notices: res.data.slice(0, 2) })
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
    this.loadSectionTimes()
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
        if (typeof tabBarUtil.setMessagesUnread === 'function') {
          tabBarUtil.setMessagesUnread(unreadCount, this)
        }
      })
      .catch(function () {})
  },

  onLoad: function () {
    var page = this
    var metrics = navBar.getNavMetrics()
    this.setData({
      hiddenFeatureIds: [],
      navHeight: metrics.navHeight,
      statusBarHeight: metrics.statusBarHeight
    })
    if (typeof wx.onAppShow === 'function') {
      this._handleAppShow = function () {
        page.handleDateResume()
      }
      wx.onAppShow(this._handleAppShow)
    }
  },

  onReady: function () {
    if (typeof wx.createIntersectionObserver !== 'function') return
    var page = this
    this._scrollObserver = wx.createIntersectionObserver(this, { thresholds: [1] })
    this._scrollObserver
      .relativeToViewport({ top: -this.data.navHeight })
      .observe('.home_weekday', function (entry) {
        var scrolled = entry.boundingClientRect.top < page.data.navHeight
        if (scrolled !== page.data.scrolled) page.setData({ scrolled: scrolled })
      })
  },

  onHide: function () {
    this._isVisible = false
    this.clearNextClassTimer()
  },

  onUnload: function () {
    this._isVisible = false
    this.clearNextClassTimer()
    if (this._scrollObserver) this._scrollObserver.disconnect()
    if (this._handleAppShow && typeof wx.offAppShow === 'function') {
      wx.offAppShow(this._handleAppShow)
      this._handleAppShow = null
    }
  },

  onShow: function () {
    this._isVisible = true
    themeUtil.applyTheme(this)
    // Pulling the page down continues the sky instead of showing a pale band above it.
    if (typeof wx.setBackgroundColor === 'function') {
      wx.setBackgroundColor({ backgroundColorTop: this.data.isDarkTheme ? '#0b1a28' : '#bfdcdd' })
    }
    tabBarUtil.syncTabBar(this, 0)
    this.syncScheduleForDate()
    this.refreshI18n()
    this.scheduleNextClassEvaluation()
    this.loadSectionTimes()
    this.loadInboxStatus()
    this.loadHomeSections()
    this.loadEditorialSummary()
    this.loadChecklist()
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
