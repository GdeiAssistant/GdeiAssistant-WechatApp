// Synthetic school without a term calendar. Signing in with this account makes
// GET /api/schedule behave like the backend for such schools: no week -> every
// course with `week: 0`; week=N -> only the courses of week N.
var data = require('./mock-data.js')

var SCHOOL_ID = 'example'
var ACCOUNT = {
  username: 'example-school',
  password: data.MOCK_ACCOUNT_DATA.password
}

// [template course index, placement]; the first two share Monday sections 1-2
// in different week ranges.
var LAYOUT = [
  [0, { minScheduleWeek: 1, maxScheduleWeek: 8 }],
  [1, { column: 0, row: 0, length: 2, minScheduleWeek: 9, maxScheduleWeek: 16 }],
  [2, { column: 2, row: 2, length: 2, minScheduleWeek: 1, maxScheduleWeek: 16 }],
  [3, { minScheduleWeek: 3, maxScheduleWeek: 12 }],
  [5, { column: 4, minScheduleWeek: 10, maxScheduleWeek: 12 }]
]

function isExampleAccount(username, password) {
  return username === ACCOUNT.username && password === ACCOUNT.password
}

function getSchedule(locale) {
  var template = data.getScheduleTemplate(locale)
  return LAYOUT.map(function (entry) {
    var course = Object.assign({}, template[entry[0]], entry[1])
    if (entry[1].row !== undefined) {
      // Keep the section label in step with the new placement.
      var sameRow = template.filter(function (item) {
        return item.row === course.row
      })[0]
      if (sameRow) course.scheduleLesson = sameRow.scheduleLesson
    }
    return course
  })
}

function handleSchedule(query, utils) {
  var week = query && query.week ? Number(query.week) : 0
  var courses = getSchedule(utils.currentLocale && utils.currentLocale())
  return utils.resolveWithDelay(
    utils.buildSuccess({
      week: week,
      scheduleList: week
        ? courses.filter(function (course) {
            return week >= course.minScheduleWeek && week <= course.maxScheduleWeek
          })
        : courses
    })
  )
}

module.exports = {
  SCHOOL_ID: SCHOOL_ID,
  ACCOUNT: ACCOUNT,
  isExampleAccount: isExampleAccount,
  getSchedule: getSchedule,
  handleSchedule: handleSchedule
}
