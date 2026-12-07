const test = require('node:test')
const assert = require('node:assert/strict')

const { flush, createDeferred, mountPage, CENTER_PAGE } = require('./helpers/trade-harness.js')

test('my posts center: preserves every state tab and action for marketplace and lostandfound, plus error retry and latest-request-wins', async () => {
  const requests = []
  const stateChanges = []
  const markedFound = []

  const { page, calls } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId) {
        const deferred = createDeferred()
        requests.push({ moduleId, deferred })
        return deferred.promise
      },
      updateSecondhandState(id, state) {
        stateChanges.push({ id, state })
        return Promise.resolve({ success: true })
      },
      markLostAndFoundDone(id) {
        markedFound.push(id)
        return Promise.resolve({ success: true })
      }
    },
    userApi: {
      getProfile: () =>
        Promise.resolve({
          success: true,
          data: { nickname: '陈同学', introduction: '计科 23 级', avatar: '/img/a.png' }
        })
    }
  })

  page.onLoad({ module: 'marketplace' })
  assert.deepEqual(
    page.data.tabs.map((t) => t.key),
    ['doing', 'sold', 'off']
  )

  // Initial load fails -> error state (not empty state)
  requests[0].deferred.resolve({ success: false, message: 'center offline' })
  await flush()
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loadErrorText, 'center offline')

  // Two overlapping retries -> latest wins
  page.retryLoad()
  page.retryLoad()
  assert.equal(requests.length, 3)

  requests[2].deferred.resolve({
    success: true,
    data: {
      doing: [
        { id: 101, name: '在售键盘', price: 168, location: '南苑', publishTime: '2026-03-13' }
      ],
      sold: [{ id: 104, name: '已售雨伞', price: 18, location: 'A 栋', publishTime: '2026-03-09' }],
      off: [{ id: 103, name: '下架风扇', price: 25, location: '北苑', publishTime: '2026-03-10' }]
    }
  })
  await flush()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.summaryProfile.nickname, '陈同学')
  assert.equal(page.data.activeTabKey, 'doing')
  assert.deepEqual(
    page.data.activeItems[0].actions.map((a) => a.id),
    ['edit', 'state:0', 'state:2']
  )

  // Stale retry resolves later and must not overwrite newer center items
  requests[1].deferred.resolve({
    success: true,
    data: { doing: [{ id: 999, name: '过期数据', price: 1 }], sold: [], off: [] }
  })
  await flush()
  assert.equal(page.data.activeItems[0].id, 101)

  // Actions on doing: edit, off-shelf (state:0), mark sold (state:2)
  page.handleAction({ currentTarget: { dataset: { action: 'edit', id: 101 } } })
  assert.equal(
    calls.navigateTo[0],
    '/pages/communityPublish/communityPublish?module=marketplace&mode=edit&id=101'
  )
  page.handleAction({ currentTarget: { dataset: { action: 'state:0', id: 101 } } })
  page.handleAction({ currentTarget: { dataset: { action: 'state:2', id: 101 } } })
  await flush()
  assert.deepEqual(stateChanges, [
    { id: 101, state: 0 },
    { id: 101, state: 2 }
  ])

  // Switch to off-shelf tab -> relist (state:1) and detail blocked (canOpenDetail: false)
  page.switchTab({ currentTarget: { dataset: { key: 'off' } } })
  assert.deepEqual(
    page.data.activeItems[0].actions.map((a) => a.id),
    ['edit', 'state:1']
  )
  const navBefore = calls.navigateTo.length
  page.openDetail({ currentTarget: { dataset: { id: 103, index: 0 } } })
  assert.equal(calls.navigateTo.length, navBefore)
  page.handleAction({ currentTarget: { dataset: { action: 'state:1', id: 103 } } })
  await flush()
  assert.equal(stateChanges[2].state, 1)

  // Lost and found center: lost, found, didfound tabs + edit & didfound actions
  const { page: lfCenter } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter: () =>
        Promise.resolve({
          success: true,
          data: {
            lost: [{ id: 201, name: '校园卡', location: '一饭', publishTime: '2026-03-15' }],
            found: [{ id: 202, name: '身份证', location: '图书馆', publishTime: '2026-03-14' }],
            didfound: [{ id: 203, name: '双肩包', location: 'B 栋', publishTime: '2026-03-11' }]
          }
        }),
      markLostAndFoundDone(id) {
        markedFound.push(id)
        return Promise.resolve({ success: true })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } }) }
  })
  lfCenter.onLoad({ module: 'lostandfound' })
  await flush()
  assert.deepEqual(
    lfCenter.data.tabs.map((t) => t.key),
    ['lost', 'found', 'didfound']
  )
  assert.deepEqual(
    lfCenter.data.activeItems[0].actions.map((a) => a.id),
    ['edit', 'didfound']
  )
  lfCenter.handleAction({ currentTarget: { dataset: { action: 'didfound', id: 201 } } })
  await flush()
  assert.deepEqual(markedFound, [201])
})

