const endpoints = require('../endpoints.js')
const { request } = require('../request.js')
const auth = require('../auth.js')
const dataSource = require('../data-source.js')
const { isValidSectionTimes, scheduleWeekParams } = require('../../utils/schedule.js')

let sectionTimesCache = null
let sectionTimesInflight = null

function currentSectionTimesScopeKey() {
  const token = typeof auth.getSessionToken === 'function' ? auth.getSessionToken() : ''
  const mode =
    typeof dataSource.getDataSourceMode === 'function' ? dataSource.getDataSourceMode() : ''
  return `${mode}:${token}`
}

function clearSectionTimesCache() {
  sectionTimesCache = null
  sectionTimesInflight = null
}

function getGrade(year) {
  return request({
    url: endpoints.campus.grade,
    method: 'GET',
    authRequired: true,
    data: typeof year === 'number' && year >= 0 ? { year } : {}
  })
}

function getSchedule(week) {
  return request({
    url: endpoints.campus.schedule,
    method: 'GET',
    authRequired: true,
    data: scheduleWeekParams(week)
  })
}

function getSectionTimes() {
  const scopeKey = currentSectionTimesScopeKey()
  if (sectionTimesCache && sectionTimesCache.scopeKey === scopeKey) {
    return Promise.resolve(sectionTimesCache.result)
  }
  if (sectionTimesInflight && sectionTimesInflight.scopeKey === scopeKey) {
    return sectionTimesInflight.promise
  }

  const promise = request({
    url: endpoints.campus.sectionTimes,
    method: 'GET',
    authRequired: true
  })
    .then((result) => {
      if (sectionTimesInflight && sectionTimesInflight.promise === promise) {
        sectionTimesInflight = null
      }
      if (result && result.success && isValidSectionTimes(result.data)) {
        sectionTimesCache = {
          scopeKey: scopeKey,
          result: result
        }
      }
      return result
    })
    .catch((error) => {
      if (sectionTimesInflight && sectionTimesInflight.promise === promise) {
        sectionTimesInflight = null
      }
      throw error
    })

  sectionTimesInflight = {
    scopeKey: scopeKey,
    promise: promise
  }
  return promise
}

function getCardInfo() {
  return request({
    url: endpoints.campus.cardInfo,
    method: 'GET',
    authRequired: true
  })
}

function getCardBill(year, month, date) {
  return request({
    url: endpoints.campus.cardBill,
    method: 'POST',
    readsContent: true,
    authRequired: true,
    data: { year, month, date }
  })
}

function evaluate(directSubmit) {
  return request({
    url: endpoints.campus.evaluate,
    method: 'POST',
    authRequired: true,
    data: { directSubmit: directSubmit }
  })
}

function setCardLost(cardPassword) {
  return request({
    url: endpoints.campus.cardLost,
    method: 'POST',
    authRequired: true,
    data: { cardPassword }
  })
}

module.exports = {
  getGrade,
  getSchedule,
  getSectionTimes,
  clearSectionTimesCache,
  getCardInfo,
  getCardBill,
  evaluate,
  setCardLost
}
