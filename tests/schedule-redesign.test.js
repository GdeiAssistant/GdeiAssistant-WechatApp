const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const schedule = require(path.join(__dirname, '../utils/schedule.js'))

const BEIJING_MONDAY_INSTANT = Date.UTC(2026, 2, 15, 17, 30) // 2026-03-16 01:30 in Beijing

test('headline handles no classes, one class and several classes with a room', function () {
  assert.equal(schedule.buildHeadline([], 'zh-CN'), '今天没有课')
  assert.equal(schedule.buildHeadline([], 'en'), 'No classes today')
  assert.equal(
    schedule.buildHeadline([{ scheduleLocation: '教学楼 D202' }], 'zh-CN'),
    '今天 1 节课，第一节在教学楼 D202'
  )
  assert.equal(
    schedule.buildHeadline(
      [{ scheduleLocation: '教学楼 D202' }, { scheduleLocation: '教学楼 A101' }],
      'zh-CN'
    ),
    '今天 2 节课，第一节在教学楼 D202'
  )
  assert.equal(
    schedule.buildHeadline(
      [{ scheduleLocation: 'Teaching Building D202' }, { scheduleLocation: 'Room A101' }],
      'en'
    ),
    '2 classes today, the first in Teaching Building D202'
  )
  assert.equal(
    schedule.buildHeadline([{ scheduleLocation: 'Teaching Building D202' }], 'en'),
    '1 class today, the first in Teaching Building D202'
  )
})

test('headline drops the room clause when no location is known', function () {
  assert.equal(schedule.buildHeadline([{}, {}], 'zh-CN'), '今天 2 节课')
  assert.equal(schedule.buildHeadline([{ scheduleName: 'Math' }], 'en'), '1 class today')
  assert.equal(
    schedule.buildHeadline(
      [
        { scheduleLocation: '教学楼 D202' },
        { scheduleLocation: '教学楼 A101' },
        { scheduleLocation: '教学楼 B101' }
      ],
      'zh-CN'
    ),
    '今天 3 节课，第一节在教学楼 D202'
  )
})

test('section range is derived from the 0-based start row and length', function () {
  assert.equal(schedule.formatSectionRange({ row: 0, length: 2 }), '1–2')
  assert.equal(schedule.formatSectionRange({ row: 2, length: 2 }), '3–4')
  assert.equal(schedule.formatSectionRange({ row: 6, length: 2 }), '7–8')
  assert.equal(schedule.formatSectionRange({ row: 4, length: 1 }), '5')
  assert.equal(schedule.formatSectionRange({ scheduleLesson: '第 3-4 节' }), '3–4')
  assert.equal(schedule.formatSectionLabel({ row: 0, length: 2 }, 'zh-CN'), '1–2 节')
  assert.equal(schedule.formatSectionLabel({ row: 0, length: 2 }, 'en'), '1–2 sec.')
})

test('room plate splits at the last space and keeps room codes untouched', function () {
  const plate = schedule.splitRoomPlate('教学楼 D202', 'zh-CN')
  assert.deepEqual(plate, { label: '教学楼', code: 'D202' })
  assert.equal(schedule.splitRoomPlate('海珠校区 教学楼 A101', 'zh-CN').label, '海珠校区 教学楼')
  assert.equal(schedule.splitRoomPlate('海珠校区 教学楼 A101', 'zh-CN').code, 'A101')
  assert.equal(schedule.splitRoomPlate('D202', 'zh-CN').label, '教室')
  assert.equal(schedule.splitRoomPlate('D202', 'zh-CN').code, 'D202')
  assert.equal(schedule.splitRoomPlate('', 'zh-CN'), null)
  assert.equal(schedule.splitRoomPlate('   ', 'zh-CN'), null)
  assert.equal(schedule.splitRoomPlate('Room 101', 'en').label, 'Room')
  assert.equal(schedule.splitRoomPlate('Room 101', 'en').code, '101')
})

test('Beijing today differs from UTC across midnight', function () {
  const beijing = schedule.getBeijingParts(BEIJING_MONDAY_INSTANT)
  const utc = new Date(BEIJING_MONDAY_INSTANT)
  assert.equal(utc.getUTCDate(), 15)
  assert.equal(beijing.day, 16)
  assert.equal(beijing.month, 3)
  assert.equal(beijing.weekdayIndex, 0)
  assert.equal(schedule.getBeijingDayIndex(BEIJING_MONDAY_INSTANT), 0)
  assert.equal(schedule.getBeijingDayIndex(Date.UTC(2026, 2, 15, 15, 59)), 6)
})

test('day dates are absent while the server week is unknown', function () {
  const unknown = schedule.buildWeekDays(null, BEIJING_MONDAY_INSTANT, 'zh-CN')
  assert.equal(unknown.length, 7)
  assert.deepEqual(
    unknown.map(function (day) {
      return day.date
    }),
    ['', '', '', '', '', '', '']
  )

  const known = schedule.buildWeekDays(5, BEIJING_MONDAY_INSTANT, 'zh-CN')
  assert.deepEqual(
    known.map(function (day) {
      return day.date
    }),
    ['16', '17', '18', '19', '20', '21', '22']
  )
  assert.equal(known[0].weekday, '周一')
})

test('week ruler marks past, current and future weeks and labels 1/5/10/15/20 only', function () {
  const ruler = schedule.buildWeekRuler(5, 20)
  assert.equal(ruler.length, 20)
  assert.equal(ruler[3].state, 'past')
  assert.equal(ruler[4].state, 'current')
  assert.equal(ruler[5].state, 'future')
  assert.deepEqual(
    ruler
      .filter(function (tick) {
        return tick.label
      })
      .map(function (tick) {
        return tick.label
      }),
    ['1', '5', '10', '15', '20']
  )
  assert.deepEqual(schedule.buildWeekRuler(0, 20), [])
  assert.equal(schedule.getWeekRulerLabel(5, 20, 'zh-CN'), '第 5 周，共 20 周')
  assert.equal(schedule.getWeekRulerLabel(5, 20, 'en'), 'Week 5 of 20')
})

test('agenda rows sort by start row and flag the first class', function () {
  const rows = schedule.buildAgendaRows(
    [
      { row: 4, length: 2, scheduleName: 'Later', scheduleLocation: '教学楼 B402' },
      { row: 0, length: 2, scheduleName: 'First', scheduleLocation: '教学楼 D202' }
    ],
    'zh-CN'
  )
  assert.equal(rows[0].scheduleName, 'First')
  assert.equal(rows[0].isFirst, true)
  assert.equal(rows[1].isFirst, false)
  assert.equal(rows[0].sectionRange, '1–2')
  assert.equal(rows[0].sectionUnit, '节')
  assert.equal(rows[0].roomPlate.code, 'D202')
  assert.equal(rows[1].roomPlate.label, '教学楼')
})
