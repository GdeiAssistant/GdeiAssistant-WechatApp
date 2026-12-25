const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const checklist = require(path.join(__dirname, '../utils/home-checklist.js'))

function translate(key, params) {
  const messages = {
    'home.todoDelivery': 'Open parcel errands',
    'home.todoInteraction': 'Unread interaction messages',
    'home.todoService': 'Unread service notices',
    'home.todoAnnouncements': 'Unread announcements'
  }
  let value = messages[key] || key
  Object.keys(params || {}).forEach(function (name) {
    value = value.replace(new RegExp('\\{\\{' + name + '\\}\\}', 'g'), String(params[name]))
  })
  return value
}

test('checklist only lists positive counts and keeps the web order', function () {
  const items = checklist.selectChecklistItems(
    {
      deliveryPending: 2,
      interaction: 3,
      service: 1,
      announcement: 4
    },
    translate
  )

  assert.deepEqual(
    items.map(function (item) {
      return item.key
    }),
    ['delivery', 'interaction', 'service', 'announcement']
  )
  assert.deepEqual(
    items.map(function (item) {
      return item.count
    }),
    [2, 3, 1, 4]
  )
  assert.equal(items[2].title, 'Unread service notices')
})

test('checklist hides missing, zero and failed counts instead of inventing work', function () {
  assert.deepEqual(checklist.selectChecklistItems({}, translate), [])
  assert.deepEqual(
    checklist.selectChecklistItems(
      {
        deliveryPending: 0,
        interaction: 0,
        service: 0,
        announcement: 0
      },
      translate
    ),
    []
  )

  const failed = checklist.selectChecklistItems(
    {
      interaction: 9,
      service: 8,
      announcement: 7,
      errors: { interaction: true, service: true, announcement: true }
    },
    translate
  )
  assert.deepEqual(failed, [])
})

test('checklist ignores fractional and negative counts and caps rows at four', function () {
  const items = checklist.selectChecklistItems(
    {
      deliveryPending: 1,
      interaction: 1.5,
      service: -3,
      announcement: 2
    },
    translate
  )
  assert.deepEqual(
    items.map(function (item) {
      return item.key
    }),
    ['delivery', 'announcement']
  )
})

test('pending delivery counts waiting and accepted orders only', function () {
  assert.equal(checklist.countPendingDelivery(null), 0)
  assert.equal(checklist.countPendingDelivery({}), 0)
  assert.equal(
    checklist.countPendingDelivery({
      published: [{ state: 0 }, { state: 1 }, { status: 0 }, { state: 2 }],
      accepted: [{ state: 1 }, { status: 3 }, null]
    }),
    4
  )
  assert.equal(checklist.countPendingDelivery({ published: 'not-a-list' }), 0)
})

test('entry search uses a trimmed, case-insensitive query', function () {
  const entries = [
    { id: 'grade', title: '成绩查询', description: '查看学期成绩' },
    { id: 'marketplace', title: 'Marketplace', description: 'Second-hand items' },
    { id: 'schedule', title: '课程表', description: '本周课程' }
  ]

  assert.equal(checklist.filterEntries(entries, '').length, 3)
  assert.deepEqual(
    checklist.filterEntries(entries, '课程').map(function (entry) {
      return entry.id
    }),
    ['schedule']
  )
  assert.deepEqual(
    checklist.filterEntries(entries, '  MARKET  ').map(function (entry) {
      return entry.id
    }),
    ['marketplace']
  )
  assert.deepEqual(checklist.filterEntries(entries, 'nothing like this'), [])
  assert.deepEqual(checklist.filterEntries(null, ''), [])
})
