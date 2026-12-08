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
  LIST_PAGE,
  SOCIAL_BLOCK_OPEN
} = require('./helpers/social-harness.js')

const SOCIAL_FEED_FIXTURES = {
  topic: (id) => ({
    id,
    topic: `话题${id}`,
    content: `话题正文 ${id}`,
    imageUrls: [`/img/topic-${id}.png`],
    likeCount: id,
    publishTime: '2026-03-15 10:00'
  }),
  express: (id) => ({
    id,
    nickname: `匿名同学${id}`,
    name: `TA${id}`,
    content: `表白内容 ${id}`,
    likeCount: id,
    commentCount: 2,
    publishTime: '2026-03-15 11:00'
  }),
  secret: (id) => ({
    id,
    type: id % 2,
    content: `树洞内容 ${id}`,
    timer: id % 2,
    likeCount: id,
    commentCount: 1,
    publishTime: '2026-03-15 12:00'
  }),
  dating: (id) => ({
    profileId: id,
    nickname: `室友${id}`,
    grade: 3,
    faculty: '软件工程',
    hometown: '广州',
    content: `靠谱室友 ${id}`,
    pictureURL: `/img/dating-${id}.png`
  }),
  photograph: (id) => ({
    id,
    title: `校园瞬间 ${id}`,
    content: `光影描述 ${id}`,
    firstImageUrl: `/img/photo-${id}.png`,
    likeCount: id,
    commentCount: 3,
    createTime: '2026-03-15 17:00'
  })
}

test('social list: error state vs no-results, retry banner, and search clearFilter across modules', async () => {
  const listWxml = read('pages/communityList/communityList.wxml')
  const socialBranch = extractBlockBranch(listWxml, SOCIAL_BLOCK_OPEN, 'communityList social')
  const banner = extractSocialRetryBanner(socialBranch, 'communityList social')
  assert.equal(banner.handler, 'retryLoad')
  const errorCond = socialBranch.match(
    /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="error">/
  )
  const noResultsCond = socialBranch.match(
    /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="no-results">/
  )
  const emptyCond = socialBranch.match(
    /wx:elif="\{\{([^}]+)\}\}">\s*<empty-state category="community">/
  )
  assert.ok(errorCond && noResultsCond && emptyCond)

  for (const moduleId of ['topic', 'express', 'secret', 'dating', 'photograph']) {
    let mode = 'fail'
    const { page } = mountSocialPage(LIST_PAGE, {
      communityApi: {
        getFeed() {
          if (mode === 'fail') {
            return Promise.reject(new Error(`${moduleId} offline`))
          }
          if (mode === 'fail-refresh') {
            return Promise.resolve({ success: false, message: `${moduleId} refresh failed` })
          }
          if (mode === 'empty') {
            return Promise.resolve({ success: true, data: [] })
          }
          return Promise.resolve({
            success: true,
            data: Array.from({ length: 10 }, (_, idx) => SOCIAL_FEED_FIXTURES[moduleId](idx + 1))
          })
        },
        getPhotographStats: () =>
          Promise.resolve({ success: true, data: { photos: 12, comments: 34, likes: 56 } })
      }
    })

    page.onLoad({ module: moduleId })
    await flush()

    // Initial failure shows error state, NEVER no-results or empty
    assert.equal(page.data.loadFailed, true, `${moduleId} enters loadFailed`)
    assert.equal(page.data.items.length, 0)
    assert.equal(evalCondition(errorCond[1], page.data), true)
    assert.equal(evalCondition(noResultsCond[1], page.data), false)
    assert.equal(evalCondition(emptyCond[1], page.data), false)

    // Retry recovers and renders 10 items
    mode = 'ok'
    await page.retryLoad()
    assert.equal(page.data.loadFailed, false)
    assert.equal(page.data.items.length, 10)
    assert.equal(page.data.finished, false)
    if (moduleId === 'photograph') {
      assert.deepEqual(page.data.stats, { photos: 12, comments: 34, likes: 56 })
    }

    // Refresh failure while items are already shown keeps items, keeps paging state, shows retry banner
    const pageBefore = page.data.currentPage
    const finishedBefore = page.data.finished
    mode = 'fail-refresh'
    await page.retryLoad()
    assert.equal(page.data.items.length, 10)
    assert.equal(page.data.currentPage, pageBefore)
    assert.equal(page.data.finished, finishedBefore)
    assert.equal(page.data.loadFailed, true)
    assert.equal(page.data.loadErrorText, `${moduleId} refresh failed`)
    assert.equal(evalCondition(banner.condition, page.data), true)
    assert.equal(evalCondition(errorCond[1], page.data), false)

    // Tapping the banner retry button reloads cleanly
    mode = 'ok'
    await page[banner.handler]()
    assert.equal(page.data.loadFailed, false)
    assert.equal(evalCondition(banner.condition, page.data), false)

    // Searchable social modules (topic, express) show no-results on empty search and recover via resetFilter
    if (moduleId === 'topic' || moduleId === 'express') {
      mode = 'empty'
      page.handleSearchInput({ detail: { value: '不存在的词' } })
      page.submitSearch()
      await flush()
      assert.equal(page.data.loadFailed, false)
      assert.equal(page.data.hasActiveFilter, true)
      assert.ok(page.data.noResultsText.includes('不存在的词'))
      assert.equal(evalCondition(noResultsCond[1], page.data), true)
      assert.equal(evalCondition(errorCond[1], page.data), false)

      mode = 'ok'
      page.resetFilter()
      await flush()
      assert.equal(page.data.searchKeyword, '')
      assert.equal(page.data.hasActiveFilter, false)
      assert.equal(page.data.items.length, 10)
    }
  }
})

