const test = require('node:test')
const assert = require('node:assert/strict')

const {
  read,
  flush,
  createDeferred,
  extractBlockBranch,
  extractRetryBanner,
  evalCondition,
  mountPage,
  LIST_PAGE,
  CENTER_PAGE
} = require('./helpers/trade-harness.js')

test('pull-down refresh is enabled per page json (not globally) and stops indicator on load end', async () => {
  const appJson = JSON.parse(read('app.json'))
  assert.notEqual(
    appJson.window && appJson.window.enablePullDownRefresh,
    true,
    'enablePullDownRefresh must not be enabled globally in app.json'
  )

  const batchPages = [
    'pages/communityList/communityList',
    'pages/communityCenter/communityCenter',
    'pages/communityDetail/communityDetail',
    'pages/communityPublish/communityPublish'
  ]
  for (const base of batchPages) {
    const js = read(`${base}.js`)
    const pageJson = JSON.parse(read(`${base}.json`))
    if (/onPullDownRefresh\s*:/.test(js)) {
      assert.equal(
        pageJson.enablePullDownRefresh,
        true,
        `${base}.json must enable enablePullDownRefresh because ${base}.js implements onPullDownRefresh`
      )
    }
  }

  // communityList stops the indicator only after the request finishes, on success and failure
  let listDeferred = null
  let listDeferredEnabled = false
  const { page: listPage, calls: listCalls } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed() {
        if (!listDeferredEnabled) {
          return Promise.resolve({
            success: true,
            data: [{ id: 1, name: '键盘', price: 100, type: 2 }]
          })
        }
        listDeferred = createDeferred()
        return listDeferred.promise
      }
    }
  })
  listPage.onLoad({ module: 'marketplace' })
  await flush()
  listDeferredEnabled = true
  for (const outcome of [
    { success: true, data: [{ id: 1, name: '键盘', price: 100, type: 2 }] },
    { success: false, message: 'refresh error' }
  ]) {
    const before = listCalls.stopPullDownRefresh
    const pending = listPage.onPullDownRefresh()
    assert.equal(
      listCalls.stopPullDownRefresh,
      before,
      'list must not stop the indicator before the request finishes'
    )
    listDeferred.resolve(outcome)
    await pending
    assert.equal(listCalls.stopPullDownRefresh, before + 1)
  }

  // communityCenter stops the indicator only after the request finishes, on success and failure
  let centerDeferred = null
  let centerDeferredEnabled = false
  const { page: centerPage, calls: centerCalls } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter() {
        if (!centerDeferredEnabled) {
          return Promise.resolve({ success: true, data: { doing: [], sold: [], off: [] } })
        }
        centerDeferred = createDeferred()
        return centerDeferred.promise
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } }) }
  })
  centerPage.onLoad({ module: 'marketplace' })
  await flush()
  centerDeferredEnabled = true
  for (const outcome of [
    { success: true, data: { doing: [], sold: [], off: [] } },
    { success: false, message: 'center refresh error' }
  ]) {
    const before = centerCalls.stopPullDownRefresh
    const pending = centerPage.onPullDownRefresh()
    assert.equal(
      centerCalls.stopPullDownRefresh,
      before,
      'center must not stop the indicator before the request finishes'
    )
    centerDeferred.resolve(outcome)
    await pending
    assert.equal(centerCalls.stopPullDownRefresh, before + 1)
  }
})

