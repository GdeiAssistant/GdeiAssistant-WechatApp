const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')

const {
  read,
  flush,
  createDeferred,
  extractBlockBranch,
  evalCondition,
  mountSocialPage,
  extractSocialRetryBanner,
  DETAIL_PAGE,
  SOCIAL_BLOCK_OPEN
} = require('./helpers/social-harness.js')

test('topic detail: renders images, author profile, like request via real handler, and share', async () => {
  const likedUrls = []
  const { page, calls } = mountSocialPage(DETAIL_PAGE, {
    requestService: {
      request(opts) {
        if (opts.method === 'POST') {
          likedUrls.push(opts.url)
          return Promise.resolve({ success: true })
        }
        return Promise.resolve({
          success: true,
          data: {
            id: 501,
            topic: '春招实习',
            content: '大家投递情况怎么样？',
            imageUrls: ['/img/t1.png', '/img/t2.png'],
            publishTime: '2026-03-15 10:10',
            likeCount: 5,
            liked: false,
            authorId: 'u_topic_1'
          }
        })
      }
    },
    socialAvatar: { resolve: (url) => Promise.resolve(url) }
  })

  page.onLoad({ module: 'topic', id: '501' })
  await flush()
  await flush()

  assert.equal(page.data.detail.title, '#春招实习')
  assert.deepEqual(page.data.detail.images, ['/img/t1.png', '/img/t2.png'])
  assert.equal(page.data.detail.likeCount, 5)
  assert.equal(page.data.detail.liked, false)

  page.handleImageSwiperChange({ detail: { current: 1 } })
  assert.equal(page.data.imageSwiperIndex, 1)
  page.previewImages({ currentTarget: { dataset: { index: 1 } } })
  assert.deepEqual(calls.previewImage, [
    { current: '/img/t2.png', urls: ['/img/t1.png', '/img/t2.png'] }
  ])

  page.toggleLike()
  await flush()
  assert.deepEqual(likedUrls, ['/api/topic/501/like'])
  assert.equal(page.data.detail.liked, true)
  assert.equal(page.data.detail.likeCount, 6)

  // Second tap on already-liked topic does not re-post
  page.toggleLike()
  await flush()
  assert.equal(likedUrls.length, 1)

  page.openAuthorProfile({ currentTarget: { dataset: { authorId: 'u_topic_1' } } })
  assert.deepEqual(calls.navigateTo, ['/subpackages/social/userProfile/userProfile?id=u_topic_1'])
  assert.equal(
    page.onShareAppMessage().path,
    '/pages/communityDetail/communityDetail?module=topic&id=501'
  )
})

