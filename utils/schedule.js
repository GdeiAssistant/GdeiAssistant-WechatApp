/**
 * Pure helpers for the home "teaching week" and timetable redesign.
 *
 * Everything here is deterministic and free of wx/Page globals so it can be
 * unit-tested in Node. Dates are always calculated in Beijing time (UTC+8),
 * never in the device time zone.
 */

const localeMessages = require('../locales/messages.generated.js')
const i18n = require('./i18n.js')

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000
const TOTAL_WEEKS = 20
const RULER_LABEL_WEEKS = [1, 5, 10, 15, 20]

function messagesFor(locale) {
  const normalized = i18n.normalizeLocale(locale || i18n.getCurrentLocale())
  return localeMessages[normalized] || localeMessages['zh-CN']
}

function readPath(root, key) {
  return key.split('.').reduce(function (obj, part) {
    return obj && obj[part] !== undefined ? obj[part] : null
  }, root)
}

function localize(locale, key, params) {
  const value = readPath(messagesFor(locale), key)
  if (typeof value !== 'string') {
    return ''
  }
  if (!params) {
    return value
  }
  return Object.keys(params).reduce(function (text, name) {
    return text.replace(new RegExp('\\{\\{' + name + '\\}\\}', 'g'), String(params[name]))
  }, value)
}

function toInstant(value) {
  if (value === undefined || value === null) {
    return Date.now()
  }
  return value instanceof Date ? value.getTime() : Number(value)
}

/**
 * Beijing calendar parts for an instant. `weekdayIndex` is Monday=0 .. Sunday=6
 * to match the timetable's `column` field.
 */
function getBeijingParts(instant) {
  const shifted = new Date(toInstant(instant) + BEIJING_OFFSET_MS)
  const weekday = shifted.getUTCDay()
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekdayIndex: (weekday + 6) % 7,
    dateKey:
      String(shifted.getUTCFullYear()) +
      '-' +
      String(shifted.getUTCMonth() + 1).padStart(2, '0') +
      '-' +
      String(shifted.getUTCDate()).padStart(2, '0')
  }
}

function getBeijingDayIndex(instant) {
  return getBeijingParts(instant).weekdayIndex
}

function addDays(parts, delta) {
  const shifted = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0) + delta * 24 * 60 * 60 * 1000
  )
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    dateKey:
      String(shifted.getUTCFullYear()) +
      '-' +
      String(shifted.getUTCMonth() + 1).padStart(2, '0') +
      '-' +
      String(shifted.getUTCDate()).padStart(2, '0')
  }
}

function getWeekdayLabels(locale) {
  return readPath(messagesFor(locale), 'schedule.tabs')
}

function isWeekKnown(week) {
  return week !== undefined && week !== null && Number(week) > 0
}

/**
 * Seven calendar days for the week containing `now` (Monday first).
 * When the server week is unknown the date numbers are deliberately blank;
 * only the weekday labels remain.
 */
function buildWeekDays(week, now, locale) {
  const known = isWeekKnown(week)
  const today = getBeijingParts(now)
  const monday = addDays(today, -today.weekdayIndex)
  const labels = getWeekdayLabels(locale)
  const days = []
  for (let index = 0; index < 7; index += 1) {
    const parts = addDays(monday, index)
    days.push({
      index: index,
      weekday: labels[index],
      date: known ? String(parts.day) : '',
      hasClasses: false
    })
  }
  return days
}

function countClassesForDay(scheduleList, index) {
  if (!Array.isArray(scheduleList)) {
    return 0
  }
  if (Array.isArray(scheduleList[index])) {
    return scheduleList[index].length
  }
  return scheduleList.filter(function (item) {
    return Number(item && item.column) === index
  }).length
}

function buildScheduleDays(scheduleList, week, locale) {
  const days = buildWeekDays(week, undefined, locale)
  days.forEach(function (day) {
    day.hasClasses = countClassesForDay(scheduleList, day.index) > 0
  })
  return days
}

function getScheduleStartRow(item) {
  if (!item || typeof item !== 'object') {
    return null
  }
  const fields = ['row', 'startRow', 'start', 'sectionStart', 'startSection']
  for (let i = 0; i < fields.length; i += 1) {
    const value = item[fields[i]]
    if (value !== undefined && value !== null && value !== '' && !isNaN(Number(value))) {
      return Number(value)
    }
  }
  const lesson = String(item.scheduleLesson || item.section || '')
  const range = lesson.match(/(\d+)\s*[-–—~至]\s*(\d+)/)
  if (range) {
    return Number(range[1]) - 1
  }
  const single = lesson.match(/(\d+)/)
  return single ? Number(single[1]) - 1 : null
}

function getScheduleLength(item) {
  if (!item || typeof item !== 'object') {
    return 1
  }
  const fields = ['length', 'sectionLength', 'span', 'rowSpan', 'count']
  for (let i = 0; i < fields.length; i += 1) {
    const value = item[fields[i]]
    if (value !== undefined && value !== null && value !== '' && Number(value) > 0) {
      return Number(value)
    }
  }
  const lesson = String(item.scheduleLesson || item.section || '')
  const range = lesson.match(/(\d+)\s*[-–—~至]\s*(\d+)/)
  if (range) {
    return Number(range[2]) - Number(range[1]) + 1
  }
  return 1
}

function sectionUnit(locale) {
  return localize(locale, 'schedule.sectionUnit') || '节'
}

