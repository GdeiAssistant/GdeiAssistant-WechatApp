const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')

const {
  read,
  flush,
  createDeferred,
  extractBlockBranch,
  extractLoadMoreHandler,
  mountPage,
  LIST_PAGE
} = require('./helpers/trade-harness.js')

test('marketplace list: fast category switch, search switch and refresh keep latest response (never overwritten by stale)', async () => {
  const requests = []
  const { page } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        const deferred = createDeferred()
        requests.push({ moduleId, options, deferred })
        return deferred.promise
      }
    }
  })

  page.onLoad({ module: 'marketplace' })
  await flush()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].options.type, null)

  // Switch rapidly from All -> category 2 (电脑) -> category 8 (图书教材) while initial load is still in-flight
  page.switchTab({ currentTarget: { dataset: { index: 3 } } })
  page.switchTab({ currentTarget: { dataset: { index: 9 } } })
  assert.equal(requests.length, 3)
  assert.equal(requests[1].options.type, 2)
  assert.equal(requests[2].options.type, 8)

  // Latest request (index 2, books) resolves first
  requests[2].deferred.resolve({
    success: true,
    data: [{ id: 801, name: '高数教材', price: 12, type: 8, location: '图书馆' }]
  })
  await flush()
  assert.equal(page.data.items.length, 1)
  assert.equal(page.data.items[0].id, 801)
  assert.equal(page.data.loading, false)
  assert.equal(page.data.loadFailed, false)

  // Earlier requests resolve and reject out of order; neither may overwrite the newer results or set loadFailed
  requests[1].deferred.resolve({
    success: true,
    data: [{ id: 201, name: '旧电脑', price: 1200, type: 2, location: '北区' }]
  })
  requests[0].deferred.reject(new Error('stale timeout'))
  await flush()
  assert.equal(page.data.items.length, 1)
  assert.equal(page.data.items[0].id, 801)
  assert.equal(page.data.loadFailed, false)

  // Fast search switching: search A (slow) -> search B (fast)
  page.handleSearchInput({ detail: { value: '键盘' } })
  page.submitSearch()
  page.handleSearchInput({ detail: { value: '台灯' } })
  page.submitSearch()
  assert.equal(requests.length, 5)
  assert.equal(requests[3].options.keyword, '键盘')
  assert.equal(requests[4].options.keyword, '台灯')

  requests[4].deferred.resolve({
    success: true,
    data: [{ id: 802, name: '宿舍台灯', price: 35, type: 8, location: '南苑' }]
  })
  await flush()
  assert.equal(page.data.items[0].id, 802)

  requests[3].deferred.resolve({
    success: true,
    data: [{ id: 803, name: '机械键盘', price: 168, type: 8, location: '南苑' }]
  })
  await flush()
  assert.equal(page.data.items[0].id, 802)

  // Pull-to-refresh while a request is in-flight still starts a fresh request and wins
  page.clearSearch()
  assert.equal(requests.length, 6)
  page.onPullDownRefresh()
  assert.equal(requests.length, 7)

  requests[6].deferred.resolve({
    success: true,
    data: [{ id: 901, name: '最新刷新商品', price: 20, type: 8, location: '东苑' }]
  })
  await flush()
  assert.equal(page.data.items[0].id, 901)

  requests[5].deferred.resolve({
    success: true,
    data: [{ id: 900, name: '旧商品', price: 10, type: 8, location: '东苑' }]
  })
  await flush()
  assert.equal(page.data.items[0].id, 901)

  // Unload invalidates any pending request
  page.onPullDownRefresh()
  assert.equal(requests.length, 8)
  page.onUnload()
  requests[7].deferred.resolve({
    success: true,
    data: [{ id: 999, name: '卸载后响应', price: 1, type: 8, location: '西苑' }]
  })
  await flush()
  assert.equal(page.data.items[0].id, 901)
})

