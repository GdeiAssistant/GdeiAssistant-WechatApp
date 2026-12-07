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
  const hour = shifted.getUTCHours()
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: hour,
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

function getBeijingWeekKey(instant) {
  const parts = getBeijingParts(instant)
  return addDays(parts, -parts.weekdayIndex).dateKey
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

function parseClockTime(value) {
  if (typeof value !== 'string') {
    return null
  }
  const match = value.trim().match(/^(\d{2}):(\d{2})$/)
  if (!match) {
    return null
  }
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null
  }
  return {
    hour: hour,
    minute: minute,
    totalMinutes: hour * 60 + minute,
    text: match[1] + ':' + match[2]
  }
}

function buildDefaultCampusPeriodMap(sectionTimes) {
  if (!sectionTimes || typeof sectionTimes !== 'object') {
    return null
  }
  const defaultCampusId = sectionTimes.defaultCampus
  const campuses = sectionTimes.campuses
  if (!defaultCampusId || !Array.isArray(campuses) || campuses.length === 0) {
    return null
  }
  const campus = campuses.find(function (item) {
    return item && item.id === defaultCampusId
  })
  if (!campus || !Array.isArray(campus.periods) || campus.periods.length === 0) {
    return null
  }
  const periodMap = {}
  let count = 0
  campus.periods.forEach(function (period) {
    if (!period || typeof period !== 'object') {
      return
    }
    const num = Number(period.number)
    const startTime = parseClockTime(period.start)
    const endTime = parseClockTime(period.end)
    if (!Number.isInteger(num) || num <= 0 || !startTime || !endTime) {
      return
    }
    if (startTime.totalMinutes >= endTime.totalMinutes) {
      return
    }
    periodMap[num] = {
      number: num,
      start: startTime.text,
      end: endTime.text,
      startTime: startTime,
      endTime: endTime
    }
    count += 1
  })
  return count > 0 ? periodMap : null
}

function resolveCourseTimes(item, periodMap) {
  if (!periodMap) {
    return null
  }
  const startRow = getScheduleStartRow(item)
  if (startRow === null || startRow < 0) {
    return null
  }
  const length = getScheduleLength(item)
  const firstNum = startRow + 1
  const lastNum = startRow + length
  for (let periodNum = firstNum; periodNum <= lastNum; periodNum += 1) {
    if (!periodMap[periodNum]) {
      return null
    }
  }
  const firstPeriod = periodMap[firstNum]
  const lastPeriod = periodMap[lastNum]
  return {
    start: firstPeriod.start,
    end: lastPeriod.end,
    startTime: firstPeriod.startTime,
    endTime: lastPeriod.endTime
  }
}

function beijingClockInstant(parts, clockTime) {
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    clockTime.hour - 8,
    clockTime.minute,
    0,
    0
  )
}

