const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { URLSearchParams } = require('node:url')

const { clearModule, freshRequire } = require('./helpers/module.js')
const {
  read,
  flush,
  detectArchStyle,
  extractBlockBranch,
  assertColloquialCantonese,
  setupWx,
  mountPage,
  ROOT,
  COMMUNITY_CONSTANTS,
  MOCK_INDEX,
  MOCK_COMMUNITY,
  MOCK_DATA,
  PUBLISH_PAGE,
  CENTER_PAGE,
  MARKETPLACE_HANDLER,
  LOSTANDFOUND_HANDLER
} = require('./helpers/trade-harness.js')

test('backend category, itemType and lostType ranges match 12/12/2 with exact order and labels', async () => {
  setupWx('zh-CN')
  clearModule(path.join(ROOT, 'utils/i18n.js'))
  const constants = freshRequire(COMMUNITY_CONSTANTS)
  const marketplace = freshRequire(MARKETPLACE_HANDLER)
  const lostandfound = freshRequire(LOSTANDFOUND_HANDLER)

  // Marketplace list tabs: All (-1) + 12 backend categories (0..11)
  const marketTabs = marketplace.buildListTabs()
  assert.equal(marketTabs.length, 13)
  assert.deepEqual(
    marketTabs.map((item) => item.value),
    [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  )
  assert.deepEqual(
    marketTabs.map((item) => item.label),
    [
      '全部',
      '校园代步',
      '手机',
      '电脑',
      '数码配件',
      '数码',
      '电器',
      '运动健身',
      '衣物伞帽',
      '图书教材',
      '租赁',
      '生活娱乐',
      '其他'
    ]
  )
  assert.deepEqual(
    constants
      .getSecondhandCategoryOptions()
      .slice(1)
      .map((item) => item.value),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  )

  // Lost and found lostType tabs: exactly 2 backend modes (0..1)
  const lostModeTabs = lostandfound.buildListTabs()
  assert.equal(lostModeTabs.length, 2)
  assert.deepEqual(
    lostModeTabs.map((item) => item.value),
    [0, 1]
  )
  assert.deepEqual(
    lostModeTabs.map((item) => item.label),
    ['寻物启事', '失物招领']
  )

  // Lost and found itemType chips: All (-1) + 12 backend item types (0..11)
  const lostItemChips = lostandfound.buildItemTypeOptions()
  assert.equal(lostItemChips.length, 13)
  assert.deepEqual(
    lostItemChips.map((item) => item.value),
    [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  )
  assert.deepEqual(
    lostItemChips.map((item) => item.label),
    [
      '全部物品',
      '手机',
      '校园卡',
      '身份证',
      '银行卡',
      '书',
      '钥匙',
      '包包',
      '衣帽',
      '校园代步',
      '运动健身',
      '数码配件',
      '其他'
    ]
  )

  // Publish page populates exact 12 marketplace categories, 2 lostType modes and 12 itemType options
  const { page: publishPage } = mountPage(PUBLISH_PAGE, {
    communityApi: { publish: () => Promise.resolve({ success: true }) },
    uploadService: {
      uploadLocalFileByPresignedUrl: () => Promise.resolve('k'),
      uploadLocalFilesByPresignedUrl: () => Promise.resolve(['k'])
    }
  })
  publishPage.onLoad({ module: 'marketplace' })
  await flush()
  assert.equal(publishPage.data.secondhandTypeOptions.length, 12)
  assert.deepEqual(
    publishPage.data.secondhandTypeOptions.map((item) => item.value),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  )
  assert.equal(publishPage.data.lostFoundModeOptions.length, 2)
  assert.deepEqual(
    publishPage.data.lostFoundModeOptions.map((item) => item.value),
    [0, 1]
  )
  assert.equal(publishPage.data.lostFoundItemOptions.length, 12)
  assert.deepEqual(
    publishPage.data.lostFoundItemOptions.map((item) => item.value),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  )
})

test('rendered v4 trade templates preserve every field/action/state, isolate social modules, contain no arch shapes or extra motifs, and keep 6-locale tone', () => {
  const tradeFiles = [
    'pages/communityList/communityList.wxml',
    'pages/communityList/communityList.wxss',
    'pages/communityDetail/communityDetail.wxml',
    'pages/communityDetail/communityDetail.wxss',
    'pages/communityPublish/communityPublish.wxml',
    'pages/communityPublish/communityPublish.wxss',
    'pages/communityCenter/communityCenter.wxml',
    'pages/communityCenter/communityCenter.wxss'
  ]

  tradeFiles.forEach((file) => {
    const content = read(file)
    assert.equal(detectArchStyle(content), false, `arch-shaped style detected in ${file}`)
    if (file.endsWith('.wxml')) {
      assert.doesNotMatch(content, /<motif-art\b/, `extra motif-art found in ${file}`)
    }
  })

  // 1. communityList.wxml rendered branches
  const listWxml = read('pages/communityList/communityList.wxml')
  const marketListBranch = extractBlockBranch(
    listWxml,
    '<block wx:elif="{{moduleId === \'marketplace\'}}">',
    'communityList marketplace'
  )
  ;[
    'v4-plaque',
    'bindtap="openCenter"',
    'bindinput="handleSearchInput"',
    'bindconfirm="submitSearch"',
    'bindtap="clearSearch"',
    'bindtap="submitSearch"',
    'trade_v4_chips_scroll',
    'bindtap="switchTab"',
    'trade_v4_retry_banner',
    'wx:if="{{!loading && loadFailed && items.length}}"',
    'trade_v4_goods_grid',
    'bindtap="openDetail"',
    'ds-num',
    '<empty-state category="error">',
    'bindtap="retryLoad"',
    'wx:elif="{{loaded && !finished && !items.length}}"',
    'wx:elif="{{loaded && finished && !items.length && hasActiveFilter}}"',
    '<empty-state category="no-results">',
    'bindtap="resetFilter"',
    '<empty-state category="life">',
    'bindtap="retryLoadMore"',
    'v4-fab',
    'bindtap="openPublish"'
  ].forEach((token) =>
    assert.ok(marketListBranch.includes(token), `marketplace list branch missing ${token}`)
  )

  const lostListBranch = extractBlockBranch(
    listWxml,
    '<block wx:elif="{{moduleId === \'lostandfound\'}}">',
    'communityList lostandfound'
  )
  function assertLostListBranch(branch) {
    ;[
      'v4-plaque',
      'bindtap="openCenter"',
      'bindinput="handleSearchInput"',
      'bindconfirm="submitSearch"',
      'bindtap="clearSearch"',
      'bindtap="submitSearch"',
      'v4-underline-tabs',
      'bindtap="switchTab"',
      'itemTypeOptions',
      'bindtap="selectItemType"',
      'trade_v4_retry_banner',
      'wx:if="{{!loading && loadFailed && items.length}}"',
      'ds-list',
      'ds-list-row',
      'bindtap="openDetail"',
      'item.stateLabel',
      '<empty-state category="error">',
      'bindtap="retryLoad"',
      'wx:elif="{{loaded && !finished && !items.length}}"',
      'wx:elif="{{loaded && finished && !items.length && hasActiveFilter}}"',
      '<empty-state category="no-results">',
      'bindtap="resetFilter"',
      'bindtap="retryLoadMore"',
      'v4-fab',
      'bindtap="openPublish"'
    ].forEach((token) =>
      assert.ok(branch.includes(token), `lostandfound list branch missing ${token}`)
    )
  }
  assertLostListBranch(lostListBranch)

  // Mutation guards: removing search submit bindings or itemType filter must fail the template test
  assert.throws(
    () => assertLostListBranch(lostListBranch.replace('bindconfirm="submitSearch"', '')),
    /bindconfirm="submitSearch"/
  )
  assert.throws(
    () => assertLostListBranch(lostListBranch.replace('bindtap="submitSearch"', '')),
    /bindtap="submitSearch"/
  )
  assert.throws(
    () =>
      assertLostListBranch(
        lostListBranch
          .replace('bindconfirm="submitSearch"', '')
          .replace('bindtap="submitSearch"', '')
      ),
    /submitSearch/
  )
  assert.throws(
    () =>
      assertLostListBranch(
        lostListBranch.replace('bindtap="selectItemType"', 'bindtap="brokenHandler"')
      ),
    /selectItemType/
  )

  // Social modules stay isolated in wx:else untouched
  const listElseBranch = extractBlockBranch(listWxml, '<block wx:else>', 'communityList else')
  ;['secret', 'express', 'topic', 'dating', 'photograph'].forEach((socialId) => {
    assert.ok(
      listElseBranch.includes(`'${socialId}'`),
      `social module ${socialId} must remain in legacy wx:else branch`
    )
  })

  // 2. communityDetail.wxml rendered trade branch
  const detailWxml = read('pages/communityDetail/communityDetail.wxml')
  const tradeDetailBranch = extractBlockBranch(
    detailWxml,
    "<block wx:elif=\"{{moduleId === 'marketplace' || moduleId === 'lostandfound'}}\">",
    'communityDetail trade'
  )
  ;[
    'bindtap="previewImages"',
    'bindchange="handleImageSwiperChange"',
    'ds-num',
    'detail.typeLabel',
    'detail.badgeText',
    'detail.stateLabel',
    'bindtap="openAuthorProfile"',
    '<section-title',
    'bindtap="copyValue"',
    'bindtap="callPhone"',
    'open-type="share"',
    '<empty-state category="error">',
    'bindtap="retryLoad"'
  ].forEach((token) =>
    assert.ok(tradeDetailBranch.includes(token), `trade detail branch missing ${token}`)
  )
  assert.equal(tradeDetailBranch.includes('detail_card'), false)

  // 3. communityPublish.wxml rendered marketplace & lostandfound branches
  const publishWxml = read('pages/communityPublish/communityPublish.wxml')
  const marketPublishBranch = extractBlockBranch(
    publishWxml,
    '<block wx:elif="{{moduleId === \'marketplace\'}}">',
    'communityPublish marketplace'
  )
  ;[
    'secondhandTypeOptions',
    'data-field="secondhandTypeIndex"',
    'data-field="name"',
    'data-field="price"',
    'data-field="location"',
    'data-field="qq"',
    'data-field="phone"',
    'data-field="description"',
    'bindtap="chooseImages"',
    'bindtap="previewUploadImage"',
    'catchtap="removeImage"',
    'bindtap="submitPublish"',
    'bindtap="retryLoadEdit"'
  ].forEach((token) =>
    assert.ok(marketPublishBranch.includes(token), `marketplace publish branch missing ${token}`)
  )

  const lostPublishBranch = extractBlockBranch(
    publishWxml,
    '<block wx:elif="{{moduleId === \'lostandfound\'}}">',
    'communityPublish lostandfound'
  )
  ;[
    'lostFoundModeOptions',
    'bindtap="selectLostFoundMode"',
    'lostFoundItemOptions',
    'data-field="lostFoundItemIndex"',
    'data-field="name"',
    'data-field="location"',
    'data-field="qq"',
    'data-field="wechat"',
    'data-field="phone"',
    'data-field="description"',
    'bindtap="chooseImages"',
    'bindtap="previewUploadImage"',
    'catchtap="removeImage"',
    'bindtap="submitPublish"',
    'bindtap="retryLoadEdit"'
  ].forEach((token) =>
    assert.ok(lostPublishBranch.includes(token), `lostandfound publish branch missing ${token}`)
  )

  // 4. communityCenter.wxml rendered trade branch
  const centerWxml = read('pages/communityCenter/communityCenter.wxml')
  const tradeCenterBranch = extractBlockBranch(
    centerWxml,
    "<block wx:elif=\"{{moduleId === 'marketplace' || moduleId === 'lostandfound'}}\">",
    'communityCenter trade'
  )
  ;[
    '<surface-card>',
    'v4-underline-tabs',
    'bindtap="switchTab"',
    'ds-list-row',
    'bindtap="openDetail"',
    'catchtap="handleAction"',
    'bindtap="loadMoreCenter"',
    'v4-fab',
    'bindtap="openPublish"',
    '<empty-state category="error">',
    'bindtap="retryLoad"'
  ].forEach((token) =>
    assert.ok(tradeCenterBranch.includes(token), `trade center branch missing ${token}`)
  )

  // 5. Copy tone check across all 6 locales (zh-CN/zh-TW formal, zh-HK colloquial Cantonese)
  const zhCN = JSON.parse(read('locales/zh-CN.json'))
  const zhTW = JSON.parse(read('locales/zh-TW.json'))
  const zhHK = JSON.parse(read('locales/zh-HK.json'))

  assertColloquialCantonese(
    zhHK.community.list.noResultsWithKeyword,
    zhTW.community.list.noResultsWithKeyword,
    'community.list.noResultsWithKeyword',
    /搵唔到.*嘅/
  )
  assert.ok(zhHK.community.list.noResultsWithKeyword.includes('{{keyword}}'))
  assertColloquialCantonese(
    zhHK.community.list.noResultsTitle,
    zhTW.community.list.noResultsTitle,
    'community.list.noResultsTitle',
    /搵唔到/
  )
  assertColloquialCantonese(
    zhHK.community.list.noResultsHint,
    zhTW.community.list.noResultsHint,
    'community.list.noResultsHint',
    /轉返|試吓/
  )
  assertColloquialCantonese(
    zhHK.community.list.clearFilter,
    zhTW.community.list.clearFilter,
    'community.list.clearFilter',
    /咗/
  )
  assertColloquialCantonese(
    zhHK.community.list.loadFailedTitle,
    zhTW.community.list.loadFailedTitle,
    'community.list.loadFailedTitle',
    /唔/
  )
  assertColloquialCantonese(
    zhHK.community.list.loadFailedHint,
    zhTW.community.list.loadFailedHint,
    'community.list.loadFailedHint',
    /吓|啦/
  )
  assertColloquialCantonese(
    zhHK.community.list.loadMoreFailed,
    zhTW.community.list.loadMoreFailed,
    'community.list.loadMoreFailed',
    /唔|撳|吓/
  )
  assertColloquialCantonese(
    zhHK.community.detail.copiedToast,
    zhTW.community.detail.copiedToast,
    'community.detail.copiedToast',
    /咗/
  )
  assertColloquialCantonese(
    zhHK.community.detail.loadFailedTitle,
    zhTW.community.detail.loadFailedTitle,
    'community.detail.loadFailedTitle',
    /唔/
  )
  assert.equal(zhCN.community.list.allItems, '全部物品')
  assert.equal(zhTW.community.list.allItems, '全部物品')
})

test('marketplace mock state transitions place 0 in off-shelf tab, 1 in selling tab, and 2 in sold tab', async () => {
  let mockRouter = null
  let token = ''
  const pendingRequests = new Set()

  function parseFormData(raw) {
    if (!raw || typeof raw !== 'string') return raw || {}
    return Object.fromEntries(new URLSearchParams(raw).entries())
  }

  function trackRequest(promise) {
    pendingRequests.add(promise)
    promise
      .finally(() => {
        pendingRequests.delete(promise)
      })
      .catch(() => {})
    return promise
  }

  async function waitForMockIdle() {
    for (let i = 0; i < 10; i += 1) {
      await flush()
      if (!pendingRequests.size) return
      await Promise.allSettled(Array.from(pendingRequests))
    }
  }

  const mockRequest = {
    request(opts) {
      return trackRequest(
        mockRouter.handleRequest({
          path: opts.url,
          method: opts.method || 'GET',
          data: parseFormData(opts.data),
          sessionToken: token,
          header: { 'Accept-Language': 'zh-CN' }
        })
      )
    }
  }
  const mockRequestForm = {
    requestForm: mockRequest.request,
    postForm: (url, data) => mockRequest.request({ url, method: 'POST', data })
  }

  const { page } = mountPage(CENTER_PAGE, {
    requestService: mockRequest,
    requestFormService: mockRequestForm,
    userApi: {
      getProfileOptions: () => Promise.resolve({ success: true, data: {} }),
      getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } })
    }
  })

  clearModule(MOCK_DATA)
  clearModule(MOCK_COMMUNITY)
  clearModule(MOCK_INDEX)
  mockRouter = require(MOCK_INDEX)
  const mockData = require(MOCK_DATA)
  const loginRes = await mockRouter.handleRequest({
    path: '/api/auth/login',
    method: 'POST',
    data: {
      username: mockData.MOCK_ACCOUNT_DATA.username,
      password: mockData.MOCK_ACCOUNT_DATA.password
    }
  })
  assert.equal(loginRes.success, true)
  token = loginRes.data.token

  page.onLoad({ module: 'marketplace' })
  await waitForMockIdle()
  // Seed check: 101 (state 1) -> doing, 103 (state 0) -> off, 104 (state 2) -> sold
  assert.deepEqual(
    page.data.itemsByTab.doing.map((item) => item.id),
    [101]
  )
  assert.deepEqual(
    page.data.itemsByTab.off.map((item) => item.id),
    [103]
  )
  assert.deepEqual(
    page.data.itemsByTab.sold.map((item) => item.id),
    [104]
  )

  // Click 下架 (state:0) on item 101 -> lands in off-shelf tab, NOT sold
  page.handleAction({ currentTarget: { dataset: { action: 'state:0', id: 101 } } })
  await waitForMockIdle()
  page.switchTab({ currentTarget: { dataset: { key: 'off' } } })
  assert.ok(
    page.data.activeItems.some((item) => item.id === 101),
    'off-shelf (state:0) must place item 101 in off tab'
  )
  assert.equal(
    page.data.itemsByTab.sold.some((item) => item.id === 101),
    false,
    'off-shelf (state:0) must not place item 101 in sold tab'
  )

  // Relist (state:1) on item 101 -> returns to doing tab
  page.handleAction({ currentTarget: { dataset: { action: 'state:1', id: 101 } } })
  await waitForMockIdle()
  page.switchTab({ currentTarget: { dataset: { key: 'doing' } } })
  assert.ok(
    page.data.activeItems.some((item) => item.id === 101),
    'relist (state:1) must return item 101 to doing tab'
  )

  // Click 已售出 (state:2) on item 101 -> lands in sold tab, NOT off
  page.handleAction({ currentTarget: { dataset: { action: 'state:2', id: 101 } } })
  await waitForMockIdle()
  page.switchTab({ currentTarget: { dataset: { key: 'sold' } } })
  assert.ok(
    page.data.activeItems.some((item) => item.id === 101),
    'sold (state:2) must place item 101 in sold tab'
  )
  assert.equal(
    page.data.itemsByTab.off.some((item) => item.id === 101),
    false,
    'sold (state:2) must not place item 101 in off tab'
  )
})