test('marketplace & lostandfound list: failed load shows error with retry, never no-results; empty search shows no-results and clearFilter recovers', async () => {
  let nextResponse = () => Promise.reject(new Error('network down'))
  const { page, calls } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        return nextResponse(moduleId, options)
      }
    }
  })

  page.onLoad({ module: 'marketplace' })
  await flush()

  // Failure must enter error state, NEVER no-results/empty state
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loaded, false)
  assert.equal(page.data.finished, false)
  assert.equal(page.data.items.length, 0)
  assert.equal(page.data.loadErrorText, 'network down')

  // Retry succeeds with 10 items (page 1 full -> not finished)
  const page1 = Array.from({ length: 10 }, (_, idx) => ({
    id: idx + 1,
    name: `商品 ${idx + 1}`,
    price: 10 + idx,
    type: idx % 12,
    location: '海珠校区'
  }))
  nextResponse = () => Promise.resolve({ success: true, data: page1 })
  await page.retryLoad()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loaded, true)
  assert.equal(page.data.finished, false)
  assert.equal(page.data.items.length, 10)

  // Pagination failure on page 2 keeps page 1 items and exposes loadMoreFailed + retryLoadMore
  nextResponse = () => Promise.resolve({ success: false, message: 'page 2 failed' })
  await page.onReachBottom()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loadMoreFailed, true)
  assert.equal(page.data.items.length, 10)

  // Retry page 2 appends and marks finished when < pageSize
  nextResponse = () =>
    Promise.resolve({
      success: true,
      data: [{ id: 11, name: '商品 11', price: 21, type: 1, location: '海珠校区' }]
    })
  await page.retryLoadMore()
  assert.equal(page.data.loadMoreFailed, false)
  assert.equal(page.data.items.length, 11)
  assert.equal(page.data.finished, true)

  // Empty search shows no-results with literal keyword (including $ replacement sequences)
  nextResponse = () => Promise.resolve({ success: true, data: [] })
  page.handleSearchInput({ detail: { value: '$$100不存在' } })
  page.submitSearch()
  await flush()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loaded, true)
  assert.equal(page.data.hasActiveFilter, true)
  assert.equal(page.data.items.length, 0)
  assert.ok(page.data.noResultsText.includes('$$100不存在'))

  // resetFilter clears keyword and category and reloads
  nextResponse = () => Promise.resolve({ success: true, data: [page1[0]] })
  page.resetFilter()
  await flush()
  assert.equal(page.data.searchKeyword, '')
  assert.equal(page.data.activeTabIndex, 0)
  assert.equal(page.data.hasActiveFilter, false)
  assert.equal(page.data.items.length, 1)

  // Navigation entries (openDetail, openPublish, openCenter, onShareAppMessage) stay intact
  page.openDetail({ currentTarget: { dataset: { index: 0 } } })
  page.openPublish()
  page.openCenter()
  assert.deepEqual(calls.navigateTo, [
    '/pages/communityDetail/communityDetail?module=marketplace&id=1',
    '/pages/communityPublish/communityPublish?module=marketplace',
    '/pages/communityCenter/communityCenter?module=marketplace'
  ])
  assert.equal(
    page.onShareAppMessage().path,
    '/pages/communityList/communityList?module=marketplace'
  )
})

test('lostandfound list: lostType switch race, 12 itemType filter chips, recovered state badge and resetFilter', async () => {
  const requests = []
  const { page } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        const deferred = createDeferred()
        requests.push({ moduleId, options, deferred })
        return deferred.promise
      }
    }
  })

  page.onLoad({ module: 'lostandfound' })
  await flush()
  assert.equal(page.data.tabs.length, 2)
  assert.equal(page.data.itemTypeOptions.length, 13)
  assert.equal(requests[0].options.mode, 0)

  // Switch to 失物招领 (mode 1) while mode 0 is in-flight
  page.switchTab({ currentTarget: { dataset: { index: 1 } } })
  assert.equal(requests.length, 2)
  assert.equal(requests[1].options.mode, 1)

  requests[1].deferred.resolve({
    success: true,
    data: [
      { id: 201, name: '蓝色校园卡', lostType: 1, itemType: 1, state: 0, location: '图书馆' },
      { id: 202, name: '宿舍钥匙', lostType: 1, itemType: 5, state: 1, location: '体育馆' }
    ]
  })
  await flush()
  assert.equal(page.data.items.length, 2)
  assert.equal(page.data.items[0].statusTone, 'jade')
  assert.equal(page.data.items[1].statusTone, 'muted')
  assert.equal(page.data.items[1].stateLabel, '已找回')

  // Stale mode 0 response arrives later and must not overwrite mode 1 items
  requests[0].deferred.resolve({
    success: true,
    data: [{ id: 199, name: '过期寻物', lostType: 0, itemType: 0, state: 0, location: '一饭' }]
  })
  await flush()
  assert.deepEqual(
    page.data.items.map((item) => item.id),
    [201, 202]
  )

  // Filter by itemType = 5 (钥匙)
  page.selectItemType({ currentTarget: { dataset: { value: 5 } } })
  assert.equal(page.data.activeItemType, 5)
  assert.equal(page.data.hasActiveFilter, true)
  assert.deepEqual(
    page.data.items.map((item) => item.id),
    [202]
  )

  // Filter by itemType = 3 (银行卡) -> 0 matches -> no-results (not error)
  page.selectItemType({ currentTarget: { dataset: { value: 3 } } })
  assert.equal(page.data.items.length, 0)
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.hasActiveFilter, true)

  // Back to All (-1) restores both items immediately
  page.selectItemType({ currentTarget: { dataset: { value: -1 } } })
  assert.equal(page.data.items.length, 2)
  assert.equal(page.data.hasActiveFilter, false)
})