test('refresh failure while items are already shown keeps items and shows visible retry banner that reloads', async () => {
  const listWxml = read('pages/communityList/communityList.wxml')

  for (const moduleId of ['marketplace', 'lostandfound']) {
    const initialItems = Array.from({ length: 10 }, (_, idx) =>
      moduleId === 'marketplace'
        ? { id: idx + 1, name: `商品 ${idx + 1}`, price: 20 + idx, type: 2, location: '南苑' }
        : {
            id: idx + 1,
            name: `失物 ${idx + 1}`,
            lostType: 0,
            itemType: 1,
            state: 0,
            location: '一饭'
          }
    )
    let mode = 'initial'
    const { page } = mountPage(LIST_PAGE, {
      communityApi: {
        getFeed() {
          if (mode === 'initial') {
            return Promise.resolve({ success: true, data: initialItems })
          }
          if (mode === 'fail') {
            return Promise.resolve({ success: false, message: 'refresh offline' })
          }
          return Promise.resolve({
            success: true,
            data: [
              moduleId === 'marketplace'
                ? { id: 99, name: '刷新后的商品', price: 88, type: 2, location: '北区' }
                : {
                    id: 99,
                    name: '刷新后的失物',
                    lostType: 0,
                    itemType: 1,
                    state: 0,
                    location: '图书馆'
                  }
            ]
          })
        }
      }
    })

    page.onLoad({ module: moduleId })
    await flush()
    assert.equal(page.data.items.length, 10)

    mode = 'fail'
    await page.onPullDownRefresh()
    assert.equal(
      page.data.items.length,
      10,
      `${moduleId} must keep existing items on refresh failure`
    )
    assert.equal(page.data.loadFailed, true)
    assert.equal(page.data.loadMoreFailed, false)
    assert.equal(page.data.loading, false)
    assert.equal(page.data.loadErrorText, 'refresh offline')

    const branch = extractBlockBranch(
      listWxml,
      `<block wx:elif="{{moduleId === '${moduleId}'}}">`,
      moduleId
    )
    const banner = extractRetryBanner(branch, moduleId)
    assert.equal(banner.handler, 'retryLoad', `${moduleId} banner must bind retryLoad`)
    assert.equal(evalCondition(banner.condition, page.data), true)
    const contentCond = branch.match(
      /class="(?:trade_v4_goods_grid|ds-list)"\s+wx:if="\{\{([^}]+)\}\}"/
    )
    assert.ok(contentCond, `${moduleId} must render the item list`)
    assert.equal(evalCondition(contentCond[1], page.data), true, `${moduleId} list stays visible`)
    const fullPageError = branch.match(
      /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="error">/
    )
    assert.ok(fullPageError, `${moduleId} must keep a full-page error branch`)
    assert.equal(
      evalCondition(fullPageError[1], page.data),
      false,
      `${moduleId} full-page error must not replace existing items`
    )

    mode = 'recover'
    await page[banner.handler]()
    assert.equal(page.data.loadFailed, false)
    assert.equal(page.data.items.length, 1)
    assert.equal(page.data.items[0].id, 99)
    assert.equal(evalCondition(banner.condition, page.data), false)
  }

  // Also verify communityCenter keeps loaded items and shows retry banner when refresh fails
  const centerWxml = read('pages/communityCenter/communityCenter.wxml')
  const tradeCenterBranch = extractBlockBranch(
    centerWxml,
    "<block wx:elif=\"{{moduleId === 'marketplace' || moduleId === 'lostandfound'}}\">",
    'communityCenter trade'
  )
  const centerBanner = extractRetryBanner(tradeCenterBranch, 'communityCenter')
  assert.equal(centerBanner.handler, 'retryLoad')
  const centerLoadingCond = tradeCenterBranch.match(
    /<view class="trade_v4_state" wx:if="\{\{([^}]+)\}\}">/
  )
  const centerErrorCond = tradeCenterBranch.match(
    /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="error">/
  )
  const centerEmptyCond = tradeCenterBranch.match(
    /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="life">/
  )
  assert.ok(centerLoadingCond && centerErrorCond && centerEmptyCond)
  const elseStart = tradeCenterBranch.indexOf('<block wx:else>')
  assert.ok(elseStart !== -1 && elseStart < centerBanner.start, 'banner lives with the content')
  // index of the chain branch actually rendered; -1 means the wx:else content block
  const centerRenderedBranch = (data) =>
    [centerLoadingCond[1], centerErrorCond[1], centerEmptyCond[1]].findIndex((expr) =>
      evalCondition(expr, data)
    )
  let centerShouldFail = false
  const { page: centerPage } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter: () =>
        centerShouldFail
          ? Promise.resolve({ success: false, message: 'center refresh offline' })
          : Promise.resolve({
              success: true,
              data: {
                doing: [{ id: 101, name: '键盘', price: 100, location: '南苑' }],
                sold: [],
                off: []
              }
            })
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } }) }
  })
  centerPage.onLoad({ module: 'marketplace' })
  await flush()
  assert.equal(centerPage.data.activeItems.length, 1)
  centerShouldFail = true
  await centerPage.onPullDownRefresh()
  assert.equal(centerPage.data.activeItems.length, 1)
  assert.equal(centerPage.data.loadFailed, true)
  assert.equal(
    centerRenderedBranch(centerPage.data),
    -1,
    'center must render the content block, not a full-page state, when items exist'
  )
  assert.equal(evalCondition(centerBanner.condition, centerPage.data), true)
  centerShouldFail = false
  await centerPage[centerBanner.handler]()
  assert.equal(centerPage.data.loadFailed, false)
  assert.equal(evalCondition(centerBanner.condition, centerPage.data), false)
})

