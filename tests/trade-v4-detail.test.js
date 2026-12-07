const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')

const {
  read,
  flush,
  createDeferred,
  mountPage,
  DETAIL_PAGE
} = require('./helpers/trade-harness.js')

test('detail screen: preserves image preview, copy/call contact, author profile, share, error retry and latest-request-wins', async () => {
  const requests = []
  const { page, calls } = mountPage(DETAIL_PAGE, {
    communityApi: {
      getDetail(moduleId, id) {
        const deferred = createDeferred()
        requests.push({ moduleId, id, deferred })
        return deferred.promise
      },
      getComments: () => Promise.resolve({ success: true, data: [] })
    },
    socialAvatar: {
      resolve: (url) => Promise.resolve(url)
    }
  })

  page.onLoad({ module: 'lostandfound', id: '201' })
  await flush()
  assert.equal(requests.length, 1)

  // First load fails -> error state with retry
  requests[0].deferred.resolve({ success: false, message: 'server error' })
  await flush()
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loadErrorText, 'server error')

  // Trigger two retries back-to-back -> latest wins
  page.retryLoad()
  page.retryLoad()
  assert.equal(requests.length, 3)

  requests[2].deferred.resolve({
    success: true,
    data: {
      item: {
        id: 201,
        name: '蓝色校园卡',
        description: '图书馆三楼捡到',
        location: '图书馆三楼',
        lostType: 1,
        itemType: 1,
        state: 0,
        qq: '12345678',
        wechat: 'wx_finder',
        phone: '13800138000',
        publishTime: '2026-03-15 08:20',
        pictureURL: ['/img/1.png', '/img/2.png']
      },
      profile: {
        nickname: '陈同学',
        avatarURL: '/img/avatar.png',
        authorId: 'u_901'
      }
    }
  })
  await flush()
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.detail.title, '蓝色校园卡')
  assert.equal(page.data.detail.typeLabel, '校园卡')
  assert.equal(page.data.detail.badgeText, '失物招领')
  assert.equal(page.data.detail.qq, '12345678')
  assert.equal(page.data.detail.wechat, 'wx_finder')
  assert.equal(page.data.detail.phone, '13800138000')
  // Masked display values are defined, masked and differ from the raw contact values
  for (const [textKey, rawKey] of [
    ['qqText', 'qq'],
    ['wechatText', 'wechat'],
    ['phoneText', 'phone']
  ]) {
    const masked = page.data.detail[textKey]
    assert.ok(masked, `detail.${textKey} must be defined`)
    assert.notEqual(masked, page.data.detail[rawKey], `${textKey} must differ from raw ${rawKey}`)
    assert.ok(masked.includes('*'), `${textKey} must be masked`)
  }

  // Stale retry response resolves later and must not overwrite newer detail
  requests[1].deferred.resolve({
    success: true,
    data: {
      item: { id: 201, name: '旧标题', lostType: 0, itemType: 0, pictureURL: [] },
      profile: { nickname: '旧用户' }
    }
  })
  await flush()
  assert.equal(page.data.detail.title, '蓝色校园卡')

  // Exercise every detail action
  page.handleImageSwiperChange({ detail: { current: 1 } })
  assert.equal(page.data.imageSwiperIndex, 1)

  page.previewImages({ currentTarget: { dataset: { index: 1 } } })
  assert.deepEqual(calls.previewImage, [
    { current: '/img/2.png', urls: ['/img/1.png', '/img/2.png'] }
  ])

  // Drive copy through the WXML binding: each copy button must bind the raw value
  const detailWxml = read('pages/communityDetail/communityDetail.wxml')
  const copyButtonFor = (field) => {
    const re = new RegExp(
      `<view[^>]*?data-value="\\{\\{detail\\.${field}\\}\\}"[^>]*?bindtap="copyValue"[^>]*>`
    )
    const match = detailWxml.match(re)
    assert.ok(match, `copy button must bind data-value="{{detail.${field}}}"`)
    return match[0]
  }
  const dataFromBinding = (tag) => {
    const expr = tag.match(/data-value="\{\{([^}]+)\}\}"/)[1]
    return {
      currentTarget: { dataset: { value: vm.runInNewContext(expr, { detail: page.data.detail }) } }
    }
  }
  page.copyValue(dataFromBinding(copyButtonFor('qq')))
  page.copyValue(dataFromBinding(copyButtonFor('wechat')))
  assert.deepEqual(calls.clipboard, ['12345678', 'wx_finder'])
  assert.equal(calls.toasts.length, 2)

  page.callPhone()
  assert.deepEqual(calls.phoneCall, ['13800138000'])

  page.openAuthorProfile({ currentTarget: { dataset: { authorId: 'u_901' } } })
  assert.deepEqual(calls.navigateTo, ['/subpackages/social/userProfile/userProfile?id=u_901'])

  assert.equal(
    page.onShareAppMessage().path,
    '/pages/communityDetail/communityDetail?module=lostandfound&id=201'
  )
})

test('communityDetail keeps the loaded detail visible when comments fail afterwards', async () => {
  const { page } = mountPage(DETAIL_PAGE, {
    communityApi: {
      getDetail: () =>
        Promise.resolve({
          success: true,
          data: { id: 7, type: 0, content: '树洞正文', publishTime: '2026-03-15 10:00' }
        }),
      getComments: () => {
        throw new Error('comments offline')
      }
    },
    socialAvatar: { resolve: (url) => Promise.resolve(url) }
  })
  page.onLoad({ module: 'secret', id: '7' })
  await flush()
  await flush()
  assert.ok(page.data.detail, 'detail must stay rendered')
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.loading, false)
})

for (const [label, failOlder] of [
  ['rejects', (deferred) => deferred.reject(new Error('stale boom'))],
  [
    'resolves with success:false',
    (deferred) => deferred.resolve({ success: false, message: 'stale boom' })
  ]
]) {
  test(`communityDetail ignores an older load that ${label} after a newer load succeeded`, async () => {
    const requests = []
    const { page } = mountPage(DETAIL_PAGE, {
      communityApi: {
        getDetail() {
          const deferred = createDeferred()
          requests.push(deferred)
          return deferred.promise
        },
        getComments: () => Promise.resolve({ success: true, data: [] })
      },
      socialAvatar: { resolve: (url) => Promise.resolve(url) }
    })

    page.onLoad({ module: 'secret', id: '7' })
    await flush()
    page.retryLoad()
    assert.equal(requests.length, 2)

    requests[1].resolve({
      success: true,
      data: { id: 7, type: 0, content: '树洞正文', publishTime: '2026-03-15 10:00' }
    })
    await flush()
    await flush()
    const loaded = page.data.detail
    assert.ok(loaded, 'newer detail must be rendered')
    assert.equal(page.data.loadFailed, false)

    failOlder(requests[0])
    await flush()
    await flush()
    assert.equal(page.data.detail, loaded)
    assert.equal(page.data.loadFailed, false)
    assert.equal(page.data.loadErrorText, '')
    assert.equal(page.data.loading, false)
    assert.ok(!page.data.errorMessage, 'stale failure must not show a top tip')
  })
}