test('marketplace keyword + category and lostandfound itemType do not show no-results while more pages exist', async () => {
  // 1. Marketplace keyword + category: page 1 (10 items) all in other category, page 2 has a match
  const starts = []
  let feedImpl = (moduleId, options) => {
    starts.push(options.start)
    if (options.start === 0) {
      return Promise.resolve({
        success: true,
        data: Array.from({ length: 10 }, (_, idx) => ({
          id: idx + 1,
          name: `其他分类商品 ${idx + 1}`,
          price: 20 + idx,
          type: 2,
          location: '南苑'
        }))
      })
    }
    return Promise.resolve({
      success: true,
      data: [{ id: 808, name: '高数真题教材', price: 15, type: 8, location: '图书馆' }]
    })
  }

  const { page } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        return feedImpl(moduleId, options)
      }
    }
  })

  page.onLoad({ module: 'marketplace' })
  await flush()
  starts.length = 0

  // Select category 8 (tab index 9 = 图书教材) and search with keyword
  page.switchTab({ currentTarget: { dataset: { index: 9 } } })
  await flush()
  starts.length = 0

  page.handleSearchInput({ detail: { value: '高数' } })
  page.submitSearch()
  await flush()

  assert.deepEqual(starts, [0, 10])
  assert.equal(page.data.items.length, 1)
  assert.equal(page.data.items[0].id, 808)
  assert.equal(page.data.finished, true)
  assert.equal(page.data.loaded, true)

  // 2. When non-matching pages exceed auto-load cap (finished stays false), template must show loadMore and NOT no-results
  starts.length = 0
  feedImpl = (moduleId, options) => {
    starts.push(options.start)
    if (options.start < 60) {
      return Promise.resolve({
        success: true,
        data: Array.from({ length: 10 }, (_, idx) => ({
          id: options.start + idx + 1,
          name: `电脑配件 ${options.start + idx + 1}`,
          price: 50,
          type: 2,
          location: '北区'
        }))
      })
    }
    return Promise.resolve({
      success: true,
      data: [{ id: 909, name: '第7页匹配教材', price: 18, type: 8, location: '图书馆' }]
    })
  }

  page.handleSearchInput({ detail: { value: '教材' } })
  page.submitSearch()
  await flush()

  assert.equal(page.data.items.length, 0)
  assert.equal(page.data.finished, false)
  assert.equal(page.data.loaded, true)

  const listWxml = read('pages/communityList/communityList.wxml')
  const marketBranch = extractBlockBranch(
    listWxml,
    '<block wx:elif="{{moduleId === \'marketplace\'}}">',
    'marketplace'
  )
  const noResultsCond = marketBranch.match(
    /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="no-results">/
  )
  assert.ok(noResultsCond, 'marketplace must guard no-results state')
  assert.equal(
    vm.runInNewContext(noResultsCond[1], page.data),
    false,
    'no-results must not render while finished=false'
  )
  const moreActionsCond = marketBranch.match(
    /class="trade_v4_state trade_v4_more_actions" wx:elif="\{\{([^}]+)\}\}"/
  )
  assert.ok(
    moreActionsCond,
    'marketplace must provide load-more action when !finished and 0 filtered items'
  )
  assert.equal(vm.runInNewContext(moreActionsCond[1], page.data), true)

  // Tapping the load-more button (through its WXML binding) loads page 7 and reveals the match
  const loadMoreHandler = extractLoadMoreHandler(marketBranch, 'marketplace')
  assert.equal(typeof page[loadMoreHandler], 'function')
  await page[loadMoreHandler]({ currentTarget: { dataset: {} } })
  assert.equal(page.data.items.length, 1)
  assert.equal(page.data.items[0].id, 909)
  assert.equal(page.data.finished, true)

  const lfBranch = extractBlockBranch(
    listWxml,
    '<block wx:elif="{{moduleId === \'lostandfound\'}}">',
    'lostandfound'
  )
  assert.equal(extractLoadMoreHandler(lfBranch, 'lostandfound'), loadMoreHandler)

  // 3. Lost-and-found itemType filter while more pages exist auto-loads until match found
  const lfStarts = []
  const { page: lfPage } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        lfStarts.push(options.start)
        if (options.start === 0) {
          return Promise.resolve({
            success: true,
            data: Array.from({ length: 10 }, (_, idx) => ({
              id: 300 + idx,
              name: `手机 ${idx}`,
              lostType: 0,
              itemType: 0,
              state: 0,
              location: '一饭'
            }))
          })
        }
        return Promise.resolve({
          success: true,
          data: [
            { id: 350, name: '宿舍钥匙', lostType: 0, itemType: 5, state: 0, location: '南苑' }
          ]
        })
      }
    }
  })
  lfPage.onLoad({ module: 'lostandfound' })
  await flush()
  assert.equal(lfPage.data.finished, false)
  lfPage.selectItemType({ currentTarget: { dataset: { value: 5 } } })
  await flush()
  assert.deepEqual(lfStarts, [0, 10])
  assert.equal(lfPage.data.items.length, 1)
  assert.equal(lfPage.data.items[0].id, 350)
})
