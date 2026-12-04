const utils = require('../../utils/util.js')
const campusApi = require('../../services/apis/campus.js')
var themeUtil = require('../../utils/theme')
var i18n = require('../../utils/i18n')
var scheduleLogic = require('../../utils/schedule.js')

var WEEK_TABS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

Page({
  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
  },
  data: {
    themeClass: '',
    fontStyle: '',
    t: {},
    index: 0,
    array: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    scheduleList: null,
    week: null,
    currentWeek: 0,
    weekKnown: false,
    weekRuler: [],
    weekRulerLabel: '',
    langClass: '',
    skeletonRows: [1, 2],
    days: [],
    dayItems: [],
    loading: true,
    loadFailed: false,
    unavailable: false,
    tabs: [],
    activeIndex: 0
  },

  refreshI18n: function () {
    var tabs = i18n.t('schedule.tabs')
    if (!Array.isArray(tabs) || tabs.length !== 7) {
      tabs = WEEK_TABS
    }
    var locale = i18n.getCurrentLocale()
    var rulerWeek = this.serverWeek || this.data.currentWeek
    var displayWeek = this.data.week !== null && this.data.week !== rulerWeek ? null : rulerWeek
    var scheduleCleared = this.data.loadFailed || this.data.unavailable
    var days = scheduleCleared
      ? []
      : scheduleLogic.buildScheduleDays(this.data.scheduleList, displayWeek, locale)
    var dayItems = scheduleCleared
      ? []
      : this.buildDayItems(this.data.scheduleList, this.data.activeIndex, locale)
    this.setData({
      tabs: tabs,
      langClass: locale === 'en' ? 'schedule--en' : '',
      days: days,
      dayItems: dayItems,
      t: {
        navTitle: i18n.t('schedule.navTitle'),
        title: i18n.t('schedule.title'),
        weekLabel: i18n.t('schedule.currentWeek'),
        weekRange: i18n.t('schedule.weekRange'),
        noClassesToday: i18n.t('schedule.noClassesToday'),
        firstClassToday: i18n.t('schedule.firstClassToday'),
        retry: i18n.t('schedule.retry'),
        unavailable: i18n.t('schedule.unavailable'),
        loadFailed: i18n.t('common.loadFailed')
      }
    })
    wx.setNavigationBarTitle({ title: this.data.t.navTitle })
  },

  formatWeekLabel: function (week) {
    return i18n.tReplace('schedule.currentWeek', { week: week })
  },

  formatWeekRange: function (min, max) {
    return i18n.tReplace('schedule.weekRange', { min: min, max: max })
  },

  buildDayItems: function (scheduleList, index, locale) {
    if (!scheduleList || !scheduleList[index]) {
      return []
    }
    return scheduleList[index].map(function (item, itemIndex) {
      const enriched = scheduleLogic.enrichScheduleItem(item, itemIndex, locale)
      if (locale === 'en') {
        enriched.sectionUnit = ''
      }
      return enriched
    })
  },

  refreshDay: function () {
    var locale = i18n.getCurrentLocale()
    this.setData({
      dayItems: this.buildDayItems(this.data.scheduleList, this.data.activeIndex, locale)
    })
  },

  bindPickerChange: function (e) {
    this.setData({
      week: parseInt(e.detail.value, 10) + 1,
      loading: true,
      loadFailed: false,
      unavailable: false
    })
    this.getDataList()
  },

  tabClick: function (e) {
    this.setData({
      activeIndex: Number(e.currentTarget.id)
    })
    this.refreshDay()
  },

  getDataList: function () {
    const generation = (this.requestGeneration = (this.requestGeneration || 0) + 1)
    const page = this
    const locale = i18n.getCurrentLocale()
    // Only an unscoped request reports the server's current week; a response to
    // a request made with a week parameter must never become the week baseline.
    const requestedWeek = this.data.week
    const unscopedRequest = !requestedWeek
    wx.showNavigationBarLoading()
    campusApi
      .getSchedule(requestedWeek)
      .then((result) => {
        if (page.unloaded || generation !== page.requestGeneration) return
        wx.hideNavigationBarLoading()
        if (!result.success) {
          page.setData({
            loading: false,
            loadFailed: true,
            days: [],
            weekRuler: [],
            weekRulerLabel: '',
            scheduleList: null,
            index: 0,
            dayItems: []
          })
          utils.showModal(i18n.t('common.queryFailed'), result.message)
          return
        }
        if (!result.data || !Array.isArray(result.data.scheduleList)) {
          page.setData({
            loading: false,
            unavailable: true,
            days: [],
            weekRuler: [],
            weekRulerLabel: '',
            scheduleList: null,
            index: 0,
            dayItems: []
          })
          return
        }

        const list = [[], [], [], [], [], [], []]
        result.data.scheduleList.forEach(function (item) {
          const column = Number(item.column)
          if (column >= 0 && column < 7) {
            list[column].push(item)
          }
        })

        const rawWeek = result.data.week
        const weekKnown = rawWeek !== undefined && rawWeek !== null && Number(rawWeek) > 0
        const weekValue = weekKnown ? Number(rawWeek) : null
        if (unscopedRequest && page.serverWeek === undefined && weekKnown) {
          page.serverWeek = weekValue
        }
        const rulerWeek = page.serverWeek || 0
        const highlightedWeek = weekValue !== null && rulerWeek === weekValue ? weekValue : null
        const days = scheduleLogic.buildScheduleDays(list, highlightedWeek, locale)
        const dayItems = page.buildDayItems(list, page.data.activeIndex, locale)
        const ruler = rulerWeek ? scheduleLogic.buildWeekRuler(rulerWeek, 20) : []
        const rulerLabel = rulerWeek ? scheduleLogic.getWeekRulerLabel(rulerWeek, 20, locale) : ''

        page.setData({
          index: weekValue ? weekValue - 1 : 0
        })

        page.setData({
          scheduleList: list,
          week: weekValue,
          currentWeek: rulerWeek || 0,
          weekKnown: Boolean(rulerWeek),
          weekRuler: ruler,
          weekRulerLabel: rulerLabel,
          days: days,
          dayItems: dayItems,
          loading: false,
          loadFailed: false,
          unavailable: false
        })
      })
      .catch((error) => {
        if (page.unloaded || generation !== page.requestGeneration) return
        wx.hideNavigationBarLoading()
        page.setData({
          loading: false,
          loadFailed: true,
          days: [],
          weekRuler: [],
          weekRulerLabel: '',
          scheduleList: null,
          index: 0,
          dayItems: []
        })
        utils.showModal(i18n.t('common.queryFailed'), error.message)
      })
  },

  retryLoad: function () {
    if (this.data.loading) {
      return
    }
    this.setData({
      loading: true,
      loadFailed: false,
      unavailable: false
    })
    this.getDataList()
  },

  onUnload: function () {
    this.unloaded = true
    this.requestGeneration = (this.requestGeneration || 0) + 1
    wx.hideNavigationBarLoading()
  },

  onLoad: function () {
    this.refreshI18n()
    this.setData({
      activeIndex: scheduleLogic.getBeijingDayIndex()
    })
    this.getDataList()
  },

  onShareAppMessage: function () {
    return {
      title: i18n.t('schedule.title'),
      path: '/pages/schedule/schedule'
    }
  }
})
