const test = require('node:test')
const assert = require('node:assert/strict')

const zhHK = require('../locales/zh-HK.json')

test('i18n: zh-HK copy is Cantonese instead of converted Mandarin', () => {
  const mandarin = /[这這们們没沒您爲啓賬]|(?<!目)的|正在|暫無|無法|不能|稍[後候]|選擇(?!性)/
  const hits = []
  const visit = (value, key) => {
    if (typeof value === 'string') {
      if (mandarin.test(value)) hits.push(key + ': ' + value)
    } else if (value && typeof value === 'object') {
      Object.keys(value).forEach((name) => visit(value[name], key ? key + '.' + name : name))
    }
  }
  visit(zhHK, '')
  assert.ok(Object.keys(zhHK).length > 0)
  assert.deepEqual(hits, [])
})
