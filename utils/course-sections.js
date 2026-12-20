/**
 * Pure helpers for timetable sections: where a course starts, how many
 * sections it spans and the clock times of the default campus periods.
 * Free of wx/Page globals so they can be unit-tested in Node.
 */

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

function isValidSectionTimes(sectionTimes) {
  return buildDefaultCampusPeriodMap(sectionTimes) !== null
}

module.exports = {
  getScheduleStartRow: getScheduleStartRow,
  getScheduleLength: getScheduleLength,
  buildDefaultCampusPeriodMap: buildDefaultCampusPeriodMap,
  resolveCourseTimes: resolveCourseTimes,
  isValidSectionTimes: isValidSectionTimes
}