test('social list: latest-request-wins ignores stale success and stale failure across tab/search/unload', async () => {
  // 1. Dating tab race (area 0 -> area 1 -> area 0) with stale success and stale reject
  const datingRequests = []
  const { page: datingPage } = mountSocialPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        const deferred = createDeferred()
        datingRequests.push({ moduleId, options, deferred })
        return deferred.promise
      }
    }
  })

  datingPage.onLoad({ module: 'dating' })
  await flush()
  assert.deepEqual(
    datingPage.data.tabs.map((tab) => tab.value),
    [0, 1]
  )
  assert.equal(datingRequests[0].options.area, 0)

  datingPage.switchTab({ currentTarget: { dataset: { index: 1 } } })
  assert.equal(datingRequests.length, 2)
  assert.equal(datingRequests[1].options.area, 1)

  // Latest request (area 1) resolves first
  datingRequests[1].deferred.resolve({
    success: true,
    data: [SOCIAL_FEED_FIXTURES.dating(702)]
  })
  await flush()
  assert.equal(datingPage.data.items[0].id, 702)
  assert.equal(datingPage.data.loadFailed, false)

  // Older area 0 rejects -> must NOT overwrite or show error
  datingRequests[0].deferred.reject(new Error('stale area 0 error'))
  await flush()
  assert.equal(datingPage.data.items[0].id, 702)
  assert.equal(datingPage.data.loadFailed, false)
  assert.ok(!datingPage.data.errorMessage)

  // 2. Topic search race with stale { success: false } and stale success
  const topicRequests = []
  const { page: topicPage } = mountSocialPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        const deferred = createDeferred()
        topicRequests.push({ options, deferred })
        return deferred.promise
      }
    }
  })

  topicPage.onLoad({ module: 'topic' })
  await flush()
  topicPage.handleSearchInput({ detail: { value: '春招' } })
  topicPage.submitSearch()
  topicPage.handleSearchInput({ detail: { value: '图书馆' } })
  topicPage.submitSearch()
  assert.equal(topicRequests.length, 3)

  topicRequests[2].deferred.resolve({
    success: true,
    data: [SOCIAL_FEED_FIXTURES.topic(502)]
  })
  await flush()
  assert.equal(topicPage.data.items[0].id, 502)

  topicRequests[1].deferred.resolve({ success: false, message: 'stale search fail' })
  topicRequests[0].deferred.resolve({ success: true, data: [SOCIAL_FEED_FIXTURES.topic(501)] })
  await flush()
  assert.equal(topicPage.data.items[0].id, 502)
  assert.equal(topicPage.data.loadFailed, false)
  assert.ok(!topicPage.data.errorMessage)

  // 3. Photograph tabs (生活照 feedValue: 1, 校园照 feedValue: 0) and stale stats guard
  const photoRequests = []
  const statsRequests = []
  const { page: photoPage } = mountSocialPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        const deferred = createDeferred()
        photoRequests.push({ options, deferred })
        return deferred.promise
      },
      getPhotographStats() {
        const deferred = createDeferred()
        statsRequests.push(deferred)
        return deferred.promise
      }
    }
  })

  photoPage.onLoad({ module: 'photograph' })
  await flush()
  assert.deepEqual(
    photoPage.data.tabs.map((tab) => tab.feedValue),
    [1, 0]
  )
  assert.equal(photoRequests[0].options.type, 1)

  photoPage.switchTab({ currentTarget: { dataset: { index: 1 } } })
  assert.equal(photoRequests[1].options.type, 0)

  photoPage.onShow()
  assert.equal(statsRequests.length, 2)
  statsRequests[1].resolve({ success: true, data: { photos: 20, comments: 40, likes: 80 } })
  await flush()
  statsRequests[0].resolve({ success: true, data: { photos: 1, comments: 2, likes: 3 } })
  await flush()
  assert.deepEqual(photoPage.data.stats, { photos: 20, comments: 40, likes: 80 })

  // Unload invalidates pending feed response
  photoPage.onUnload()
  photoRequests[1].deferred.resolve({
    success: true,
    data: [SOCIAL_FEED_FIXTURES.photograph(999)]
  })
  await flush()
  assert.equal(photoPage.data.items.length, 0)
})

