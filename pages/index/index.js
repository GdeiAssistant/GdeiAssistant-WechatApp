const { getSystemActions } = require('../../constants/features.js')
const storageKeys = require('../../constants/storage.js')
const auth = require('../../services/auth.js')
const dataSource = require('../../services/data-source.js')
const campusApi = require('../../services/apis/campus.js')
const communityApi = require('../../services/apis/community.js')
const messagesApi = require('../../services/apis/messages.js')
const socialApi = require('../../services/apis/social.js')
const socialRealtime = require('../../services/social-realtime.js')
const userApi = require('../../services/apis/user.js')
const featureConfig = require('../../services/feature-config.js')
var themeUtil = require('../../utils/theme')
var tabBarUtil = require('../../utils/tab-bar')
var i18n = require('../../utils/i18n')
var homeSchedule = require('../../utils/schedule.js')
var homeChecklist = require('../../utils/home-checklist.js')

var CHECKLIST_TARGETS = {
  delivery: '/pages/communityCenter/communityCenter?module=delivery',
  interaction: '/pages/inbox/inbox',
  service: '/pages/inbox/inbox',
  announcement: '/pages/inbox/inbox'
}

function formatInboxBadge(unreadCount) {
  const count = Number(unreadCount || 0)
  if (count <= 0) {
    return ''
  }
  return count > 99 ? '99+' : String(count)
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

function computeHeaderParts(now, week, locale) {
  if (typeof homeSchedule.formatHomeHeaderParts === 'function') {
    return homeSchedule.formatHomeHeaderParts(now, week, 20, locale)
  }
  var d = new Date(Date.now() + 8 * 60 * 60 * 1000)
  return {
    dayText: String(d.getUTCDate()).padStart(2, '0'),
    monthText: '',
    weekdayText: '',
    weekSideText: '',
    dateKey: ''
  }
}

function computeGreeting(options) {
  if (typeof homeSchedule.buildHomeGreeting === 'function') {
    return homeSchedule.buildHomeGreeting(options)
  }
  return ''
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

function computeTodaySummary(scheduleList, now, locale) {
  if (typeof homeSchedule.selectTodayCourseSummary === 'function') {
    return homeSchedule.selectTodayCourseSummary(scheduleList, now, locale)
  }
  return {
    firstClass: null,
    otherClasses: [],
    otherCountText: '',
    todayCount: 0,
    dateKey: '',
    weekKey: ''
  }
}

Page({
  data: {
    themeClass: 'theme-light',
    themeColor: '#2F6B4F',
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
    scheduleList: [],
    todayAgenda: [],
    todayClasses: [],
    todayRows: [],
    todayHeadline: '',
    todayDateText: '',
    todayWeekText: '',
    todayDayText: '',
    todayDateKey: '',
    todayMonthText: '',
    todayWeekdayText: '',
    todayWeekSideText: '',
    greetingText: '',
    firstClass: null,
    otherClasses: [],
    otherCountText: '',
    todayClassCount: 0,
    todayClassCountText: '',
    scheduleLoaded: false,
    scheduleLoading: true,
    scheduleFailed: false,
    scheduleUnavailable: false,
    skeletonRows: [1, 2],
    latestNotice: null,
    searchQuery: '',
    activeCategory: 'all',
    categories: [],
    homeEntries: [],
    entries: [],
    entrySections: [],
    entriesCountText: '',
    entriesEmpty: false,
    todoLoading: true,
    checklist: [],
    showChecklist: true,
    todoCountText: '',
    checklistCounts: {
      interaction: 0,
      service: 0,
      announcement: 0,
      deliveryPending: 0
    },
    checklistErrors: {}
  },

  refreshGreeting: function () {
    var locale = i18n.getCurrentLocale()
    this.setData({
      greetingText: computeGreeting({
        nickname: this.data.nickname,
        todayClassCount: this.data.todayClassCount,
        scheduleLoaded: this.data.scheduleLoaded,
        now: this._now,
        locale: locale
      })
    })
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
    var todayWeekText = ''
    if (this.data.weekKnown && this.data.currentWeek > 0) {
      weekRulerLabel = homeSchedule.getWeekRulerLabel(this.data.currentWeek, 20, locale)
      todayWeekText = weekRulerLabel
    }
    var todayDateText = homeSchedule.formatHomeDate(locale, this._now)
    var headerParts = computeHeaderParts(
      this._now,
      this.data.weekKnown ? this.data.currentWeek : 0,
      locale
    )
    var todayClasses = this.data.todayClasses
    var todayRows = this.data.todayRows
    var todayHeadline = ''
    var firstClass = this.data.firstClass
    var otherClasses = this.data.otherClasses
    var otherCountText = this.data.otherCountText
    var todayClassCount = this.data.todayClassCount
    if (this.data.scheduleLoaded) {
      var todayCol = homeSchedule.getBeijingDayIndex(this._now)
      if (Array.isArray(this.data.scheduleList) && this.data.scheduleList.length > 0) {
        todayClasses = this.data.scheduleList.filter(function (item) {
          return Number(item.column) === todayCol
        })
      }
      todayClassCount = todayClasses.length
      todayClassCountText = i18n.tReplace('index.todayClassCount', { count: todayClassCount })
      todayRows = homeSchedule.buildAgendaRows(todayClasses, locale)
      todayHeadline = homeSchedule.buildHeadline(todayClasses, locale)
      var summary = computeTodaySummary(this.data.scheduleList, this._now, locale)
      firstClass = summary.firstClass
      otherClasses = summary.otherClasses
      otherCountText = summary.otherCountText
    }
    var greetingText = computeGreeting({
      nickname: this.data.nickname,
      todayClassCount: todayClassCount,
      scheduleLoaded: this.data.scheduleLoaded,
      now: this._now,
      locale: locale
    })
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
        profileLabel: i18n.t('tabBar.profile'),
        footerNote: i18n.t('index.footerNote'),
        copyright: i18n.t('common.copyright'),
        rightsReserved: i18n.t('common.rightsReserved'),
        searchLabel: i18n.t('home.searchLabel'),
        searchPlaceholder: i18n.t('home.searchPlaceholder'),
        searchClear: i18n.t('home.searchClear'),
        categoryLabel: i18n.t('home.categoryLabel'),
        categoryAll: i18n.t('home.categoryAll'),
        categoryService: i18n.t('home.categoryService'),
        categoryLife: i18n.t('home.categoryLife'),
        nextClassTitle: i18n.t('home.nextClassTitle'),
        otherClasses: i18n.t('home.otherClasses'),
        openWeek: i18n.t('home.openWeek'),
        todayUnavailable: i18n.t('home.todayUnavailable'),
        todoTitle: i18n.t('home.todoTitle'),
        todoOpen: i18n.t('home.todoOpen'),
        entriesTitle: i18n.t('home.entriesTitle'),
        entriesEmpty: i18n.t('home.entriesEmpty'),
        sectionService: i18n.t('home.sectionService'),
        sectionLife: i18n.t('home.sectionLife')
      },
      categories: [
        { id: 'all', label: i18n.t('home.categoryAll') },
        { id: 'service', label: i18n.t('home.categoryService') },
        { id: 'life', label: i18n.t('home.categoryLife') }
      ],
      weekBadgeText: weekBadgeText,
      weekRulerLabel: weekRulerLabel,
      todayClassCountText: todayClassCountText,
      todayDateText: todayDateText,
      todayWeekText: todayWeekText,
      todayDayText: headerParts.dayText,
      todayDateKey: headerParts.dateKey,
      todayMonthText: headerParts.monthText,
      todayWeekdayText: headerParts.weekdayText,
      todayWeekSideText: headerParts.weekSideText,
      greetingText: greetingText,
      todayClasses: todayClasses,
      todayClassCount: todayClassCount,
      todayRows: todayRows,
      todayHeadline: todayHeadline,
      firstClass: firstClass,
      otherClasses: otherClasses,
      otherCountText: otherCountText,
      systemActions: getSystemActions()
    })
    this.refreshEntries()
    this.refreshChecklist()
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
        url:
          '/pages/newsDetail/newsDetail?mode=announcement&id=' +
          encodeURIComponent(String(notice.id))
      })
      return
    }
    wx.navigateTo({
      url: '/pages/inbox/inbox'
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

  selectCategory: function (event) {
    var category =
      event && event.currentTarget && event.currentTarget.dataset
        ? event.currentTarget.dataset.category
        : ''
    this.setData({ activeCategory: category || 'all' })
    this.refreshEntries()
  },

  refreshEntries: function () {
    var t = this.data.t || {}
    var list = homeChecklist.filterEntries(
      this.data.homeEntries,
      this.data.activeCategory,
      this.data.searchQuery
    )
    var sections = [
      {
        id: 'service',
        title: t.sectionService || '',
        items: list.filter(function (entry) {
          return entry.category === 'service'
        })
      },
      {
        id: 'life',
        title: t.sectionLife || '',
        items: list.filter(function (entry) {
          return entry.category === 'life'
        })
      }
    ].filter(function (section) {
      return section.items.length > 0
    })
    var entriesCountKey = list.length === 1 ? 'home.entriesCountOne' : 'home.entriesCount'
    this.setData({
      entries: list,
      entrySections: sections,
      entriesCountText: i18n.tReplace(entriesCountKey, { count: list.length }),
      entriesEmpty: list.length === 0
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
    var todoCountKey = items.length === 1 ? 'home.todoCountOne' : 'home.todoCount'
    this.setData({
      checklist: items,
      showChecklist: Boolean(this.data.todoLoading) || items.length > 0,
      todoCountText: items.length ? i18n.tReplace(todoCountKey, { count: items.length }) : ''
    })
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

    this.setData({
      todoLoading: true,
      checklist: [],
      showChecklist: true,
      todoCountText: ''
    })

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
          category: feature.category || (section.id === 'community' ? 'life' : 'service')
        })
      })
    })

    this.setData({
      homeSections: homeSections,
      homeEntries: entries
    })
    this.refreshEntries()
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
        page.refreshGreeting()
      })
      .catch(function () {
        page.setData({
          nickname: defaultNickname
        })
        page.refreshGreeting()
      })
  },

  applyScheduleFailure: function () {
    var failedText = i18n.t('common.loadFailed')
    this._scheduleDateKey = ''
    this._scheduleWeekKey = ''
    this.setData({
      scheduleLoaded: false,
      scheduleLoading: false,
      scheduleFailed: true,
      scheduleUnavailable: false,
      scheduleList: [],
      todayAgenda: [],
      todayClasses: [],
      todayRows: [],
      todayHeadline: '',
      firstClass: null,
      otherClasses: [],
      otherCountText: '',
      weekKnown: false,
      weekRuler: [],
      weekRulerLabel: '',
      todayWeekText: '',
      todayWeekSideText: '',
      todayClassCount: 0,
      weekBadgeText: failedText,
      todayClassCountText: failedText
    })
    this.refreshGreeting()
  },

  applyScheduleUnavailable: function () {
    this._scheduleDateKey = ''
    this._scheduleWeekKey = ''
    this.setData({
      scheduleLoaded: false,
      scheduleLoading: false,
      scheduleFailed: false,
      scheduleUnavailable: true,
      scheduleList: [],
      todayAgenda: [],
      todayClasses: [],
      todayRows: [],
      todayHeadline: '',
      firstClass: null,
      otherClasses: [],
      otherCountText: '',
      weekKnown: false,
      weekRuler: [],
      weekRulerLabel: '',
      todayWeekText: '',
      todayWeekSideText: '',
      todayClassCount: 0,
      weekBadgeText: '',
      todayClassCountText: ''
    })
    this.refreshGreeting()
  },

  applyScheduleSuccess: function (data) {
    var locale = i18n.getCurrentLocale()
    var rawWeek = data.week
    var weekKnown = rawWeek !== undefined && rawWeek !== null && Number(rawWeek) > 0
    var week = weekKnown ? Number(rawWeek) : 0
    var list = Array.isArray(data.scheduleList) ? data.scheduleList : []
    var dateState = computeDateState(this._now)
    var todayCol = homeSchedule.getBeijingDayIndex(this._now)
    var todayClasses = list.filter(function (item) {
      return Number(item.column) === todayCol
    })
    var todayRows = homeSchedule.buildAgendaRows(todayClasses, locale)
    var headline = homeSchedule.buildHeadline(todayClasses, locale)
    var ruler = weekKnown ? homeSchedule.buildWeekRuler(week, 20) : []
    var rulerLabel = weekKnown ? homeSchedule.getWeekRulerLabel(week, 20, locale) : ''
    var headerParts = computeHeaderParts(this._now, weekKnown ? week : 0, locale)
    var summary = computeTodaySummary(list, this._now, locale)
    var greetingText = computeGreeting({
      nickname: this.data.nickname,
      todayClassCount: todayClasses.length,
      scheduleLoaded: true,
      now: this._now,
      locale: locale
    })

    this._scheduleDateKey = dateState.dateKey
    this._scheduleWeekKey = dateState.weekKey

    this.setData({
      currentWeek: week,
      weekKnown: weekKnown,
      weekRuler: ruler,
      weekRulerLabel: rulerLabel,
      todayWeekText: rulerLabel,
      todayDateText: homeSchedule.formatHomeDate(locale, this._now),
      todayDayText: headerParts.dayText,
      todayDateKey: headerParts.dateKey,
      todayMonthText: headerParts.monthText,
      todayWeekdayText: headerParts.weekdayText,
      todayWeekSideText: headerParts.weekSideText,
      greetingText: greetingText,
      weekBadgeText: weekKnown ? i18n.tReplace('index.weekBadge', { week: week }) : '',
      scheduleList: list,
      todayAgenda: todayClasses.slice(0, 3),
      todayClasses: todayClasses,
      todayRows: todayRows,
      todayHeadline: headline,
      firstClass: summary.firstClass,
      otherClasses: summary.otherClasses,
      otherCountText: summary.otherCountText,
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
      var nextWeekHeader = computeHeaderParts(this._now, 0, locale)
      this._scheduleDateKey = ''
      this._scheduleWeekKey = ''
      this.setData({
        scheduleLoaded: false,
        scheduleLoading: true,
        scheduleFailed: false,
        scheduleUnavailable: false,
        scheduleList: [],
        todayAgenda: [],
        todayClasses: [],
        todayRows: [],
        todayHeadline: '',
        firstClass: null,
        otherClasses: [],
        otherCountText: '',
        todayClassCount: 0,
        todayClassCountText: '',
        weekKnown: false,
        weekRuler: [],
        weekRulerLabel: '',
        todayWeekText: '',
        todayWeekSideText: '',
        weekBadgeText: '',
        todayDateText: homeSchedule.formatHomeDate(locale, this._now),
        todayDayText: nextWeekHeader.dayText,
        todayDateKey: nextWeekHeader.dateKey,
        todayMonthText: nextWeekHeader.monthText,
        todayWeekdayText: nextWeekHeader.weekdayText,
        greetingText: computeGreeting({
          nickname: this.data.nickname,
          todayClassCount: 0,
          scheduleLoaded: false,
          now: this._now,
          locale: locale
        })
      })
      return { dateChanged: true, weekChanged: true }
    }

    if (this.data.scheduleLoaded && this._scheduleDateKey !== dateState.dateKey) {
      var list = Array.isArray(this.data.scheduleList) ? this.data.scheduleList : []
      var todayCol = homeSchedule.getBeijingDayIndex(this._now)
      var todayClasses = list.filter(function (item) {
        return Number(item.column) === todayCol
      })
      var todayRows = homeSchedule.buildAgendaRows(todayClasses, locale)
      var headline = homeSchedule.buildHeadline(todayClasses, locale)
      var headerParts = computeHeaderParts(
        this._now,
        this.data.weekKnown ? this.data.currentWeek : 0,
        locale
      )
      var summary = computeTodaySummary(list, this._now, locale)
      this._scheduleDateKey = dateState.dateKey
      this.setData({
        todayDateText: homeSchedule.formatHomeDate(locale, this._now),
        todayDayText: headerParts.dayText,
        todayDateKey: headerParts.dateKey,
        todayMonthText: headerParts.monthText,
        todayWeekdayText: headerParts.weekdayText,
        todayWeekSideText: headerParts.weekSideText,
        todayAgenda: todayClasses.slice(0, 3),
        todayClasses: todayClasses,
        todayRows: todayRows,
        todayHeadline: headline,
        firstClass: summary.firstClass,
        otherClasses: summary.otherClasses,
        otherCountText: summary.otherCountText,
        todayClassCount: todayClasses.length,
        todayClassCountText: i18n.tReplace('index.todayClassCount', {
          count: todayClasses.length
        }),
        greetingText: computeGreeting({
          nickname: this.data.nickname,
          todayClassCount: todayClasses.length,
          scheduleLoaded: true,
          now: this._now,
          locale: locale
        })
      })
      return { dateChanged: true, weekChanged: false }
    }

    if (this.data.todayDateKey && this.data.todayDateKey !== dateState.dateKey) {
      var refreshedHeader = computeHeaderParts(
        this._now,
        this.data.weekKnown ? this.data.currentWeek : 0,
        locale
      )
      this.setData({
        todayDateText: homeSchedule.formatHomeDate(locale, this._now),
        todayDayText: refreshedHeader.dayText,
        todayDateKey: refreshedHeader.dateKey,
        todayMonthText: refreshedHeader.monthText,
        todayWeekdayText: refreshedHeader.weekdayText,
        todayWeekSideText: refreshedHeader.weekSideText
      })
      this.refreshGreeting()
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
          if (!isStale()) {
            page.applyScheduleFailure()
          }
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
    var page = this
    this.setData({ hiddenFeatureIds: [] })
    if (typeof wx.onAppShow === 'function') {
      this._handleAppShow = function () {
        page.handleDateResume()
      }
      wx.onAppShow(this._handleAppShow)
    }
  },

  onHide: function () {
    this._isVisible = false
  },

  onUnload: function () {
    this._isVisible = false
    if (this._handleAppShow && typeof wx.offAppShow === 'function') {
      wx.offAppShow(this._handleAppShow)
      this._handleAppShow = null
    }
  },

  onShow: function () {
    this._isVisible = true
    themeUtil.applyTheme(this)
    tabBarUtil.syncTabBar(this, 0)
    this.syncScheduleForDate()
    this.refreshI18n()
    this.loadProfile()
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
