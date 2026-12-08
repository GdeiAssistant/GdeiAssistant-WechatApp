const test = require('node:test')
const assert = require('node:assert/strict')

const {
  read,
  flush,
  createDeferred,
  extractBlockBranch,
  evalCondition,
  mountSocialPage,
  extractSocialRetryBanner,
  COMMUNITY_API,
  REQUEST_SERVICE,
  LIST_PAGE,
  CENTER_PAGE,
  DETAIL_PAGE,
  PUBLISH_PAGE,
  SOCIAL_BLOCK_OPEN
} = require('./helpers/social-harness.js')
const { freshRequire, stubModule } = require('./helpers/module.js')

function topicItem(id) {
  return { id, topic: `话题${id}`, content: `正文${id}`, likeCount: id, publishTime: '2026-03-15' }
}

function centerItem(id) {
  return { id, topic: `话题${id}`, content: `正文${id}`, publishTime: '2026-03-15' }
}

test('center: refresh during load-more and consecutive failed refreshes keep the paging restore point', async () => {
  const calls = []
  let mode = 'ok'
  const pendingMore = createDeferred()
  const { page } = mountSocialPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        calls.push(options.start)
        if (mode === 'fail') return Promise.resolve({ success: false, message: 'down' })
        if (mode === 'more') return pendingMore.promise
        if (options.start === 0) {
          return Promise.resolve({
            success: true,
            data: Array.from({ length: 20 }, (_, i) => centerItem(500 + i))
          })
        }
        return Promise.resolve({ success: true, data: [centerItem(520)] })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })
  page.onLoad({ module: 'topic' })
  page.onShow()
  await flush()
  assert.equal(page.data.pageStart, 20)

  // Load-more starts, a refresh starts before it returns: next page must still start at 20.
  mode = 'more'
  const more = page.loadMoreCenter()
  mode = 'ok'
  const refresh = page.loadCenter()
  assert.equal(page.data.pageStart, 20, 'refresh start must not reset pageStart')
  // while refreshing, load-more must not run with the old paging
  const before = calls.length
  await page.loadMoreCenter()
  assert.equal(calls.length, before)
  pendingMore.resolve({ success: true, data: [centerItem(520)] })
  await Promise.all([more, refresh])
  await flush()
  assert.equal(page.data.pageStart, 20)
  assert.equal(page.data.activeItems.length, 20)
  mode = 'ok'
  await page.loadMoreCenter()
  assert.equal(calls[calls.length - 1], 20)
  assert.equal(page.data.pageStart, 21)
  assert.equal(page.data.hasMore, false)

  // Two failed refreshes in a row keep the restore point (21, false)
  mode = 'fail'
  await page.loadCenter()
  await page.loadCenter()
  assert.equal(page.data.pageStart, 21)
  assert.equal(page.data.hasMore, false)
  assert.equal(page.data.activeItems.length, 21)
})

test('list: only the five campus-social modules dedupe page 2; every other module appends like HEAD', async () => {
  const generic = (id) => ({
    id,
    title: `标题${id}`,
    content: `正文${id}`,
    type: 0,
    publishTime: 't'
  })
  const cases = [
    ['marketplace', (id) => ({ id, name: `商品${id}`, price: 1, type: 8, location: '北区' }), 12],
    ['lostandfound', (id) => ({ id, name: `失物${id}`, type: 8, location: '北区' }), 12],
    ['delivery', (id) => ({ orderId: id, title: `跑腿${id}`, content: 'x', price: 1 }), 12],
    ['topic', topicItem, 11],
    ['express', generic, 11],
    ['secret', generic, 11],
    ['dating', generic, 11],
    ['photograph', generic, 11]
  ]
  for (const [moduleId, make, expected] of cases) {
    const { page } = mountSocialPage(LIST_PAGE, {
      communityApi: {
        getFeed(m, options) {
          if (options.start === 0) {
            return Promise.resolve({
              success: true,
              data: Array.from({ length: 10 }, (_, i) => make(i + 1))
            })
          }
          return Promise.resolve({ success: true, data: [make(10), make(11)] })
        },
        getPhotographStats: () => Promise.resolve({ success: true, data: {} })
      }
    })
    page.onLoad({ module: moduleId })
    await flush()
    await page.onReachBottom()
    assert.equal(page.data.items.length, expected, moduleId)
  }
})

