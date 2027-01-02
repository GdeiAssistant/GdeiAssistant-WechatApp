const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { setImmediate } = require('node:timers')

const { clearModule, stubModule } = require('./helpers/module.js')

const ROOT = path.resolve(__dirname, '..')
const PAGE_MODULE = path.join(ROOT, 'subpackages/campus/yellowPage/yellowPage.js')

const flush = () => new Promise((done) => setImmediate(done))
const result = (section) => ({
  success: true,
  data: { type: [{ typeCode: 1, typeName: 'x' }], data: [{ typeCode: 1, section }] }
})

test('yellow pages keep the newest load when the answers arrive in the wrong order', async () => {
  const answers = []
  let page = null
  global.Page = (definition) => {
    page = { ...definition, data: { ...definition.data } }
    page.setData = (patch) => Object.assign(page.data, patch)
  }
  stubModule(path.join(ROOT, 'services/apis/data.js'), {
    getYellowPage: () => new Promise((resolve) => answers.push(resolve))
  })
  stubModule(path.join(ROOT, 'utils/page.js'), {
    runWithNavigationLoading: (_, task) => task(),
    showTopTips: () => {}
  })
  clearModule(PAGE_MODULE)
  require(PAGE_MODULE)

  page.loadYellowPage()
  page.reloadContent()
  answers[1](result('newest'))
  await flush()
  answers[0](result('stale'))
  await flush()

  assert.equal(page.data.filteredGroups[0].items[0].section, 'newest')
})