function formatSectionRange(item) {
  const row = getScheduleStartRow(item)
  if (row === null || row === undefined || isNaN(Number(row))) {
    return ''
  }
  const start = Number(row) + 1
  const end = start + getScheduleLength(item) - 1
  return start === end ? String(start) : start + '–' + end
}

function formatSectionLabel(item, locale) {
  const range = formatSectionRange(item)
  if (!range) {
    return ''
  }
  const unit = sectionUnit(locale)
  return unit ? range + ' ' + unit : range
}

/**
 * Split a location at the last space: "海珠校区 教学楼 A101" -> building label
 * "海珠校区 教学楼" and code "A101". A location without a space is all code and
 * the small label is the localized word for "Room".
 */
function splitRoomPlate(location, locale) {
  const text = String(location === undefined || location === null ? '' : location)
    .trim()
    .replace(/\s+/g, ' ')
  if (!text) {
    return null
  }
  const lastSpace = text.lastIndexOf(' ')
  let label
  let code
  if (lastSpace > 0) {
    label = text.slice(0, lastSpace).trim()
    code = text.slice(lastSpace + 1).trim()
  } else {
    label = localize(locale, 'schedule.room') || '教室'
    code = text
  }
  if (!code) {
    return null
  }
  return { label: label, code: code }
}

function compareScheduleRows(left, right) {
  const leftRow = getScheduleStartRow(left)
  const rightRow = getScheduleStartRow(right)
  if (leftRow === null && rightRow === null) return 0
  if (leftRow === null) return 1
  if (rightRow === null) return -1
  return leftRow - rightRow
}

function firstClassRoom(classes) {
  const first = classes.reduce(function (best, item) {
    if (!best) return item
    return compareScheduleRows(item, best) < 0 ? item : best
  }, null)
  return first ? first.scheduleLocation || first.location || first.room || '' : ''
}

function buildHeadline(classes, locale) {
  const count = classes.length
  if (count === 0) {
    return localize(locale, 'index.headlineNoClasses') || '今天没有课'
  }
  const room = String(firstClassRoom(classes)).trim()
  let key = 'index.headlineWithRoom'
  if (!room) {
    key = count === 1 ? 'index.headlineOneNoRoom' : 'index.headlineNoRoom'
  } else if (count === 1) {
    key = 'index.headlineOneWithRoom'
  }
  return (
    localize(locale, key, { count: count, room: room }) ||
    localize('zh-CN', key, { count: count, room: room })
  )
}

function getWeekRulerLabel(week, totalWeeks, locale) {
  return (
    localize(locale, 'index.weekRulerLabel', { week: week, total: totalWeeks || TOTAL_WEEKS }) ||
    '第 ' + week + ' 周，共 ' + (totalWeeks || TOTAL_WEEKS) + ' 周'
  )
}

function buildWeekRuler(currentWeek, totalWeeks) {
  const total = Number(totalWeeks) > 0 ? Number(totalWeeks) : TOTAL_WEEKS
  const current = Number(currentWeek) || 0
  if (current <= 0) {
    return []
  }
  const ticks = []
  for (let i = 1; i <= total; i += 1) {
    ticks.push({
      week: i,
      state: i < current ? 'past' : i === current ? 'current' : 'future',
      label: RULER_LABEL_WEEKS.indexOf(i) !== -1 ? String(i) : ''
    })
  }
  return ticks
}

function enrichScheduleItem(item, index, locale) {
  return Object.assign({}, item, {
    sectionRange: formatSectionRange(item),
    sectionUnit: sectionUnit(locale),
    roomPlate: splitRoomPlate(item && item.scheduleLocation, locale),
    rowKey: index,
    isFirst: false
  })
}

function buildAgendaRows(classes, locale) {
  if (!Array.isArray(classes)) {
    return []
  }
  const sorted = classes
    .map(function (item, index) {
      return { item: item, index: index }
    })
    .sort(function (left, right) {
      const byRow = compareScheduleRows(left.item, right.item)
      return byRow === 0 ? left.index - right.index : byRow
    })
    .map(function (entry) {
      return entry.item
    })
  return sorted.map(function (item, index) {
    const enriched = enrichScheduleItem(item, index, locale)
    enriched.isFirst = index === 0
    return enriched
  })
}

function formatHomeDate(locale) {
  const parts = getBeijingParts()
  const weekday = getWeekdayLabels(locale)[parts.weekdayIndex]
  const template =
    localize(locale, 'index.todayDateFormat') || '{{month}} 月 {{day}} 日 · {{weekday}}'
  return template
    .replace(/\{\{month\}\}/g, String(parts.month))
    .replace(/\{\{day\}\}/g, String(parts.day))
    .replace(/\{\{weekday\}\}/g, weekday)
}

module.exports = {
  getBeijingParts: getBeijingParts,
  getBeijingDayIndex: getBeijingDayIndex,
  buildWeekDays: buildWeekDays,
  buildScheduleDays: buildScheduleDays,
  splitRoomPlate: splitRoomPlate,
  formatSectionRange: formatSectionRange,
  formatSectionLabel: formatSectionLabel,
  buildHeadline: buildHeadline,
  buildWeekRuler: buildWeekRuler,
  getWeekRulerLabel: getWeekRulerLabel,
  enrichScheduleItem: enrichScheduleItem,
  buildAgendaRows: buildAgendaRows,
  formatHomeDate: formatHomeDate
}