test('express detail: builds real view, supports like, guess with formatted hint, comments, and blocks author profile', async () => {
  const submittedComments = []
  const guesses = []
  const { page, calls } = mountSocialPage(DETAIL_PAGE, {
    communityApi: {
      getDetail: () =>
        Promise.resolve({
          success: true,
          data: {
            id: 401,
            nickname: '匿名同学',
            name: '图书馆的你',
            selfGender: 0,
            personGender: 1,
            content: '晚自习很认真。',
            publishTime: '2026-03-13 20:16',
            liked: false,
            likeCount: 3,
            commentCount: 1,
            canGuess: true,
            guessSum: 2,
            guessCount: 1
          }
        }),
      getComments: () =>
        Promise.resolve({
          success: true,
          data: [{ id: 1, nickname: '路人', comment: '好甜', publishTime: '2026-03-13 20:20' }]
        }),
      toggleLike: () => Promise.resolve({ success: true }),
      guessExpress(id, name) {
        guesses.push({ id, name })
        return Promise.resolve({ success: true, data: name === '林知远' })
      },
      submitComment(moduleId, id, text) {
        submittedComments.push({ moduleId, id, text })
        return Promise.resolve({ success: true })
      }
    },
    socialAvatar: { resolve: (url) => Promise.resolve(url) }
  })

  page.onLoad({ module: 'express', id: '401' })
  await flush()
  await flush()

  assert.equal(page.data.detail.title, '匿名同学 -> 图书馆的你')
  assert.equal(page.data.detail.subtitle, '男 -> 女')
  assert.equal(page.data.detail.canGuess, true)
  assert.equal(page.data.detail.authorId, undefined)
  assert.equal(page.data.guessHintText, '已猜 2 次，猜中 1 次')
  assert.equal(page.data.comments.length, 1)

  // Anonymous express must never navigate to author profile
  page.openAuthorProfile({ currentTarget: { dataset: { authorId: 'spoofed' } } })
  assert.equal(calls.navigateTo.length, 0)

  // Like updates count
  page.toggleLike()
  await flush()
  assert.equal(page.data.detail.liked, true)
  assert.equal(page.data.detail.likeCount, 4)

  // Guess validation + correct guess updates guessHintText
  page.submitGuess()
  assert.equal(guesses.length, 0)
  page.setFieldValue({
    currentTarget: { dataset: { field: 'guessInput' } },
    detail: { value: '林知远' }
  })
  page.submitGuess()
  await flush()
  assert.deepEqual(guesses, [{ id: '401', name: '林知远' }])
  assert.equal(page.data.guessHintText, '已猜 3 次，猜中 2 次')

  // Comment submit increments commentCount and refreshes comments
  page.setFieldValue({
    currentTarget: { dataset: { field: 'commentInput' } },
    detail: { value: '祝福你们' }
  })
  page.submitComment()
  await flush()
  assert.deepEqual(submittedComments, [{ moduleId: 'express', id: '401', text: '祝福你们' }])
  assert.equal(page.data.detail.commentCount, 2)

  // Locale refresh preserves mutated like/guess counts
  page.refreshI18n()
  assert.equal(page.data.detail.liked, true)
  assert.equal(page.data.detail.likeCount, 4)
  assert.equal(page.data.guessHintText, '已猜 3 次，猜中 2 次')
})

test('secret detail: plays/stops voice, toggles like on/off, blocks author profile, and handles comments retry', async () => {
  const likeCalls = []
  let failCommentsOnce = true
  const { page, calls, audioEvents } = mountSocialPage(DETAIL_PAGE, {
    communityApi: {
      getDetail: () =>
        Promise.resolve({
          success: true,
          data: {
            id: 301,
            type: 1,
            timer: 1,
            voiceURL: 'https://cdn.example/secret-301.mp3',
            publishTime: '2026-03-15 11:20',
            liked: 0,
            likeCount: 2,
            commentCount: 1
          }
        }),
      getComments() {
        if (failCommentsOnce) {
          failCommentsOnce = false
          return Promise.resolve({ success: false, message: 'comments timeout' })
        }
        return Promise.resolve({
          success: true,
          data: [{ id: 11, nickname: '同路人', comment: '听到了', createTime: '2026-03-15 11:25' }]
        })
      },
      toggleLike(moduleId, id, val) {
        likeCalls.push({ moduleId, id, val })
        return Promise.resolve({ success: true })
      }
    },
    socialAvatar: { resolve: (url) => Promise.resolve(url) }
  })

  page.onLoad({ module: 'secret', id: '301' })
  await flush()
  await flush()

  assert.equal(page.data.detail.type, 1)
  assert.ok(page.data.detail.publishTime.includes('24 小时后自动删除'))
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.commentsLoadFailed, true)

  // Comments retry banner recovers without reloading detail
  await page.retryComments()
  assert.equal(page.data.commentsLoadFailed, false)
  assert.equal(page.data.comments.length, 1)

  // Anonymous secret must never open author profile
  page.openAuthorProfile({ currentTarget: { dataset: { authorId: 'spoofed' } } })
  assert.equal(calls.navigateTo.length, 0)

  // Voice play and stop
  page.toggleSecretVoice()
  assert.equal(page.data.playingVoice, true)
  assert.deepEqual(audioEvents.played, ['https://cdn.example/secret-301.mp3'])
  page.toggleSecretVoice()
  assert.equal(page.data.playingVoice, false)
  assert.equal(audioEvents.stopped, 1)

  // Secret supports like AND cancel-like
  page.toggleLike()
  await flush()
  assert.equal(page.data.detail.liked, true)
  assert.equal(page.data.detail.likeCount, 3)
  page.toggleLike()
  await flush()
  assert.equal(page.data.detail.liked, false)
  assert.equal(page.data.detail.likeCount, 2)
  assert.deepEqual(likeCalls, [
    { moduleId: 'secret', id: '301', val: true },
    { moduleId: 'secret', id: '301', val: false }
  ])
})