test('social list: pagination appends with dedupe by id/profileId, handles loadMore failure, and enforces publish/nav wiring', async () => {
  // 1. Dating pagination dedupes by profileId
  let datingPageMode = 'p1'
  const { page: datingPage, calls: datingCalls } = mountSocialPage(LIST_PAGE, {
    communityApi: {
      getFeed(moduleId, options) {
        if (options.start === 0) {
          return Promise.resolve({
            success: true,
            data: Array.from({ length: 10 }, (_, idx) => SOCIAL_FEED_FIXTURES.dating(700 + idx))
          })
        }
        if (datingPageMode === 'fail-p2') {
          return Promise.resolve({ success: false, message: 'p2 offline' })
        }
        return Promise.resolve({
          success: true,
          data: [
            SOCIAL_FEED_FIXTURES.dating(709), // duplicate from page 1
            SOCIAL_FEED_FIXTURES.dating(710)
          ]
        })
      }
    }
  })

  datingPage.onLoad({ module: 'dating' })
  await flush()
  assert.equal(datingPage.data.items.length, 10)
  assert.equal(datingPage.data.finished, false)

  datingPageMode = 'fail-p2'
  await datingPage.onReachBottom()
  assert.equal(datingPage.data.loadMoreFailed, true)
  assert.equal(datingPage.data.items.length, 10)

  datingPageMode = 'ok-p2'
  await datingPage.retryLoadMore()
  assert.equal(datingPage.data.loadMoreFailed, false)
  assert.equal(datingPage.data.items.length, 11, 'duplicate profileId 709 must be deduped')
  assert.deepEqual(
    datingPage.data.items.slice(9).map((item) => item.id),
    [709, 710]
  )
  assert.equal(datingPage.data.finished, true)

  // Actions wired: openDetail, openPublish, openCenter, onShareAppMessage
  datingPage.openDetail({ currentTarget: { dataset: { index: 0 } } })
  datingPage.openPublish()
  datingPage.openCenter()
  assert.deepEqual(datingCalls.navigateTo, [
    '/pages/communityDetail/communityDetail?module=dating&id=700',
    '/pages/communityPublish/communityPublish?module=dating',
    '/pages/communityCenter/communityCenter?module=dating'
  ])
  assert.equal(
    datingPage.onShareAppMessage().path,
    '/pages/communityList/communityList?module=dating'
  )

  // 2. Secret and express keep publishEnabled === false guard while allowing center & detail
  for (const anonModule of ['secret', 'express']) {
    const { page, calls } = mountSocialPage(LIST_PAGE, {
      communityApi: {
        getFeed: () =>
          Promise.resolve({ success: true, data: [SOCIAL_FEED_FIXTURES[anonModule](301)] })
      }
    })
    page.onLoad({ module: anonModule })
    await flush()
    assert.equal(page.data.moduleConfig.publishEnabled, false)
    page.openPublish()
    assert.equal(calls.navigateTo.length, 0, `${anonModule} must block publish navigation`)
    assert.ok(calls.topTips.length > 0)
    page.openCenter()
    page.openDetail({ currentTarget: { dataset: { index: 0 } } })
    assert.deepEqual(calls.navigateTo, [
      `/pages/communityCenter/communityCenter?module=${anonModule}`,
      `/pages/communityDetail/communityDetail?module=${anonModule}&id=301`
    ])
  }
})