test('photograph stats: any failed sub-request is a failure and the shown numbers are kept', async () => {
  const sub = [
    { success: true, data: 3 },
    { success: true, data: 4 },
    { success: true, data: 5 }
  ]
  let i = 0
  stubModule(REQUEST_SERVICE, {
    request: () => Promise.resolve(sub[i++ % 3])
  })
  const api = freshRequire(COMMUNITY_API)
  assert.deepEqual((await api.getPhotographStats()).data, { photos: 3, comments: 4, likes: 5 })
  sub[2] = { success: false, data: null }
  const failed = await api.getPhotographStats()
  assert.equal(failed.success, false)
  assert.equal(failed.data, null)

  let statsMode = 'ok'
  const { page, calls } = mountSocialPage(LIST_PAGE, {
    communityApi: {
      getFeed: () =>
        Promise.resolve({ success: true, data: [{ id: 1, title: 'a', content: 'b' }] }),
      getPhotographStats: () =>
        Promise.resolve(
          statsMode === 'ok'
            ? { success: true, data: { photos: 8, comments: 8, likes: 8 } }
            : { success: false, data: null, message: '统计失败' }
        )
    }
  })
  page.onLoad({ module: 'photograph' })
  await flush()
  assert.deepEqual(page.data.stats, { photos: 8, comments: 8, likes: 8 })
  statsMode = 'fail'
  page.onShow()
  await flush()
  assert.deepEqual(page.data.stats, { photos: 8, comments: 8, likes: 8 })
  assert.ok(calls.topTips.includes('统计失败'))
  assert.equal(page.data.errorMessage, '统计失败')

  // Review sequence: stats fails while a list request succeeds in the same cycle, either order
  for (const statsFirst of [true, false]) {
    let statsNext = Promise.resolve({ success: true, data: { photos: 1, comments: 1, likes: 1 } })
    let feedNext = Promise.resolve({ success: true, data: [{ id: 1, title: 'a', content: 'b' }] })
    const m = mountSocialPage(LIST_PAGE, {
      communityApi: { getFeed: () => feedNext, getPhotographStats: () => statsNext }
    })
    m.page.onLoad({ module: 'photograph' })
    await flush()
    const statsDef = createDeferred()
    const feedDef = createDeferred()
    statsNext = statsDef.promise
    feedNext = feedDef.promise
    m.page.onShow()
    const feed = m.page.loadFeed(1, true)
    const failStats = () => statsDef.resolve({ success: false, data: null, message: '统计失败' })
    const okFeed = () =>
      feedDef.resolve({ success: true, data: [{ id: 2, title: 'c', content: 'd' }] })
    if (statsFirst) {
      failStats()
      await flush()
      okFeed()
    } else {
      okFeed()
      await flush()
      failStats()
    }
    await feed
    await flush()
    assert.equal(m.page.data.items.length, 1)
    assert.equal(m.page.data.errorMessage, '统计失败', `stats tip kept (statsFirst=${statsFirst})`)
  }
})