test('dating detail: respects contactVisible, copies contacts via WXML binding, and submits pick', async () => {
  const picks = []
  let visible = false
  const { page, calls } = mountSocialPage(DETAIL_PAGE, {
    communityApi: {
      getDetail: () =>
        Promise.resolve({
          success: true,
          data: {
            profile: {
              profileId: 701,
              nickname: '阿远的室友',
              grade: 3,
              area: 0,
              faculty: '软件工程',
              hometown: '汕头',
              content: '靠谱好室友',
              qq: '888888',
              wechat: 'wx_ayuan',
              createTime: '2026-03-12 14:10'
            },
            pictureURL: '/img/dating-701.png',
            isContactVisible: visible,
            isPickNotAvailable: visible
          }
        }),
      submitDatingPick(id, content) {
        picks.push({ id, content })
        visible = true
        return Promise.resolve({ success: true })
      }
    },
    socialAvatar: { resolve: (url) => Promise.resolve(url) }
  })

  page.onLoad({ module: 'dating', id: '701' })
  await flush()
  await flush()

  assert.equal(page.data.detail.title, '阿远的室友')
  assert.equal(page.data.detail.badgeText, '大三')
  assert.equal(page.data.detail.typeLabel, '小姐姐')
  assert.equal(page.data.detail.contactVisible, false)
  assert.equal(page.data.detail.qq, '')
  assert.equal(page.data.detail.wechat, '')
  assert.equal(page.data.detail.canSubmitPick, true)

  // Empty pick blocked; valid pick submits and refreshes detail with visible contacts
  page.submitPick()
  assert.equal(picks.length, 0)
  page.setFieldValue({
    currentTarget: { dataset: { field: 'pickInput' } },
    detail: { value: '交个朋友呀' }
  })
  page.submitPick()
  await flush()
  await flush()
  assert.deepEqual(picks, [{ id: '701', content: '交个朋友呀' }])
  assert.equal(page.data.detail.contactVisible, true)
  assert.equal(page.data.detail.qq, '888888')
  assert.equal(page.data.detail.wechat, 'wx_ayuan')

  // Verify WXML copy buttons bind raw detail.qq and detail.wechat
  const detailWxml = read('pages/communityDetail/communityDetail.wxml')
  const socialBranch = extractBlockBranch(detailWxml, SOCIAL_BLOCK_OPEN, 'communityDetail social')
  for (const field of ['qq', 'wechat']) {
    const match = socialBranch.match(
      new RegExp(`data-value="\\{\\{(detail\\.${field})\\}\\}"[^>]*?bindtap="copyValue"`)
    )
    assert.ok(match, `dating detail must bind copyValue for detail.${field}`)
    const val = vm.runInNewContext(match[1], { detail: page.data.detail })
    page.copyValue({ currentTarget: { dataset: { value: val } } })
  }
  assert.deepEqual(calls.clipboard, ['888888', 'wx_ayuan'])
})