test('my posts handlers propagate request failure to communityCenter error state with retry (never empty list)', async () => {
  for (const moduleId of ['marketplace', 'lostandfound']) {
    let requestResponses = [{ success: false, data: null }]
    const { page } = mountPage(CENTER_PAGE, {
      requestService: {
        request() {
          const next = requestResponses.shift()
          return Promise.resolve(next || { success: false, data: null })
        }
      },
      userApi: {
        getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } })
      }
    })

    page.onLoad({ module: moduleId })
    await flush()

    assert.equal(
      page.data.loadFailed,
      true,
      `${moduleId} must show error state on {success:false,data:null}`
    )
    assert.equal(page.data.loading, false)
    assert.equal(page.data.activeItems.length, 0)
    assert.ok(page.data.loadErrorText.length > 0)

    // Multi-page failure on page 2 must also fail instead of returning partial success
    requestResponses = [
      {
        success: true,
        data:
          moduleId === 'marketplace'
            ? {
                doing: [{ id: 1, name: '键盘', price: 10 }],
                sold: [],
                off: [],
                hasMore: true,
                nextStart: 10
              }
            : {
                lost: [{ id: 1, name: '校园卡' }],
                found: [],
                didfound: [],
                hasMore: true,
                nextStart: 10
              }
      },
      { success: false, data: null, message: 'page 2 down' }
    ]
    await page.retryLoad()
    assert.equal(page.data.loadFailed, true)
    assert.equal(page.data.loadErrorText, 'page 2 down')

    // Retry succeeds -> clears error state and populates items
    requestResponses = [
      {
        success: true,
        data:
          moduleId === 'marketplace'
            ? { doing: [{ id: 101, name: '机械键盘', price: 168 }], sold: [], off: [] }
            : { lost: [{ id: 201, name: '校园卡', location: '一饭' }], found: [], didfound: [] }
      }
    ]
    await page.retryLoad()
    assert.equal(page.data.loadFailed, false)
    assert.equal(page.data.activeItems.length, 1)
  }
})

test('communityCenter pull-down leaves social modules untouched (stops indicator only)', async () => {
  const requests = []
  const { page, calls } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        requests.push(options.start)
        return Promise.resolve({
          success: true,
          data: Array.from({ length: options.start === 0 ? 20 : 5 }, (_, idx) => ({
            id: options.start * 10 + idx + 1,
            type: 0,
            content: `树洞内容 ${options.start}-${idx + 1}`,
            publishTime: '2026-03-15 10:00',
            timer: 0
          }))
        })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })

  page.onLoad({ module: 'secret' })
  await flush()
  await page.loadMoreCenter()
  assert.deepEqual(requests, [0, 20])
  assert.equal(page.data.activeItems.length, 25)
  const idsBefore = page.data.activeItems.map((item) => item.id)
  const pageStartBefore = page.data.pageStart
  const hasMoreBefore = page.data.hasMore

  const stopsBefore = calls.stopPullDownRefresh
  const navLoadingBefore = calls.showNavLoading
  await page.onPullDownRefresh()

  assert.deepEqual(requests, [0, 20], 'secret pull-down must not issue a request')
  assert.equal(calls.stopPullDownRefresh, stopsBefore + 1)
  assert.equal(calls.showNavLoading, navLoadingBefore)
  assert.deepEqual(
    page.data.activeItems.map((item) => item.id),
    idsBefore
  )
  assert.equal(page.data.pageStart, pageStartBefore)
  assert.equal(page.data.hasMore, hasMoreBefore)
  assert.equal(page.data.loading, false)
})

