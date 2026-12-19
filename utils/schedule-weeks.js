/**
 * Week scope of the timetable.
 *
 * `GET /api/schedule` answers `week: 0` when the school calendar is unknown: the
 * list then holds every course of the term ("all weeks"). An explicit `week=N`
 * (N >= 1) still answers that week only. Pure helpers, testable in Node.
 */

const sections = require('./course-sections.js')

const ALL_WEEKS = 0
const TOTAL_WEEKS = 20

function isAllWeeks(week) {
  return week !== undefined && week !== null && week !== '' && Number(week) === ALL_WEEKS
}

/** A real teaching week (1..20) for forms and requests; 1 when the week is unknown. */
function defaultWeek(week) {
  const value = Number(week)
  return Number.isInteger(value) && value >= 1 && value <= TOTAL_WEEKS ? value : 1
}

/** Query parameters for GET /api/schedule: no `week` for the current or all-weeks view. */
function scheduleWeekParams(week) {
  const value = Number(week)
  return Number.isInteger(value) && value >= 1 ? { week: value } : {}
}

/** Week picker entries; "All weeks" comes first only when the current week is unknown. */
function buildWeekPickerOptions(includeAllWeeks, allWeeksLabel) {
  const options = []
  for (let week = 1; week <= TOTAL_WEEKS; week += 1) {
    options.push(week)
  }
  return includeAllWeeks ? [allWeeksLabel].concat(options) : options
}

/** Week requested for a picker index; ALL_WEEKS for the leading "All weeks" entry. */
function weekForPickerIndex(index, includeAllWeeks) {
  const value = Number(index) || 0
  return includeAllWeeks ? value : value + 1
}

function pickerIndexForWeek(week, includeAllWeeks) {
  if (includeAllWeeks) {
    return isAllWeeks(week) ? 0 : defaultWeek(week)
  }
  return week ? Number(week) - 1 : 0
}

/** Seven Monday-first columns from the flat list the API returns. */
function groupCoursesByColumn(scheduleList) {
  const columns = [[], [], [], [], [], [], []]
  ;(Array.isArray(scheduleList) ? scheduleList : []).forEach(function (item) {
    const column = Number(item && item.column)
    if (column >= 0 && column < 7) {
      columns[column].push(item)
    }
  })
  return columns
}

/**
 * Order one day of the all-weeks view by start section, then by first week, so
 * courses sharing a slot in different week ranges sit next to each other.
 */
function orderAllWeeksDay(courses) {
  if (!Array.isArray(courses)) {
    return []
  }
  function rowOf(item) {
    const row = sections.getScheduleStartRow(item)
    return row === null ? Infinity : row
  }
  function firstWeekOf(item) {
    const value = Number(item && item.minScheduleWeek)
    return Number.isFinite(value) ? value : Infinity
  }
  return courses
    .map(function (item, index) {
      return { item: item, index: index }
    })
    .sort(function (left, right) {
      const byRow = rowOf(left.item) - rowOf(right.item)
      if (byRow) return byRow
      const byWeek = firstWeekOf(left.item) - firstWeekOf(right.item)
      return byWeek || left.index - right.index
    })
    .map(function (entry) {
      return entry.item
    })
}

/**
 * Home today card outcome for a schedule response: 'loaded', 'unavailable' (no
 * data, or all weeks because the current week is unknown) or 'failed'.
 */
function homeScheduleOutcome(result) {
  if (!result || !result.success) {
    return 'failed'
  }
  if (!result.data || isAllWeeks(result.data.week)) {
    return 'unavailable'
  }
  return 'loaded'
}

module.exports = {
  ALL_WEEKS: ALL_WEEKS,
  isAllWeeks: isAllWeeks,
  defaultWeek: defaultWeek,
  scheduleWeekParams: scheduleWeekParams,
  buildWeekPickerOptions: buildWeekPickerOptions,
  weekForPickerIndex: weekForPickerIndex,
  pickerIndexForWeek: pickerIndexForWeek,
  groupCoursesByColumn: groupCoursesByColumn,
  orderAllWeeksDay: orderAllWeeksDay,
  homeScheduleOutcome: homeScheduleOutcome
}