function enrichScheduleItem(item, index, locale, sectionTimes) {
  const periodMap = buildDefaultCampusPeriodMap(sectionTimes)
  const courseTimes = resolveCourseTimes(item, periodMap)
  return Object.assign({}, item, {
    sectionRange: formatSectionRange(item),
    sectionUnit: sectionUnit(locale),
    startTime: courseTimes ? courseTimes.start : '',
    endTime: courseTimes ? courseTimes.end : '',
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

function formatHomeDate(locale, now) {
  const parts = getBeijingParts(now)
  const weekday = getWeekdayLabels(locale)[parts.weekdayIndex]
  const template =
    localize(locale, 'index.todayDateFormat') || '{{month}} 月 {{day}} 日 · {{weekday}}'
  return template
    .replace(/\{\{month\}\}/g, String(parts.month))
    .replace(/\{\{day\}\}/g, String(parts.day))
    .replace(/\{\{weekday\}\}/g, weekday)
}

function formatMoreClassesCount(count, locale) {
  const n = Number(count) || 0
  if (n <= 0) {
    return ''
  }
  const key = n === 1 ? 'home.moreClassesOne' : 'home.moreClassesOther'
  return localize(locale, key, { count: n }) || localize('zh-CN', key, { count: n })
}

function formatCourseMetaLine(item, locale) {
  const parts = []
  const location = String((item && (item.scheduleLocation || item.location)) || '').trim()
  const teacher = String((item && item.scheduleTeacher) || '').trim()
  const range = formatSectionRange(item)
  const sectionText = range
    ? localize(locale, 'home.sectionPrefix', { range: range }) || '第 ' + range + ' 节'
    : ''
  if (location) parts.push(location)
  if (teacher) parts.push(teacher)
  if (sectionText) parts.push(sectionText)
  return parts.join(' · ')
}

function classesForColumn(scheduleList, columnIndex) {
  if (!Array.isArray(scheduleList)) {
    return []
  }
  if (Array.isArray(scheduleList[columnIndex])) {
    return scheduleList[columnIndex]
  }
  return scheduleList.filter(function (item) {
    return item && Number(item.column) === columnIndex
  })
}

function toFirstCourseCard(row, locale, courseTimes) {
  const hasStart = courseTimes && courseTimes.start
  const eyebrow = hasStart
    ? localize(locale, 'home.nextClassWithTime', { start: courseTimes.start }) ||
      '下一节课 · ' + courseTimes.start
    : courseTimes
      ? localize(locale, 'home.nextClassUpcoming') || '下一节课'
      : localize(locale, 'home.nextClassTitle') || '今日第一节'
  return {
    scheduleName: String((row && row.scheduleName) || '').trim(),
    eyebrow: eyebrow,
    metaLine: formatCourseMetaLine(row, locale),
    roomCode: row && row.roomPlate ? row.roomPlate.code : '',
    sectionRange: row ? row.sectionRange : ''
  }
}

function toOtherCourseRow(row, index, locale) {
  const sectionLabel = formatSectionLabel(row, locale)
  const scheduleName = String((row && row.scheduleName) || '').trim()
  const location = String((row && (row.scheduleLocation || row.location)) || '').trim()
  return {
    rowKey: index,
    sectionLabel: sectionLabel,
    scheduleName: scheduleName,
    summary: [sectionLabel, scheduleName].filter(Boolean).join(' '),
    location: location,
    roomCode: row && row.roomPlate ? row.roomPlate.code : ''
  }
}

/**
 * Pick today's course card state for Home v4 in Beijing time:
 * - When `sectionTimes` provides valid times for the default campus and every
 *   one of today's courses has known period times, "下一节课" is the first
 *   course whose end time is after `now`; when all have ended, `allClassesEnded`
 *   is true and `firstClass` is null.
 * - When `sectionTimes` is absent/invalid or any period of today's courses has
 *   no known time, fall back to today's earliest course ("今日第一节") in
 *   section order.
 */
function selectTodayCourseSummary(scheduleList, now, locale, sectionTimes) {
  const nowMs = toInstant(now)
  const parts = getBeijingParts(nowMs)
  const weekKey = getBeijingWeekKey(nowMs)
  const todayRows = buildAgendaRows(classesForColumn(scheduleList, parts.weekdayIndex), locale)

  if (todayRows.length === 0) {
    return {
      firstClass: null,
      otherClasses: [],
      otherCountText: '',
      todayCount: 0,
      allClassesEnded: false,
      nextReevaluateAt: null,
      dateKey: parts.dateKey,
      weekKey: weekKey
    }
  }

  const periodMap = buildDefaultCampusPeriodMap(sectionTimes)
  let resolvedTimes = null
  if (periodMap) {
    const candidateTimes = todayRows.map(function (row) {
      return resolveCourseTimes(row, periodMap)
    })
    if (
      candidateTimes.every(function (entry) {
        return entry !== null
      })
    ) {
      resolvedTimes = candidateTimes
    }
  }

  if (resolvedTimes) {
    let nextIndex = -1
    let nextEndInstant = null
    for (let i = 0; i < todayRows.length; i += 1) {
      const endInstant = beijingClockInstant(parts, resolvedTimes[i].endTime)
      if (endInstant > nowMs) {
        nextIndex = i
        nextEndInstant = endInstant
        break
      }
    }

    if (nextIndex === -1) {
      return {
        firstClass: null,
        otherClasses: [],
        otherCountText: '',
        todayCount: todayRows.length,
        allClassesEnded: true,
        nextReevaluateAt: null,
        dateKey: parts.dateKey,
        weekKey: weekKey
      }
    }

    const upcomingOther = todayRows.slice(nextIndex + 1).map(function (row, index) {
      return toOtherCourseRow(row, index, locale)
    })

    return {
      firstClass: toFirstCourseCard(todayRows[nextIndex], locale, resolvedTimes[nextIndex]),
      otherClasses: upcomingOther,
      otherCountText: formatMoreClassesCount(upcomingOther.length, locale),
      todayCount: todayRows.length,
      allClassesEnded: false,
      nextReevaluateAt: nextEndInstant,
      dateKey: parts.dateKey,
      weekKey: weekKey
    }
  }

  const otherClasses = todayRows.slice(1).map(function (row, index) {
    return toOtherCourseRow(row, index, locale)
  })

  return {
    firstClass: toFirstCourseCard(todayRows[0], locale, null),
    otherClasses: otherClasses,
    otherCountText: formatMoreClassesCount(otherClasses.length, locale),
    todayCount: todayRows.length,
    allClassesEnded: false,
    nextReevaluateAt: null,
    dateKey: parts.dateKey,
    weekKey: weekKey
  }
}

function formatHomeHeaderParts(now, week, totalWeeks, locale) {
  const parts = getBeijingParts(now)
  const months = readPath(messagesFor(locale), 'home.months')
  const weekdays = readPath(messagesFor(locale), 'home.weekdays')
  const monthText =
    Array.isArray(months) && months[parts.month - 1]
      ? months[parts.month - 1]
      : String(parts.month) + '月'
  const weekdayText =
    Array.isArray(weekdays) && weekdays[parts.weekdayIndex]
      ? weekdays[parts.weekdayIndex]
      : getWeekdayLabels(locale)[parts.weekdayIndex]
  const weekSideText = isWeekKnown(week)
    ? localize(locale, 'home.weekSideLabel', {
        week: Number(week),
        total: totalWeeks || TOTAL_WEEKS
      }) || '第 ' + Number(week) + ' 周 · 共 ' + (totalWeeks || TOTAL_WEEKS) + ' 周'
    : ''
  return {
    dayText: String(parts.day).padStart(2, '0'),
    monthText: monthText,
    weekdayText: weekdayText,
    weekSideText: weekSideText,
    dateKey: parts.dateKey
  }
}

function buildHomeGreeting(options) {
  const opts = options || {}
  const locale = i18n.normalizeLocale(opts.locale || i18n.getCurrentLocale())
  const parts = getBeijingParts(opts.now)
  let periodKey = 'home.greetingEvening'
  if (parts.hour >= 5 && parts.hour < 12) {
    periodKey = 'home.greetingMorning'
  } else if (parts.hour >= 12 && parts.hour < 14) {
    periodKey = 'home.greetingNoon'
  } else if (parts.hour >= 14 && parts.hour < 18) {
    periodKey = 'home.greetingAfternoon'
  }
  const salutation = localize(locale, periodKey) || '早上好'
  const cleanName = String(opts.nickname || '').trim()
  const greetingClause = cleanName
    ? localize(locale, 'home.greetingWithName', { greeting: salutation, name: cleanName }) ||
      salutation + '，' + cleanName + '。'
    : localize(locale, 'home.greetingNoName', { greeting: salutation }) || salutation + '。'

  if (!opts.scheduleLoaded) {
    return greetingClause
  }

  const count = Number(opts.todayClassCount) || 0
  let countClause
  if (count <= 0) {
    countClause = localize(locale, 'home.greetingClassesZero') || '今日暂无课程。'
  } else if (count === 1) {
    countClause = localize(locale, 'home.greetingClassesOne', { count: 1 }) || '今日有 1 节课。'
  } else {
    countClause =
      localize(locale, 'home.greetingClassesOther', { count: count }) ||
      '今日有 ' + count + ' 节课。'
  }
  const separator = locale === 'en' || locale === 'ko' ? ' ' : ''
  return greetingClause + separator + countClause
}

/**
 * Single source for every today-dependent Home v4 field. Pure: callers pass the
 * schedule (a missing/empty list is treated as no classes), the instant, the
 * locale, the known week (0 when unknown), the nickname and whether the schedule
 * is loaded (default true; false yields the empty pre-load state), and get the
 * setData payload back.
 */
function buildTodayView(options) {
  const opts = options || {}
  const locale = i18n.normalizeLocale(opts.locale || i18n.getCurrentLocale())
  const list = Array.isArray(opts.scheduleList) ? opts.scheduleList : []
  const loaded = opts.scheduleLoaded !== false
  const summary = selectTodayCourseSummary(loaded ? list : [], opts.now, locale, opts.sectionTimes)
  const header = formatHomeHeaderParts(opts.now, Number(opts.week) || 0, TOTAL_WEEKS, locale)
  return {
    todayDateText: formatHomeDate(locale, opts.now),
    todayDayText: header.dayText,
    todayDateKey: header.dateKey,
    todayMonthText: header.monthText,
    todayWeekdayText: header.weekdayText,
    todayWeekSideText: header.weekSideText,
    greetingText: buildHomeGreeting({
      nickname: opts.nickname,
      todayClassCount: summary.todayCount,
      scheduleLoaded: loaded,
      now: opts.now,
      locale: locale
    }),
    firstClass: summary.firstClass,
    otherClasses: summary.otherClasses,
    otherCountText: summary.otherCountText,
    allClassesEnded: summary.allClassesEnded,
    todayClassCount: summary.todayCount,
    todayClassCountText: loaded
      ? localize(locale, 'index.todayClassCount', { count: summary.todayCount })
      : ''
  }
}

function isValidSectionTimes(sectionTimes) {
  return buildDefaultCampusPeriodMap(sectionTimes) !== null
}

module.exports = {
  isValidSectionTimes: isValidSectionTimes,
  buildTodayView: buildTodayView,
  getBeijingParts: getBeijingParts,
  getBeijingDayIndex: getBeijingDayIndex,
  getBeijingWeekKey: getBeijingWeekKey,
  buildWeekDays: buildWeekDays,
  buildScheduleDays: buildScheduleDays,
  splitRoomPlate: splitRoomPlate,
  formatSectionRange: formatSectionRange,
  formatSectionLabel: formatSectionLabel,
  formatMoreClassesCount: formatMoreClassesCount,
  formatCourseMetaLine: formatCourseMetaLine,
  selectTodayCourseSummary: selectTodayCourseSummary,
  formatHomeHeaderParts: formatHomeHeaderParts,
  buildHomeGreeting: buildHomeGreeting,
  buildHeadline: buildHeadline,
  buildWeekRuler: buildWeekRuler,
  getWeekRulerLabel: getWeekRulerLabel,
  enrichScheduleItem: enrichScheduleItem,
  buildAgendaRows: buildAgendaRows,
  formatHomeDate: formatHomeDate
}