test('my posts refresh failure restores paging so load more never re-appends the same items', async () => {
  let mode = 'initial'
  const starts = []
  const { page } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        starts.push(options.start)
        if (mode === 'fail') {
          return Promise.resolve({ success: false, message: 'center offline' })
        }
        if (mode === 'throw') {
          return Promise.reject(new Error('center network error'))
        }
        return Promise.resolve({
          success: true,
          data: {
            doing: [{ id: 101, name: '键盘', price: 100, location: '南苑' }],
            sold: [],
            off: []
          }
        })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } }) }
  })

  page.onLoad({ module: 'marketplace' })
  await flush()
  assert.deepEqual(
    page.data.activeItems.map((item) => item.id),
    [101]
  )
  const pagingBefore = { pageStart: page.data.pageStart, hasMore: page.data.hasMore }
  assert.equal(pagingBefore.hasMore, false)

  for (const failMode of ['fail', 'throw']) {
    mode = failMode
    await page.onPullDownRefresh()
    assert.equal(page.data.loadFailed, true)
    assert.equal(page.data.hasMore, pagingBefore.hasMore, `${failMode} restores hasMore`)
    assert.equal(page.data.pageStart, pagingBefore.pageStart, `${failMode} restores pageStart`)
  }

  starts.length = 0
  mode = 'initial'
  await page.loadMoreCenter()
  assert.deepEqual(starts, [], 'load more must not request when there are no more pages')
  assert.deepEqual(
    page.data.activeItems.map((item) => item.id),
    [101]
  )

  // Even if the server returns an already shown id, appending dedupes by id
  page.setData({ hasMore: true })
  await page.loadMoreCenter()
  assert.deepEqual(
    page.data.activeItems.map((item) => item.id),
    [101]
  )
})

test('shared communityCenter preserves secret module pagination after leaving and returning during loadMore', async () => {
  const requests = []
  const { page } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        const deferred = createDeferred()
        requests.push({ moduleId, start: options.start, size: options.size, deferred })
        return deferred.promise
      }
    },
    userApi: {
      getProfile: () => Promise.resolve({ success: true, data: {} })
    }
  })

  const makeSecrets = (prefix, count) =>
    Array.from({ length: count }, (_, idx) => ({
      id: prefix * 100 + idx + 1,
      type: 0,
      content: `树洞内容 ${prefix}-${idx + 1}`,
      publishTime: '2026-03-15 10:00',
      timer: 0
    }))

  // 1. Initial load (start: 0) + initial onShow
  page.onLoad({ module: 'secret' })
  page.onShow()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].start, 0)
  requests[0].deferred.resolve({ success: true, data: makeSecrets(1, 20) })
  await flush()
  assert.equal(page.data.activeItems.length, 20)
  assert.equal(page.data.pageStart, 20)
  assert.equal(page.data.hasMore, true)
  assert.equal(page.data.loadingMore, false)

  // 2. Start loading page 2 (start: 20)
  page.loadMoreCenter()
  assert.equal(requests.length, 2)
  assert.equal(requests[1].start, 20)
  assert.equal(page.data.loadingMore, true)

  // 3. Leave and return -> onShow reloads page 1 (start: 0)
  page.onShow()
  assert.equal(requests.length, 3)
  assert.equal(requests[2].start, 0)
  requests[2].deferred.resolve({ success: true, data: makeSecrets(2, 20) })
  await flush()
  assert.equal(page.data.activeItems.length, 20)
  assert.equal(page.data.loadingMore, false)

  // 4. Stale page 2 response arrives later -> must NOT leave loadingMore stuck or append stale items
  requests[1].deferred.resolve({ success: true, data: makeSecrets(9, 20) })
  await flush()
  assert.equal(page.data.loadingMore, false)
  assert.equal(page.data.activeItems.length, 20)
  assert.equal(page.data.activeItems[0].id, 201)

  // 5. Tapping load more again MUST issue start: 20 and append page 2
  page.loadMoreCenter()
  assert.deepEqual(
    requests.map((r) => r.start),
    [0, 20, 0, 20]
  )
  requests[3].deferred.resolve({ success: true, data: makeSecrets(3, 5) })
  await flush()
  assert.equal(page.data.activeItems.length, 25)
  assert.equal(page.data.loadingMore, false)
  assert.equal(page.data.hasMore, false)
})

