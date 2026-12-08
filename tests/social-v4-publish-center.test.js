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
  PUBLISH_PAGE,
  CENTER_PAGE,
  SOCIAL_BLOCK_OPEN
} = require('./helpers/social-harness.js')

test('social publish: topic, dating and photograph validate, map options/images and submit exact payloads', async () => {
  const published = []
  const uploadStub = {
    uploadLocalFileByPresignedUrl: () => Promise.resolve('upload/single.jpg'),
    uploadLocalFilesByPresignedUrl: (files) =>
      Promise.resolve(files.map((_, idx) => `upload/${idx}.jpg`))
  }
  const apiStub = {
    publish(moduleId, payload) {
      published.push({ moduleId, payload })
      return Promise.resolve({ success: true })
    }
  }

  // 1. Topic publish (up to 9 images, optional)
  const { page: topicPage, calls: topicCalls } = mountSocialPage(PUBLISH_PAGE, {
    communityApi: apiStub,
    uploadService: uploadStub
  })
  topicPage.onLoad({ module: 'topic' })
  await flush()
  assert.equal(topicPage.data.imageLimit, 9)

  topicPage.submitPublish()
  assert.equal(published.length, 0)
  assert.ok(topicCalls.topTips.length > 0)

  topicPage.setFieldValue({
    currentTarget: { dataset: { field: 'topic' } },
    detail: { value: ' 校园春色 ' }
  })
  topicPage.setFieldValue({
    currentTarget: { dataset: { field: 'content' } },
    detail: { value: '北门木棉开了' }
  })
  topicPage.chooseImages()
  topicPage.previewUploadImage({ currentTarget: { dataset: { index: 0 } } })
  assert.equal(topicCalls.previewImage.length, 1)
  topicPage.submitPublish()
  await flush()
  assert.deepEqual(published[0], {
    moduleId: 'topic',
    payload: { topic: '校园春色', content: '北门木棉开了', imageKeys: ['upload/0.jpg'] }
  })

  // 2. Dating publish (area segmented pills + grade picker + qq/wechat rule + single image)
  const { page: datingPage } = mountSocialPage(PUBLISH_PAGE, {
    communityApi: apiStub,
    uploadService: uploadStub
  })
  datingPage.onLoad({ module: 'dating' })
  await flush()

  const setDating = (field, value) =>
    datingPage.setFieldValue({ currentTarget: { dataset: { field } }, detail: { value } })
  setDating('nickname', '阿远')
  setDating('faculty', '软件工程')
  setDating('hometown', '汕头')
  setDating('content', '爱干净作息规律')

  // Missing both qq & wechat must block submission
  datingPage.submitPublish()
  await flush()
  assert.equal(published.length, 1)

  setDating('wechat', 'wx_ayuan')
  datingPage.selectDatingArea({ currentTarget: { dataset: { index: 1 } } })
  datingPage.handlePickerChange({
    currentTarget: { dataset: { field: 'datingGradeIndex' } },
    detail: { value: 2 }
  })
  datingPage.chooseImages()
  datingPage.submitPublish()
  await flush()
  assert.deepEqual(published[1], {
    moduleId: 'dating',
    payload: {
      nickname: '阿远',
      grade: 3,
      area: 1,
      faculty: '软件工程',
      hometown: '汕头',
      qq: '',
      wechat: 'wx_ayuan',
      content: '爱干净作息规律',
      imageKey: 'upload/single.jpg'
    }
  })

  // 3. Photograph publish (type segmented pills + required image)
  const { page: photoPage } = mountSocialPage(PUBLISH_PAGE, {
    communityApi: apiStub,
    uploadService: uploadStub
  })
  photoPage.onLoad({ module: 'photograph' })
  await flush()

  photoPage.setFieldValue({
    currentTarget: { dataset: { field: 'title' } },
    detail: { value: '雨后北门' }
  })
  photoPage.setFieldValue({
    currentTarget: { dataset: { field: 'content' } },
    detail: { value: '傍晚光线很好' }
  })
  // Missing image blocks submit
  photoPage.submitPublish()
  await flush()
  assert.equal(published.length, 2)

  photoPage.selectPhotographType({ currentTarget: { dataset: { index: 1 } } })
  photoPage.chooseImages()
  photoPage.submitPublish()
  await flush()
  assert.deepEqual(published[2], {
    moduleId: 'photograph',
    payload: {
      title: '雨后北门',
      content: '傍晚光线很好',
      type: 2,
      imageKeys: ['upload/0.jpg']
    }
  })

  // 4. Secret & express publish entry remains blocked by publishEnabled === false modal
  for (const blockedId of ['secret', 'express']) {
    const { page, calls } = mountSocialPage(PUBLISH_PAGE, { communityApi: apiStub })
    page.onLoad({ module: blockedId })
    assert.equal(calls.modals.length, 1, `${blockedId} must show unsupported modal on publish load`)
  }
})

