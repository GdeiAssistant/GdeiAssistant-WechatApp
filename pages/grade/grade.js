const utils = require('../../utils/util.js')
const campusApi = require('../../services/apis/campus.js')
var themeUtil = require('../../utils/theme')
var i18n = require('../../utils/i18n')

function formatGradeMeta(item, creditUnit) {
  if (!item || typeof item !== 'object') {
    return ''
  }
  var parts = []
  if (item.gradeType) {
    parts.push(String(item.gradeType).trim())
  }
  if (item.gradeCredit !== undefined && item.gradeCredit !== null && item.gradeCredit !== '') {
    var creditText = String(item.gradeCredit).trim()
    parts.push(creditUnit ? creditText + ' ' + creditUnit : creditText)
  }
  return parts.join(' · ')
}

function normalizeGradeRows(list, creditUnit) {
  if (!Array.isArray(list)) {
    return []
  }
  return list.map(function (item, idx) {
    if (!item || typeof item !== 'object') {
      return {
        rowKey: idx,
        gradeName: String(item === undefined || item === null ? '' : item),
        gradeScore: '',
        metaText: ''
      }
    }
    return {
      rowKey: item.gradeId || item.gradeName || idx,
      gradeName: item.gradeName || '',
      gradeScore: item.gradeScore !== undefined && item.gradeScore !== null ? String(item.gradeScore) : '',
      metaText: formatGradeMeta(item, creditUnit)
    }
  })
}

function sumCredits(list) {
  if (!Array.isArray(list) || !list.length) {
    return null
  }
  var total = 0
  var found = false
  list.forEach(function (item) {
    if (item && typeof item === 'object' && item.gradeCredit !== undefined && item.gradeCredit !== null && item.gradeCredit !== '') {
      var num = Number(item.gradeCredit)
      if (!isNaN(num) && num >= 0) {
        total += num
        found = true
      }
    }
  })
  if (!found) {
    return null
  }
  return Number.isInteger(total) ? String(total) : total.toFixed(1)
}

Page({
  onShow: function () {
    themeUtil.applyTheme(this)
    this.refreshI18n()
  },
  data: {
    themeClass: '',
    fontStyle: '',
    t: {},
    tabs: [],
    firstTermGradeList: null,
    secondTermGradeList: null,
    firstTermGPA: null,
    secondTermGPA: null,
    activeIndex: -1,
    activeTerm: 0,
    activeYearLabel: '',
    activeGradeRows: [],
    summaryLabel: '',
    summaryValue: '',
    summaryMeta: '',
    activeTermCountText: ''
  },

  rebuildActiveTermView: function () {
    var t = this.data.t || {}
    var isSecond = this.data.activeTerm === 1
    var rawList = isSecond ? this.data.secondTermGradeList : this.data.firstTermGradeList
    var rawGpa = isSecond ? this.data.secondTermGPA : this.data.firstTermGPA
    var loaded = Array.isArray(this.data.firstTermGradeList) && Array.isArray(this.data.secondTermGradeList)
    var rows = normalizeGradeRows(rawList, t.creditUnit || '')
    var tabs = Array.isArray(this.data.tabs) ? this.data.tabs : []
    var yearLabel = this.data.activeIndex >= 0 && tabs[this.data.activeIndex] ? tabs[this.data.activeIndex] : ''
    var courseCountText = i18n.tReplace('grade.courseCount', { count: rows.length })
    var credits = sumCredits(rawList)
    var hasGpa = rawGpa !== undefined && rawGpa !== null && String(rawGpa).trim() !== ''
    var summaryLabel = hasGpa
      ? t.termGpa || ''
      : isSecond
        ? t.secondTerm || ''
        : t.firstTerm || ''
    var summaryValue = hasGpa ? String(rawGpa) : String(rows.length)
    var metaParts = []
    if (credits !== null) {
      metaParts.push(i18n.tReplace('grade.creditCount', { credits: credits }))
    }
    metaParts.push(courseCountText)
    this.setData({
      activeYearLabel: yearLabel,
      activeGradeRows: rows,
      summaryLabel: loaded ? summaryLabel : '',
      summaryValue: loaded ? summaryValue : '',
      summaryMeta: loaded ? metaParts.join(' · ') : '',
      activeTermCountText: loaded ? courseCountText : ''
    })
  },

  refreshI18n: function () {
    var tabs = i18n.t('grade.tabs')
    if (!Array.isArray(tabs)) {
      tabs = []
    }
    this.setData({
      tabs: tabs,
      t: {
        navTitle: i18n.t('grade.navTitle'),
        title: i18n.t('grade.title'),
        firstTerm: i18n.t('grade.firstTerm'),
        secondTerm: i18n.t('grade.secondTerm'),
        termGpa: i18n.t('grade.termGpa'),
        coursesTitle: i18n.t('grade.coursesTitle'),
        creditUnit: i18n.t('grade.creditUnit'),
        emptyTerm: i18n.t('grade.emptyTerm')
      }
    })
    this.rebuildActiveTermView()
    wx.setNavigationBarTitle({ title: i18n.t('grade.navTitle') })
  },

  tabClick: function (e) {
    this.setData({
      activeIndex: Number(e.currentTarget.id)
    })
    this.getGrade()
  },

  termClick: function (e) {
    var term = Number(e.currentTarget.dataset.term)
    if (term !== 0 && term !== 1) {
      return
    }
    this.setData({
      activeTerm: term
    })
    this.rebuildActiveTermView()
  },

  getGrade: function () {
    const generation = (this.requestGeneration = (this.requestGeneration || 0) + 1)
    const page = this
    wx.showNavigationBarLoading()
    campusApi
      .getGrade(this.data.activeIndex)
      .then((result) => {
        if (page.unloaded || generation !== page.requestGeneration) return
        wx.hideNavigationBarLoading()
        if (result.success) {
          page.setData({
            firstTermGradeList: result.data.firstTermGradeList,
            secondTermGradeList: result.data.secondTermGradeList,
            firstTermGPA:
              result.data.firstTermGPA !== undefined ? result.data.firstTermGPA : null,
            secondTermGPA:
              result.data.secondTermGPA !== undefined ? result.data.secondTermGPA : null,
            activeIndex: result.data.year
          })
          page.rebuildActiveTermView()
        } else {
          utils.showModal(i18n.t('common.queryFailed'), result.message)
        }
      })
      .catch((error) => {
        if (page.unloaded || generation !== page.requestGeneration) return
        wx.hideNavigationBarLoading()
        utils.showModal(i18n.t('common.queryFailed'), error.message)
      })
  },

  onUnload: function () {
    this.unloaded = true
    this.requestGeneration = (this.requestGeneration || 0) + 1
    wx.hideNavigationBarLoading()
  },

  onLoad: function () {
    this.refreshI18n()
    this.getGrade()
  },

  onShareAppMessage: function () {
    return {
      title: i18n.t('grade.title'),
      path: '/pages/grade/grade'
    }
  }
})
