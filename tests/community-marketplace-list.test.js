const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const test = require('node:test')
const assert = require('node:assert/strict')
const { getCommunityModules } = require('../constants/community.js')

const template = fs.readFileSync(
  path.join(__dirname, '../pages/communityList/communityList.wxml'),
  'utf8'
)
const branches = Array.from(
  template.matchAll(/^ {2}<block wx:(?:if|elif)="\{\{([^}]+)\}\}">([\s\S]*?)^ {2}<\/block>/gm)
)

function branchesFor(moduleId) {
  return branches.filter((branch) => vm.runInNewContext(branch[1], { moduleId }))
}

test('every registered module renders exactly one list layout', function () {
  for (const moduleConfig of getCommunityModules()) {
    assert.equal(branchesFor(moduleConfig.id).length, 1, moduleConfig.id)
  }
})

test('only the marketplace shows the goods grid', function () {
  for (const moduleConfig of getCommunityModules()) {
    assert.equal(
      branchesFor(moduleConfig.id)[0][2].includes('trade_v4_goods_grid'),
      moduleConfig.id === 'marketplace',
      moduleConfig.id
    )
  }
})