test('dating center: preserves 3 tabs, pick accept/reject, contact copy, hide profile, and error propagation', async () => {
  // 1. Partial backend failure inside dating.getCenter must propagate to loadFailed (never empty list)
  let reqCount = 0
  const { page: failPage } = mountSocialPage(CENTER_PAGE, {
    requestService: {
      request() {
        reqCount += 1
        if (reqCount === 2) {
          return Promise.resolve({ success: false, message: 'sent picks offline' })
        }
        return Promise.resolve({ success: true, data: [] })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })
  failPage.onLoad({ module: 'dating' })
  await flush()
  assert.equal(failPage.data.loadFailed, true)
  assert.equal(failPage.data.loadErrorText, 'sent picks offline')
  assert.equal(failPage.data.activeItems.length, 0)

  // 2. Full dating center workflow across received, sent, posts tabs
  const pickUpdates = []
  const profileUpdates = []
  const { page, calls } = mountSocialPage(CENTER_PAGE, {
    communityApi: {
      getCenter: () =>
        Promise.resolve({
          success: true,
          data: {
            received: [
              {
                pickId: 801,
                state: 0,
                content: '认识一下',
                createTime: '2026-03-14 20:00',
                roommateProfile: { nickname: '林同学', pictureURL: '/img/a.png' }
              }
            ],
            sent: [
              {
                pickId: 802,
                state: 1,
                content: '一起夜跑',
                createTime: '2026-03-14 21:00',
                roommateProfile: {
                  nickname: '夜跑学长',
                  qq: '123456',
                  wechat: 'wx_run',
                  pictureURL: '/img/b.png'
                }
              },
              {
                pickId: 803,
                state: 0,
                content: '等回复',
                createTime: '2026-03-14 22:00',
                roommateProfile: { nickname: '等待中', qq: '999', wechat: 'hidden' }
              }
            ],
            profiles: [
              {
                profileId: 701,
                nickname: '阿远的室友',
                content: '靠谱室友',
                state: 1,
                createTime: '2026-03-12 14:10',
                pictureURL: '/img/c.png'
              }
            ]
          }
        }),
      updateDatingPickState(id, state) {
        pickUpdates.push({ id, state })
        return Promise.resolve({ success: true })
      },
      updateDatingProfileState(id, state) {
        profileUpdates.push({ id, state })
        return Promise.resolve({ success: true })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })

  page.onLoad({ module: 'dating' })
  await flush()
  assert.deepEqual(
    page.data.tabs.map((tab) => tab.key),
    ['received', 'sent', 'posts']
  )
  assert.equal(page.data.activeTabKey, 'received')
  assert.deepEqual(
    page.data.activeItems[0].actions.map((a) => a.id),
    ['acceptPick', 'rejectPick']
  )

  page.handleAction({ currentTarget: { dataset: { action: 'acceptPick', id: 801 } } })
  page.handleAction({ currentTarget: { dataset: { action: 'rejectPick', id: 801 } } })
  await flush()
  assert.deepEqual(pickUpdates, [
    { id: 801, state: 1 },
    { id: 801, state: -1 }
  ])

  page.switchTab({ currentTarget: { dataset: { key: 'sent' } } })
  assert.equal(page.data.activeItems[0].qq, '123456')
  assert.equal(page.data.activeItems[0].wechat, 'wx_run')
  assert.equal(page.data.activeItems[1].qq, '')
  assert.equal(page.data.activeItems[1].wechat, '')
  page.copyValue({ currentTarget: { dataset: { value: '123456' } } })
  assert.deepEqual(calls.clipboard, ['123456'])

  page.switchTab({ currentTarget: { dataset: { key: 'posts' } } })
  page.openDetail({ currentTarget: { dataset: { id: 701, index: 0 } } })
  assert.deepEqual(calls.navigateTo, [
    '/pages/communityDetail/communityDetail?module=dating&id=701'
  ])
  page.handleAction({ currentTarget: { dataset: { action: 'hideProfile', id: 701 } } })
  await flush()
  assert.deepEqual(profileUpdates, [{ id: 701, state: 0 }])
})

test('social center: pagination with dedupe, failed refresh keeps items + paging + retry banner, and latest-request-wins', async () => {
  const centerWxml = read('pages/communityCenter/communityCenter.wxml')
  const socialBranch = extractBlockBranch(centerWxml, SOCIAL_BLOCK_OPEN, 'communityCenter social')
  const banner = extractSocialRetryBanner(socialBranch, 'communityCenter social')
  assert.equal(banner.handler, 'retryLoad')

  let mode = 'p1'
  const starts = []
  const { page } = mountSocialPage(CENTER_PAGE, {
    communityApi: {
      getCenter(moduleId, options) {
        starts.push(options.start)
        if (mode === 'fail-refresh') {
          return Promise.resolve({ success: false, message: 'center refresh down' })
        }
        if (mode === 'fail-more') {
          return Promise.reject(new Error('load more down'))
        }
        if (options.start === 0) {
          return Promise.resolve({
            success: true,
            data: Array.from({ length: 20 }, (_, idx) => ({
              id: 500 + idx,
              topic: `话题${idx}`,
              content: `正文${idx}`,
              publishTime: '2026-03-15'
            }))
          })
        }
        return Promise.resolve({
          success: true,
          data: [
            { id: 519, topic: '重复项', content: '重复', publishTime: '2026-03-15' },
            { id: 520, topic: '新项', content: '新增', publishTime: '2026-03-15' }
          ]
        })
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })

  page.onLoad({ module: 'topic' })
  page.onShow()
  await flush()
  assert.equal(page.data.activeItems.length, 20)
  assert.equal(page.data.pageStart, 20)
  assert.equal(page.data.hasMore, true)

  // Load more failure keeps items and flags loadMoreFailed, then retry appends with dedupe
  mode = 'fail-more'
  await page.loadMoreCenter()
  assert.equal(page.data.loadMoreFailed, true)
  assert.equal(page.data.activeItems.length, 20)

  mode = 'ok'
  await page.loadMoreCenter()
  assert.equal(page.data.loadMoreFailed, false)
  assert.equal(page.data.activeItems.length, 21, 'duplicate id 519 must be deduped')
  assert.equal(page.data.hasMore, false)

  // Refresh failure on returning (onShow) keeps items, restores paging, shows retry banner
  const pagingBefore = { pageStart: page.data.pageStart, hasMore: page.data.hasMore }
  mode = 'fail-refresh'
  page.onShow()
  await flush()
  assert.equal(page.data.activeItems.length, 21)
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.pageStart, pagingBefore.pageStart)
  assert.equal(page.data.hasMore, pagingBefore.hasMore)
  assert.equal(evalCondition(banner.condition, page.data), true)

  // Stale center request resolving/failing after a newer retryLoad cannot overwrite state
  const pending = []
  const { page: racePage } = mountSocialPage(CENTER_PAGE, {
    communityApi: {
      getCenter() {
        const deferred = createDeferred()
        pending.push(deferred)
        return deferred.promise
      }
    },
    userApi: { getProfile: () => Promise.resolve({ success: true, data: {} }) }
  })
  racePage.onLoad({ module: 'photograph' })
  racePage.retryLoad()
  pending[1].resolve({
    success: true,
    data: [{ id: 901, title: '最新作品', content: '新', createTime: '2026-03-15' }]
  })
  await flush()
  pending[0].reject(new Error('stale fail'))
  await flush()
  assert.equal(racePage.data.activeItems[0].id, 901)
  assert.equal(racePage.data.loadFailed, false)
  assert.ok(!racePage.data.errorMessage)
})
