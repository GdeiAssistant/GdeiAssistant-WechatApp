const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const { clearModule, stubModule } = require('./helpers/module.js')

const ROOT = path.join(__dirname, '..')
const COMPONENT = path.join(ROOT, 'components/report-button/report-button.js')

function mount(t, respond) {
  const calls = { reports: [], sheets: [], toasts: [] }
  let definition = null
  const previous = { Component: global.Component, wx: global.wx }
  global.Component = (value) => {
    definition = value
  }
  global.wx = {
    getStorageSync: () => 'zh-CN',
    showActionSheet: (options) => calls.sheets.push(options),
    showModal: (options) => calls.sheets.push(options),
    showToast: (options) => calls.toasts.push(options.title)
  }
  stubModule(path.join(ROOT, 'services/apis/moderation.js'), {
    reportContent: (data) => {
      calls.reports.push(data)
      return respond()
    }
  })
  clearModule(COMPONENT)
  require(COMPONENT)
  t.after(() => {
    clearModule(COMPONENT)
    clearModule(path.join(ROOT, 'services/apis/moderation.js'))
    Object.assign(global, previous)
  })
  const instance = {
    ...definition.methods,
    data: { module: 'topic', targetId: '9', t: {} },
    setData(value) {
      Object.assign(this.data, value)
    }
  }
  return { instance, calls }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

test('report-button sends the chosen reason with the optional note', async (t) => {
  const { instance, calls } = mount(t, () => Promise.resolve({ success: true }))
  instance.chooseReason()
  assert.equal(calls.sheets[0].itemList.length, 6, 'an action sheet takes at most six items')
  calls.sheets[0].success({ tapIndex: 3 })
  calls.sheets[1].success({ confirm: true, content: '  假货  ' })
  await settle()

  assert.deepEqual(calls.reports, [
    { module: 'topic', targetId: '9', reason: 'fraud', detail: '假货' }
  ])
  assert.deepEqual(calls.toasts, ['已收到举报，我们会尽快处理'])
})

test('report-button sends nothing when cancelled and shows a failure', async (t) => {
  const { instance, calls } = mount(t, () => Promise.reject(new Error('内容不存在或已删除')))
  instance.describe('spam')
  calls.sheets[0].success({ confirm: false })
  assert.equal(calls.reports.length, 0)

  instance.describe('spam')
  calls.sheets[1].success({ confirm: true, content: '' })
  await settle()
  await settle()
  assert.deepEqual(calls.toasts, ['内容不存在或已删除'])
})
