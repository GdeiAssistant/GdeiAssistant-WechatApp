const path = require('node:path')
const test = require('node:test')
const assert = require('node:assert/strict')

const ROOT = path.resolve(__dirname, '..')
const weeks = require(path.join(ROOT, 'utils/schedule-weeks.js'))
const schedule = require(path.join(ROOT, 'utils/schedule.js'))

const KNOWN_WEEKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]

test('week 0 means all weeks; missing and real weeks do not', () => {
  assert.equal(weeks.isAllWeeks(0), true)
  assert.equal(weeks.isAllWeeks('0'), true)
  for (const value of [undefined, null, '', 1, 5, 20, '5']) {
    assert.equal(weeks.isAllWeeks(value), false, String(value))
  }
})

test('schedule utils re-export the week helpers for pages', () => {
  assert.equal(schedule.isAllWeeks, weeks.isAllWeeks)
  assert.equal(schedule.homeScheduleOutcome, weeks.homeScheduleOutcome)
  assert.equal(schedule.scheduleWeekParams, weeks.scheduleWeekParams)
})

test('the default week is never 0', () => {
  assert.equal(weeks.defaultWeek(0), 1)
  assert.equal(weeks.defaultWeek(null), 1)
  assert.equal(weeks.defaultWeek(undefined), 1)
  assert.equal(weeks.defaultWeek(21), 1)
  assert.equal(weeks.defaultWeek(7), 7)
  assert.equal(weeks.defaultWeek('12'), 12)
})

test('request parameters carry a week only for a real week', () => {
  assert.deepEqual(weeks.scheduleWeekParams(undefined), {})
  assert.deepEqual(weeks.scheduleWeekParams(null), {})
  assert.deepEqual(weeks.scheduleWeekParams(0), {})
  assert.deepEqual(weeks.scheduleWeekParams(1), { week: 1 })
  assert.deepEqual(weeks.scheduleWeekParams(20), { week: 20 })
})

test('picker options gain a leading All weeks entry only when the week is unknown', () => {
  assert.deepEqual(weeks.buildWeekPickerOptions(false, 'All weeks'), KNOWN_WEEKS)
  assert.deepEqual(
    weeks.buildWeekPickerOptions(true, 'All weeks'),
    ['All weeks'].concat(KNOWN_WEEKS)
  )
})

test('picker index and week map both ways for known and unknown weeks', () => {
  // Known week: unchanged mapping, index = week - 1.
  assert.equal(weeks.weekForPickerIndex(0, false), 1)
  assert.equal(weeks.weekForPickerIndex(4, false), 5)
  assert.equal(weeks.pickerIndexForWeek(5, false), 4)
  assert.equal(weeks.pickerIndexForWeek(null, false), 0)
  // Unknown week: index 0 is All weeks, index N is week N.
  assert.equal(weeks.weekForPickerIndex(0, true), weeks.ALL_WEEKS)
  assert.equal(weeks.weekForPickerIndex(9, true), 9)
  assert.equal(weeks.pickerIndexForWeek(0, true), 0)
  assert.equal(weeks.pickerIndexForWeek(9, true), 9)
})

test('courses are grouped into seven Monday-first columns and none is dropped', () => {
  const list = [
    { column: 0, scheduleName: 'A' },
    { column: 0, scheduleName: 'B' },
    { column: 6, scheduleName: 'C' },
    { column: 7, scheduleName: 'out of range' }
  ]
  const columns = weeks.groupCoursesByColumn(list)
  assert.equal(columns.length, 7)
  assert.deepEqual(
    columns[0].map((item) => item.scheduleName),
    ['A', 'B']
  )
  assert.deepEqual(
    columns[6].map((item) => item.scheduleName),
    ['C']
  )
  assert.deepEqual(weeks.groupCoursesByColumn(null), [[], [], [], [], [], [], []])
})

test('an all-weeks day keeps every course and puts shared slots side by side', () => {
  const day = [
    { scheduleName: 'Late', row: 4, minScheduleWeek: 1 },
    { scheduleName: 'Second half', row: 0, minScheduleWeek: 9 },
    { scheduleName: 'No section' },
    { scheduleName: 'First half', row: 0, minScheduleWeek: 1 }
  ]
  assert.deepEqual(
    weeks.orderAllWeeksDay(day).map((item) => item.scheduleName),
    ['First half', 'Second half', 'Late', 'No section']
  )
  assert.equal(day[0].scheduleName, 'Late', 'input is not mutated')
  assert.deepEqual(weeks.orderAllWeeksDay(undefined), [])
})

test('home today card treats an all-weeks timetable as unavailable', () => {
  assert.equal(weeks.homeScheduleOutcome({ success: true, data: { week: 5 } }), 'loaded')
  assert.equal(weeks.homeScheduleOutcome({ success: true, data: { week: null } }), 'loaded')
  assert.equal(weeks.homeScheduleOutcome({ success: true, data: { week: 0 } }), 'unavailable')
  assert.equal(weeks.homeScheduleOutcome({ success: true, data: null }), 'unavailable')
  assert.equal(weeks.homeScheduleOutcome({ success: false }), 'failed')
  assert.equal(weeks.homeScheduleOutcome(undefined), 'failed')
})