test('social detail: error vs retry banner, latest-request-wins for detail and comments, and photograph embedded comments', async () => {
  const detailWxml = read('pages/communityDetail/communityDetail.wxml')
  const socialBranch = extractBlockBranch(detailWxml, SOCIAL_BLOCK_OPEN, 'communityDetail social')
  const detailBanner = extractSocialRetryBanner(socialBranch, 'communityDetail social')
  assert.equal(detailBanner.handler, 'retryLoad')
  const bannerWrapCond = socialBranch.match(
    /class="social_v4_alert_wrap" wx:if="\{\{([^}]+)\}\}">\s*<view class="social_v4_retry_banner"/
  )
  assert.ok(bannerWrapCond)

  const detailRequests = []
  const commentRequests = []
  const { page } = mountSocialPage(DETAIL_PAGE, {
    communityApi: {
      getDetail() {
        const deferred = createDeferred()
        detailRequests.push(deferred)
        return deferred.promise
      },
      getComments() {
        const deferred = createDeferred()
        commentRequests.push(deferred)
        return deferred.promise
      }
    },
    socialAvatar: { resolve: (url) => Promise.resolve(url) }
  })

  page.onLoad({ module: 'secret', id: '301' })
  await flush()
  detailRequests[0].resolve({ success: false, message: 'detail down' })
  await flush()
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.detail, null)

  // Overlapping retries: latest succeeds, older rejects -> newer wins
  page.retryLoad()
  page.retryLoad()
  detailRequests[2].resolve({
    success: true,
    data: { id: 301, type: 0, content: '最新树洞', publishTime: '2026-03-15' }
  })
  await flush()
  await flush()
  assert.equal(page.data.detail.description, '最新树洞')
  assert.equal(commentRequests.length, 1)

  detailRequests[1].reject(new Error('stale detail fail'))
  await flush()
  assert.equal(page.data.detail.description, '最新树洞')
  assert.equal(page.data.loadFailed, false)

  // Stale comments response after retryComments must not overwrite newer comments
  page.retryComments()
  assert.equal(commentRequests.length, 2)
  commentRequests[1].resolve({
    success: true,
    data: [{ id: 2, nickname: '新评论', comment: '最新' }]
  })
  await flush()
  commentRequests[0].resolve({
    success: true,
    data: [{ id: 1, nickname: '旧评论', comment: '过期' }]
  })
  await flush()
  assert.equal(page.data.comments[0].id, 2)

  // Reload failure while detail is already shown keeps detail and activates retry banner
  page.retryLoad()
  detailRequests[3].resolve({ success: false, message: 'refresh offline' })
  await flush()
  assert.equal(page.data.detail.description, '最新树洞')
  assert.equal(page.data.loadFailed, true)
  assert.equal(evalCondition(bannerWrapCond[1], page.data), true)

  // Photograph detail extracts embedded photographCommentList without calling getComments,
  // and keeps previewImages, authorProfile, toggleLike and submitComment wired
  let photoCommentsApiCalls = 0
  let photoLiked = 0
  const photoSubmitted = []
  const { page: photoPage, calls: photoCalls } = mountSocialPage(DETAIL_PAGE, {
    communityApi: {
      getDetail: () =>
        Promise.resolve({
          success: true,
          data: {
            id: 901,
            title: '雨后教学楼',
            content: '下课时遇到夕阳',
            imageUrls: ['/img/p1.png', '/img/p2.png'],
            createTime: '2026-03-15 17:20',
            likeCount: 8,
            commentCount: 1,
            liked: false,
            authorId: 'u_photo_1',
            photographCommentList: [
              { commentId: 1, nickname: '摄影社同学', comment: '构图好舒服', createTime: '17:40' }
            ]
          }
        }),
      getComments() {
        photoCommentsApiCalls += 1
        return Promise.resolve({ success: true, data: [] })
      },
      toggleLike() {
        photoLiked += 1
        return Promise.resolve({ success: true })
      },
      submitComment(moduleId, id, comment) {
        photoSubmitted.push({ moduleId, id, comment })
        return Promise.resolve({ success: true })
      }
    },
    socialAvatar: { resolve: (url) => Promise.resolve(url) }
  })

  photoPage.onLoad({ module: 'photograph', id: '901' })
  await flush()
  await flush()
  assert.equal(photoCommentsApiCalls, 0)
  assert.equal(photoPage.data.detail.title, '雨后教学楼')
  assert.equal(photoPage.data.detail.publishTime, '2026-03-15 17:20')
  assert.equal(photoPage.data.comments.length, 1)
  photoPage.previewImages({ currentTarget: { dataset: { index: 0 } } })
  photoPage.openAuthorProfile({ currentTarget: { dataset: { authorId: 'u_photo_1' } } })
  photoPage.toggleLike()
  photoPage.setFieldValue({
    currentTarget: { dataset: { field: 'commentInput' } },
    detail: { value: '很棒的光影' }
  })
  photoPage.submitComment()
  await flush()
  assert.equal(photoLiked, 1)
  assert.equal(photoPage.data.detail.likeCount, 9)
  assert.deepEqual(photoSubmitted, [{ moduleId: 'photograph', id: '901', comment: '很棒的光影' }])
  assert.equal(photoCalls.previewImage.length, 1)
  assert.deepEqual(photoCalls.navigateTo, [
    '/subpackages/social/userProfile/userProfile?id=u_photo_1'
  ])
})