test('list: resubmitting the same keyword keeps results and paging on failure; trade search still clears', async () => {
  const listWxml = read('pages/communityList/communityList.wxml')
  const banner = extractSocialRetryBanner(
    extractBlockBranch(listWxml, SOCIAL_BLOCK_OPEN, 'communityList social'),
    'communityList social'
  )
  let fail = false
  const { page } = mountSocialPage(LIST_PAGE, {
    communityApi: {
      getFeed(m, options) {
        if (fail) return Promise.reject(new Error('search down'))
        return Promise.resolve({
          success: true,
          data:
            options.start === 0
              ? Array.from({ length: 10 }, (_, i) => topicItem(i + 1))
              : [topicItem(11)]
        })
      }
    }
  })
  page.onLoad({ module: 'topic' })
  await flush()
  page.handleSearchInput({ detail: { value: '春招' } })
  page.submitSearch()
  await flush()
  await page.onReachBottom()
  assert.equal(page.data.items.length, 11)
  assert.equal(page.data.currentPage, 2)

  fail = true
  page.submitSearch()
  assert.equal(page.data.items.length, 11, 'results stay while the new request is in flight')
  await flush()
  assert.equal(page.data.items.length, 11)
  assert.equal(page.data.currentPage, 2)
  assert.equal(page.data.finished, true)
  assert.equal(evalCondition(banner.condition, page.data), true)

  // A different keyword still starts from a clean list
  page.handleSearchInput({ detail: { value: '实习' } })
  page.submitSearch()
  assert.equal(page.data.items.length, 0)
  await flush()
})

test('list: same-keyword search after an empty result keeps finished while in flight and on failure', async () => {
  let mode = 'empty'
  const pending = createDeferred()
  const { page } = mountSocialPage(LIST_PAGE, {
    communityApi: {
      getFeed() {
        if (mode === 'pending') return pending.promise
        if (mode === 'fail') return Promise.reject(new Error('down'))
        return Promise.resolve({ success: true, data: [] })
      }
    }
  })
  page.onLoad({ module: 'topic' })
  await flush()
  page.handleSearchInput({ detail: { value: '无结果' } })
  page.submitSearch()
  await flush()
  assert.equal(page.data.items.length, 0)
  assert.equal(page.data.finished, true)

  mode = 'pending'
  page.submitSearch()
  assert.equal(page.data.finished, true, 'finished kept while the request is in flight')
  assert.equal(page.data.currentPage, 1)
  pending.resolve({ success: true, data: [] })
  await flush()
  assert.equal(page.data.finished, true)

  mode = 'fail'
  page.submitSearch()
  await flush()
  assert.equal(page.data.finished, true, 'finished restored after failure')
  assert.equal(page.data.loadFailed, true)
})

test('list: same-keyword search still clears results for non-social modules', async () => {
  const makers = {
    marketplace: (id) => ({ id, name: `商品${id}`, price: 1, type: 8, location: '北区' }),
    lostandfound: (id) => ({ id, name: `失物${id}`, type: 8, location: '北区' }),
    delivery: (id) => ({ orderId: id, title: `跑腿${id}`, content: 'x', price: 1 })
  }
  for (const moduleId of Object.keys(makers)) {
    const pending = createDeferred()
    let hold = false
    const { page } = mountSocialPage(LIST_PAGE, {
      communityApi: {
        getFeed: () =>
          hold
            ? pending.promise
            : Promise.resolve({ success: true, data: [makers[moduleId](1), makers[moduleId](2)] })
      }
    })
    page.onLoad({ module: moduleId })
    await flush()
    page.handleSearchInput({ detail: { value: '书' } })
    page.submitSearch()
    await flush()
    assert.equal(page.data.items.length, 2, moduleId)
    hold = true
    page.submitSearch()
    assert.equal(page.data.items.length, 0, `${moduleId} clears on same-keyword search`)
    assert.equal(page.data.rawItems.length, 0, moduleId)
    pending.resolve({ success: true, data: [] })
    await flush()
  }
})