test('communityCenter summaryProfile is written only by the latest load (stale profile response cannot overwrite newer)', async () => {
  const centerRequests = []
  const profileRequests = []

  const { page } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter() {
        const deferred = createDeferred()
        centerRequests.push(deferred)
        return deferred.promise
      }
    },
    userApi: {
      getProfile() {
        const deferred = createDeferred()
        profileRequests.push(deferred)
        return deferred.promise
      }
    }
  })

  page.onLoad({ module: 'marketplace' })
  page.retryLoad()
  assert.equal(centerRequests.length, 2)
  assert.equal(profileRequests.length, 2)

  // Load #2 resolves first with newer nickname
  centerRequests[1].resolve({ success: true, data: { doing: [], sold: [], off: [] } })
  profileRequests[1].resolve({
    success: true,
    data: { nickname: '新昵称', introduction: '最新简介', avatar: '/img/new.png' }
  })
  await flush()
  assert.equal(page.data.summaryProfile.nickname, '新昵称')

  // Stale load #1 resolves afterwards with older nickname -> must NOT overwrite
  centerRequests[0].resolve({ success: true, data: { doing: [], sold: [], off: [] } })
  profileRequests[0].resolve({
    success: true,
    data: { nickname: '旧昵称', introduction: '旧简介', avatar: '/img/old.png' }
  })
  await flush()
  assert.equal(page.data.summaryProfile.nickname, '新昵称')
  assert.equal(page.data.summaryProfile.introduction, '最新简介')
})

test('communityCenter refreshI18n keeps every loaded page and load-more continues at the right offset', async () => {
  const requests = []
  const { page } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        requests.push({ moduleId, start: options.start })
        if (moduleId === 'marketplace') {
          return Promise.resolve({
            success: true,
            data: {
              doing: [{ id: 1, name: '键盘', price: 10, location: '南苑' }],
              sold: [],
              off: []
            }
          })
        }
        return Promise.resolve({
          success: true,
          data:
            options.start === 0
              ? Array.from({ length: 20 }, (_, i) => ({
                  id: i + 1,
                  type: 0,
                  content: `p1-${i}`,
                  timer: 0
                }))
              : Array.from({ length: 20 }, (_, i) => ({
                  id: 100 + i,
                  type: 0,
                  content: `p2-${i}`,
                  timer: 0
                }))
        })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })

  // secret: two pages, then a language/theme refresh on show
  page.onLoad({ module: 'secret' })
  await flush()
  assert.equal(page.data.activeItems.length, 20)
  await page.loadMoreCenter()
  assert.equal(page.data.activeItems.length, 40)
  assert.equal(page.data.pageStart, 40)
  page.refreshI18n()
  assert.equal(page.data.activeItems.length, 40, 'refreshI18n must keep every loaded page')
  assert.equal(page.data.activeItems[39].id, 119)
  await page.loadMoreCenter()
  assert.deepEqual(
    requests.map((r) => r.start),
    [0, 20, 40]
  )

  // marketplace (aggregated object payload): refresh keeps all tab items and offers no further page
  const { page: market } = mountPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        requests.push({ moduleId, start: options.start })
        return Promise.resolve({
          success: true,
          data: {
            doing: [{ id: 1, name: '键盘', price: 10, location: '南苑' }],
            sold: [{ id: 2, name: '雨伞', price: 5, location: '北苑' }],
            off: []
          }
        })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })
  const before = requests.length
  market.onLoad({ module: 'marketplace' })
  await flush()
  market.refreshI18n()
  assert.equal(market.data.itemsByTab.doing.length, 1)
  assert.equal(market.data.itemsByTab.sold.length, 1)
  await market.loadMoreCenter()
  assert.equal(requests.length, before + 1, 'aggregated trade payload has no further page')
})

for (const [label, failOlder] of [
  ['rejects', (deferred) => deferred.reject(new Error('stale boom'))],
  [
    'resolves with success:false',
    (deferred) => deferred.resolve({ success: false, message: 'stale boom' })
  ]
]) {
  test(`communityCenter ignores an older load that ${label} after a newer load succeeded`, async () => {
    const requests = []
    const { page } = mountPage(CENTER_PAGE, {
      communityApi: {
        getCenter() {
          const deferred = createDeferred()
          requests.push(deferred)
          return deferred.promise
        }
      },
      userApi: {
        getProfile: () => Promise.resolve({ success: true, data: { nickname: '陈同学' } })
      }
    })

    page.onLoad({ module: 'marketplace' })
    page.retryLoad()
    assert.equal(requests.length, 2)

    requests[1].resolve({
      success: true,
      data: { doing: [{ id: 101, name: '在售键盘', price: 168 }], sold: [], off: [] }
    })
    await flush()
    assert.equal(page.data.activeItems[0].id, 101)
    assert.equal(page.data.loadFailed, false)

    failOlder(requests[0])
    await flush()
    assert.equal(page.data.activeItems[0].id, 101)
    assert.equal(page.data.loadFailed, false)
    assert.equal(page.data.loadErrorText, '')
    assert.equal(page.data.loading, false)
    assert.ok(!page.data.errorMessage, 'stale failure must not show a top tip')
  })
}
