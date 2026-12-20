const utils = require('../../utils/util.js')
const campusApi = require('../../services/apis/campus.js')
var themeUtil = require('../../utils/theme')
var i18n = require('../../utils/i18n')
var scheduleLogic = require('../../utils/schedule.js')

var WEEK_TABS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function courseToneIndex(item, fallbackIndex) {
  var name = String((item && item.scheduleName) || '').trim()
  if (!name) {
    return (fallbackIndex % 8) + 1
  }
  var hash = 0
  for (var i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % 997
  }
  return (hash % 8) + 1
}

function buildCourseMetaLine(item) {
  var parts = []
  var location = String((item && (item.scheduleLocation || item.location)) || '').trim()
  var teacher = String((item && item.scheduleTeacher) || '').trim()
  if (location) parts.push(location)
  if (teacher) parts.push(teacher)
  return parts.join(' · ')
}

Page({
  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
    this.loadSectionTimes()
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
    // weekUnknown: the server answered `week: 0` (no school calendar), so the picker
    // offers "All weeks"; allWeeks: the current view holds every course of the term.
    weekUnknown: false,
    allWeeks: false,
    weekRuler: [],
    weekRulerLabel: '',
    langClass: '',
    skeletonRows: [1, 2],
    days: [],
    dayItems: [],
    selectedDayTitle: '',
    selectedDayMeta: '',
    loading: true,
    loadFailed: false,
    unavailable: false,
    tabs: [],
    activeIndex: 0
  },

  loadSectionTimes: function () {
    if (this._sectionTimes || this._sectionTimesLoading) {
      return
    }
    if (typeof campusApi.getSectionTimes !== 'function') {
      return
    }
    var page = this
    page._sectionTimesLoading = true
    try {
      Promise.resolve(campusApi.getSectionTimes())
        .then(function (result) {
          page._sectionTimesLoading = false
          if (page.unloaded) return
          if (result && result.success && scheduleLogic.isValidSectionTimes(result.data)) {
            page._sectionTimes = result.data
            if (page.data.scheduleList) {
              page.refreshDay()
            }
          }
        })
        .catch(function () {
          page._sectionTimesLoading = false
        })
    } catch (error) {
      page._sectionTimesLoading = false
    }
  },

  computeSelectedDayHeader: function (days, activeIndex, dayItems, tabs) {
    var activeDay = Array.isArray(days) && days[activeIndex] ? days[activeIndex] : null
    var weekday = activeDay
      ? activeDay.weekday
      : Array.isArray(tabs) && tabs[activeIndex]
        ? tabs[activeIndex]
        : ''
    var title = activeDay && activeDay.date ? weekday + ' · ' + activeDay.date : weekday
    var count = Array.isArray(dayItems) ? dayItems.length : 0
    var meta = count > 0 ? i18n.tReplace('index.todayClassCount', { count: count }) : ''
    return {
      selectedDayTitle: title,
      selectedDayMeta: meta
    }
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
      : this.buildDayItems(
          this.data.scheduleList,
          this.data.activeIndex,
          locale,
          this.data.allWeeks
        )
    var dayHeader = this.computeSelectedDayHeader(days, this.data.activeIndex, dayItems, tabs)
    this.setData({
      tabs: tabs,
      langClass: locale === 'en' ? 'schedule--en' : '',
      days: days,
      dayItems: dayItems,
      selectedDayTitle: dayHeader.selectedDayTitle,
      selectedDayMeta: dayHeader.selectedDayMeta,
      array: scheduleLogic.buildWeekPickerOptions(
        this.data.weekUnknown,
        i18n.t('schedule.allWeeks')
      ),
      t: {
        navTitle: i18n.t('schedule.navTitle'),
        title: i18n.t('schedule.title'),
        weekLabel: i18n.t('schedule.currentWeek'),
        weekRange: i18n.t('schedule.weekRange'),
        noClassesToday: i18n.t('schedule.noClassesToday'),
        allWeeks: i18n.t('schedule.allWeeks'),
        weekUnknown: i18n.t('schedule.weekUnknown'),
        noClassesAllWeeks: i18n.t('schedule.noClassesAllWeeks'),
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

  buildDayItems: function (scheduleList, index, locale, allWeeks) {
    if (!scheduleList || !scheduleList[index]) {
      return []
    }
    var sectionTimes = this._sectionTimes
    var courses = allWeeks
      ? scheduleLogic.orderAllWeeksDay(scheduleList[index])
      : scheduleList[index]
    return courses.map(function (item, itemIndex) {
      const enriched = scheduleLogic.enrichScheduleItem(item, itemIndex, locale, sectionTimes)
      if (locale === 'en') {
        enriched.sectionUnit = ''
      }
      // No "first class today" in the all-weeks view: it does not describe one day.
      enriched.isFirst = !allWeeks && itemIndex === 0
      enriched.toneIndex = courseToneIndex(item, itemIndex)
      enriched.metaLine = buildCourseMetaLine(item)
      return enriched
    })
  },

  refreshDay: function () {
    var locale = i18n.getCurrentLocale()
    var dayItems = this.buildDayItems(
      this.data.scheduleList,
      this.data.activeIndex,
      locale,
      this.data.allWeeks
    )
    var dayHeader = this.computeSelectedDayHeader(
      this.data.days,
      this.data.activeIndex,
      dayItems,
      this.data.tabs
    )
    this.setData({
      dayItems: dayItems,
      selectedDayTitle: dayHeader.selectedDayTitle,
      selectedDayMeta: dayHeader.selectedDayMeta
    })
  },

  bindPickerChange: function (e) {
    this.setData({
      week: scheduleLogic.weekForPickerIndex(parseInt(e.detail.value, 10), this.data.weekUnknown),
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
            dayItems: [],
            selectedDayTitle: '',
            selectedDayMeta: ''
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
            dayItems: [],
            selectedDayTitle: '',
            selectedDayMeta: ''
          })
          return
        }

        const list = scheduleLogic.groupCoursesByColumn(result.data.scheduleList)

        const rawWeek = result.data.week
        const allWeeks = scheduleLogic.isAllWeeks(rawWeek)
        const weekUnknown = page.data.weekUnknown || allWeeks
        const weekKnown = rawWeek !== undefined && rawWeek !== null && Number(rawWeek) > 0
        const weekValue = weekKnown ? Number(rawWeek) : null
        if (unscopedRequest && page.serverWeek === undefined && weekKnown) {
          page.serverWeek = weekValue
        }
        const rulerWeek = page.serverWeek || 0
        const highlightedWeek = weekValue !== null && rulerWeek === weekValue ? weekValue : null
        const days = scheduleLogic.buildScheduleDays(list, highlightedWeek, locale)
        const dayItems = page.buildDayItems(list, page.data.activeIndex, locale, allWeeks)
        const dayHeader = page.computeSelectedDayHeader(
          days,
          page.data.activeIndex,
          dayItems,
          page.data.tabs
        )
        const ruler = rulerWeek ? scheduleLogic.buildWeekRuler(rulerWeek, 20) : []
        const rulerLabel = rulerWeek ? scheduleLogic.getWeekRulerLabel(rulerWeek, 20, locale) : ''

        page.setData({
          array: scheduleLogic.buildWeekPickerOptions(weekUnknown, i18n.t('schedule.allWeeks')),
          index: scheduleLogic.pickerIndexForWeek(allWeeks ? 0 : weekValue, weekUnknown)
        })

        page.setData({
          scheduleList: list,
          week: weekValue,
          currentWeek: rulerWeek || 0,
          weekKnown: Boolean(rulerWeek),
          weekUnknown: weekUnknown,
          allWeeks: allWeeks,
          weekRuler: ruler,
          weekRulerLabel: rulerLabel,
          days: days,
          dayItems: dayItems,
          selectedDayTitle: dayHeader.selectedDayTitle,
          selectedDayMeta: dayHeader.selectedDayMeta,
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
          dayItems: [],
          selectedDayTitle: '',
          selectedDayMeta: ''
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
    this.loadSectionTimes()
    this.getDataList()
  },

  onShareAppMessage: function () {
    return {
      title: i18n.t('schedule.title'),
      path: '/pages/schedule/schedule'
    }
  }
})