test('marketplace keyword + category refresh keeps shown items until every follow-up page succeeds', async () => {
  const otherCategory = (start) =>
    Array.from({ length: 10 }, (_, idx) => ({
      id: start + idx + 1,
      name: `其他分类商品 ${start + idx + 1}`,
      price: 20,
      type: 2,
      location: '南苑'
    }))
  const matchBook = { id: 101, name: '高数教材', price: 15, type: 8, location: '图书馆' }
  let mode = 'initial'
  const starts = []
  const { page } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        starts.push(options.start)
        if (mode === 'initial') {
          return Promise.resolve({ success: true, data: [matchBook] })
        }
        if (options.start === 0) {
          return Promise.resolve({ success: true, data: otherCategory(0) })
        }
        if (mode === 'fail-second') {
          return Promise.resolve({ success: false, message: 'second page offline' })
        }
        if (mode === 'throw-second') {
          return Promise.reject(new Error('second page network error'))
        }
        return Promise.resolve({ success: true, data: [{ ...matchBook, id: 202 }] })
      }
    }
  })

  page.onLoad({ module: 'marketplace' })
  await flush()
  page.switchTab({ currentTarget: { dataset: { index: 9 } } })
  await flush()
  page.handleSearchInput({ detail: { value: '高数' } })
  page.submitSearch()
  await flush()
  assert.deepEqual(
    page.data.items.map((item) => item.id),
    [101]
  )

  const listWxml = read('pages/communityList/communityList.wxml')
  const branch = extractBlockBranch(
    listWxml,
    '<block wx:elif="{{moduleId === \'marketplace\'}}">',
    'marketplace'
  )
  const banner = extractRetryBanner(branch, 'marketplace')
  const fullPageError = branch.match(/wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="error">/)

  for (const failMode of ['fail-second', 'throw-second']) {
    mode = failMode
    starts.length = 0
    await page.onPullDownRefresh()
    assert.deepEqual(starts, [0, 10])
    assert.deepEqual(
      page.data.items.map((item) => item.id),
      [101],
      `${failMode} keeps old items`
    )
    assert.equal(page.data.loadFailed, true)
    assert.equal(evalCondition(banner.condition, page.data), true)
    assert.equal(evalCondition(fullPageError[1], page.data), false)
  }

  mode = 'recover'
  await page[banner.handler]()
  assert.deepEqual(
    page.data.items.map((item) => item.id),
    [202]
  )
  assert.equal(page.data.loadFailed, false)
})

test('communityList pull-down leaves social modules untouched (stops indicator only)', async () => {
  const requests = []
  const { page, calls } = mountPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        requests.push(options)
        return Promise.resolve({
          success: true,
          data: Array.from({ length: 20 }, (_, idx) => ({
            id: idx + 1,
            type: 0,
            content: `树洞内容 ${idx + 1}`,
            publishTime: '2026-03-15 10:00',
            timer: 0
          }))
        })
      }
    }
  })

  page.onLoad({ module: 'secret' })
  await flush()
  const requestsBefore = requests.length
  assert.ok(requestsBefore >= 1)
  const itemsBefore = JSON.stringify(page.data.items)
  const pageBefore = page.data.currentPage
  const finishedBefore = page.data.finished

  const stopsBefore = calls.stopPullDownRefresh
  await page.onPullDownRefresh()

  assert.equal(requests.length, requestsBefore, 'secret pull-down must not issue a request')
  assert.equal(calls.stopPullDownRefresh, stopsBefore + 1)
  assert.equal(JSON.stringify(page.data.items), itemsBefore)
  assert.equal(page.data.currentPage, pageBefore)
  assert.equal(page.data.finished, finishedBefore)
})
