const utils = require('../../utils/util.js')
const campusApi = require('../../services/apis/campus.js')
var themeUtil = require('../../utils/theme')
var i18n = require('../../utils/i18n')
var scheduleLogic = require('../../utils/schedule.js')
const navLoading = require('../../utils/nav-loading.js')

var WEEK_TABS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// Every course of the week keeps one colour, and different courses get different ones.
function courseTones(scheduleList) {
  var tones = {}
  var count = 0
  ;(scheduleList || []).forEach(function (day) {
    ;(day || []).forEach(function (item) {
      var name = String((item && item.scheduleName) || '').trim()
      if (tones[name] === undefined) {
        tones[name] = (count % 8) + 1
        count += 1
      }
    })
  })
  return tones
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
    skeletonRows: [1, 2],
    days: [],
    dayItems: [],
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
    this.setData({
      tabs: tabs,
      days: days,
      dayItems: dayItems,
      array: scheduleLogic.buildWeekPickerOptions(
        this.data.weekUnknown,
        i18n.t('schedule.allWeeks')
      ),
      t: {
        navTitle: i18n.t('schedule.navTitle'),
        title: i18n.t('schedule.title'),
        weekLabel: i18n.t('index.weekBadge'),
        weekRange: i18n.t('schedule.weekRange'),
        noClassesToday: i18n.t('schedule.noClassesToday'),
        allWeeks: i18n.t('schedule.allWeeks'),
        weekUnknown: i18n.t('schedule.weekUnknown'),
        noClassesAllWeeks: i18n.t('schedule.noClassesAllWeeks'),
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
    var tones = courseTones(scheduleList)
    var courses = allWeeks
      ? scheduleLogic.orderAllWeeksDay(scheduleList[index])
      : scheduleList[index]
    return courses.map(function (item, itemIndex) {
      const enriched = scheduleLogic.enrichScheduleItem(item, itemIndex, locale, sectionTimes)
      if (locale === 'en') {
        enriched.sectionUnit = ''
      }
      enriched.toneIndex = tones[String(item.scheduleName || '').trim()]
      enriched.metaLine = String(item.scheduleTeacher || '').trim()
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
    this.setData({
      dayItems: dayItems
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
    navLoading.show()
    campusApi
      .getSchedule(requestedWeek)
      .then((result) => {
        if (page.unloaded || generation !== page.requestGeneration) return
        navLoading.hide()
        if (!result.success) {
          page.setData({
            loading: false,
            loadFailed: true,
            days: [],
            weekRuler: [],
            weekRulerLabel: '',
            scheduleList: null,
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
            dayItems: []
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
          loading: false,
          loadFailed: false,
          unavailable: false
        })
      })
      .catch((error) => {
        if (page.unloaded || generation !== page.requestGeneration) return
        navLoading.hide()
        page.setData({
          loading: false,
          loadFailed: true,
          days: [],
          weekRuler: [],
          weekRulerLabel: '',
          scheduleList: null,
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

  // Called by the switch between translation and original.
  reloadContent: function () {
    return this.getDataList()
  },

  onUnload: function () {
    this.unloaded = true
    this.requestGeneration = (this.requestGeneration || 0) + 1
    navLoading.hide()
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