test('topic detail: two quick like taps send one request and add one like', async () => {
  const posts = []
  const pending = createDeferred()
  const { page } = mountSocialPage(DETAIL_PAGE, {
    communityApi: {
      getDetail: () =>
        Promise.resolve({
          success: true,
          data: { id: 501, topic: 'x', content: 'y', likeCount: 5, liked: false, publishTime: 't' }
        }),
      toggleLike(moduleId, id, value) {
        posts.push(value)
        return pending.promise
      }
    },
    socialAvatar: { resolve: (url) => Promise.resolve(url) }
  })
  page.onLoad({ module: 'topic', id: '501' })
  await flush()
  await flush()
  page.toggleLike()
  page.toggleLike()
  pending.resolve({ success: true })
  await flush()
  await flush()
  assert.equal(posts.length, 1)
  assert.equal(page.data.detail.likeCount, 6)
})

test('detail: comments show a loading state, not "no comments", until they return', async () => {
  const detailWxml = read('pages/communityDetail/communityDetail.wxml')
  const branch = extractBlockBranch(detailWxml, SOCIAL_BLOCK_OPEN, 'communityDetail social')
  const emptyCond = branch.match(
    /<text class="v4-fine social_v4_comments_empty" wx:elif="\{\{([^}]+)\}\}">\{\{t\.noComments\}\}/
  )
  const loadingCond = branch.match(
    /<text class="v4-fine social_v4_comments_empty" wx:elif="\{\{([^}]+)\}\}">\{\{t\.loading\}\}/
  )
  assert.ok(emptyCond && loadingCond)
  // WXML order decides which branch wins: the loading branch must come before the empty one
  assert.ok(
    branch.indexOf(loadingCond[0]) < branch.indexOf(emptyCond[0]),
    'loading branch must precede the empty branch'
  )
  const commentsReq = createDeferred()
  const { page } = mountSocialPage(DETAIL_PAGE, {
    communityApi: {
      getDetail: () =>
        Promise.resolve({
          success: true,
          data: { id: 301, type: 0, content: '树洞', publishTime: '2026-03-15' }
        }),
      getComments: () => commentsReq.promise
    },
    socialAvatar: { resolve: (url) => Promise.resolve(url) }
  })
  const visibleEmpty = () => {
    // Walk the wx:elif chain in the order it appears in the WXML
    const noList = !page.data.comments.length
    const chain = [
      [branch.indexOf(loadingCond[0]), loadingCond[1], 'loading'],
      [branch.indexOf(emptyCond[0]), emptyCond[1], 'empty']
    ].sort((a, b) => a[0] - b[0])
    for (const [, cond, name] of chain) {
      if (evalCondition(cond, page.data)) return noList && name === 'empty'
    }
    return false
  }
  page.onLoad({ module: 'secret', id: '301' })
  await flush()
  await flush()
  assert.ok(page.data.detail)
  assert.equal(evalCondition(loadingCond[1], page.data), true)
  assert.equal(visibleEmpty(), false)
  commentsReq.resolve({ success: true, data: [] })
  await flush()
  assert.equal(evalCondition(loadingCond[1], page.data), false)
  assert.equal(visibleEmpty(), true)
})

test('publish: every publishable social module shows its description under the title', async () => {
  const wxml = read('pages/communityPublish/communityPublish.wxml')
  const branch = extractBlockBranch(wxml, SOCIAL_BLOCK_OPEN, 'communityPublish social')
  const m = branch.match(/<text class="v4-fine social_v4_publish_summary">\{\{([^}]+)\}\}<\/text>/)
  assert.ok(m, 'publish page must render the module summary')
  for (const moduleId of ['topic', 'dating', 'photograph']) {
    const { page } = mountSocialPage(PUBLISH_PAGE, {
      communityApi: { publish: () => Promise.resolve({ success: true }) }
    })
    page.onLoad({ module: moduleId })
    await flush()
    const summary = page.data.moduleConfig.summary
    assert.ok(summary, `${moduleId} has a summary`)
    const shown = require('node:vm').runInNewContext(m[1], {
      isEditMode: false,
      moduleConfig: page.data.moduleConfig,
      t: page.data.t
    })
    assert.equal(shown, summary)
  }
})
