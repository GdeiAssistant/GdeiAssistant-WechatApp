const test = require('node:test')
const assert = require('node:assert/strict')

const {
  read,
  detectArchStyle,
  extractBlockBranch,
  assertColloquialCantonese,
  SOCIAL_BLOCK_OPEN
} = require('./helpers/social-harness.js')

test('social v4 templates: no arch shapes or extra motifs, all social bindings present with mutation guards, and trade branches untouched', () => {
  const sharedFiles = [
    'pages/communityList/communityList.wxml',
    'pages/communityList/communityList.wxss',
    'pages/communityDetail/communityDetail.wxml',
    'pages/communityDetail/communityDetail.wxss',
    'pages/communityPublish/communityPublish.wxml',
    'pages/communityPublish/communityPublish.wxss',
    'pages/communityCenter/communityCenter.wxml',
    'pages/communityCenter/communityCenter.wxss'
  ]

  sharedFiles.forEach((file) => {
    const content = read(file)
    assert.equal(detectArchStyle(content), false, `arch-shaped style detected in ${file}`)
    if (file.endsWith('.wxml')) {
      assert.doesNotMatch(content, /<motif-art\b/, `extra motif-art found in ${file}`)
    }
  })

  // 1. communityList social v4 branch
  const listWxml = read('pages/communityList/communityList.wxml')
  const socialListBranch = extractBlockBranch(listWxml, SOCIAL_BLOCK_OPEN, 'communityList social')
  function assertSocialListBranch(branch) {
    ;[
      'v4-plaque',
      'bindtap="openCenter"',
      'social_v4_stats',
      'bindinput="handleSearchInput"',
      'bindconfirm="submitSearch"',
      'bindtap="clearSearch"',
      'bindtap="submitSearch"',
      'v4-underline-tabs',
      'bindtap="switchTab"',
      'social_v4_retry_banner',
      'bindtap="retryLoad"',
      'social_v4_topic_row',
      'social_v4_note_card',
      'ds-serif',
      'social_v4_dating_grid',
      'social_v4_photo_list',
      'bindtap="retryLoadMore"',
      '<empty-state category="error">',
      '<empty-state category="no-results">',
      'bindtap="resetFilter"',
      '<empty-state category="community">',
      'v4-fab',
      'bindtap="openPublish"'
    ].forEach((token) => assert.ok(branch.includes(token), `social list branch missing ${token}`))
  }
  function assertCardsOpenDetail(branch) {
    ;[
      'social_v4_topic_row',
      'social_v4_note_card',
      'social_v4_dating_item',
      'social_v4_photo_item'
    ].forEach((cardClass) => {
      const clsIdx = branch.indexOf(cardClass)
      assert.notEqual(clsIdx, -1, `social list card ${cardClass} missing`)
      const tagStart = branch.lastIndexOf('<view', clsIdx)
      const tagEnd = branch.indexOf('>', clsIdx)
      assert.ok(
        branch.slice(tagStart, tagEnd).includes('bindtap="openDetail"'),
        `social list card ${cardClass} must bind openDetail`
      )
      assert.ok(
        /data-index="\{\{index\}\}"/.test(branch.slice(tagStart, tagEnd)),
        `social list card ${cardClass} must carry data-index`
      )
    })
  }
  assertSocialListBranch(socialListBranch)
  assertCardsOpenDetail(socialListBranch)
  assert.throws(
    () => assertSocialListBranch(socialListBranch.replaceAll('bindtap="retryLoadMore"', '')),
    /retryLoadMore/
  )
  const datingStart = socialListBranch.indexOf('class="social_v4_dating_item"')
  const datingTag = socialListBranch.lastIndexOf('<view', datingStart)
  const datingMutated =
    socialListBranch.slice(0, datingTag) +
    socialListBranch.slice(datingTag).replace('bindtap="openDetail"', '')
  assert.throws(
    () => assertCardsOpenDetail(datingMutated),
    /social_v4_dating_item must bind openDetail/
  )
  const datingNoIndex =
    socialListBranch.slice(0, datingTag) +
    socialListBranch.slice(datingTag).replace('data-index="{{index}}"', '')
  assert.throws(
    () => assertCardsOpenDetail(datingNoIndex),
    /social_v4_dating_item must carry data-index/
  )
  assert.throws(
    () => assertSocialListBranch(socialListBranch.replaceAll('bindtap="retryLoad"', '')),
    /retryLoad/
  )

  // Trade branches remain intact on communityList
  assert.ok(
    extractBlockBranch(
      listWxml,
      '<block wx:elif="{{moduleId === \'marketplace\'}}">',
      'marketplace list'
    ).includes('trade_v4_goods_grid')
  )
  assert.ok(
    extractBlockBranch(
      listWxml,
      '<block wx:elif="{{moduleId === \'lostandfound\'}}">',
      'lostandfound list'
    ).includes('bindtap="selectItemType"')
  )

  // 2. communityDetail social v4 branch
  const detailWxml = read('pages/communityDetail/communityDetail.wxml')
  const socialDetailBranch = extractBlockBranch(
    detailWxml,
    SOCIAL_BLOCK_OPEN,
    'communityDetail social'
  )
  function assertSocialDetailBranch(branch) {
    ;[
      '<empty-state category="error">',
      'bindtap="retryLoad"',
      'social_v4_retry_banner',
      'bindchange="handleImageSwiperChange"',
      'bindtap="previewImages"',
      "wx:if=\"{{(moduleId === 'topic' || moduleId === 'photograph') && detail.authorId}}\"",
      'bindtap="openAuthorProfile"',
      'bindtap="toggleSecretVoice"',
      'bindtap="toggleLike"',
      'open-type="share"',
      'data-field="guessInput"',
      'bindtap="submitGuess"',
      'data-value="{{detail.qq}}"',
      'data-value="{{detail.wechat}}"',
      'bindtap="copyValue"',
      'data-field="pickInput"',
      'bindtap="submitPick"',
      'bindtap="retryComments"',
      'data-field="commentInput"',
      'bindtap="submitComment"'
    ].forEach((token) => assert.ok(branch.includes(token), `social detail branch missing ${token}`))
  }
  assertSocialDetailBranch(socialDetailBranch)
  assert.throws(
    () => assertSocialDetailBranch(socialDetailBranch.replace('bindtap="submitComment"', '')),
    /submitComment/
  )
  assert.throws(
    () => assertSocialDetailBranch(socialDetailBranch.replace('bindtap="toggleLike"', '')),
    /toggleLike/
  )

  // Trade detail branch untouched
  assert.ok(
    extractBlockBranch(
      detailWxml,
      "<block wx:elif=\"{{moduleId === 'marketplace' || moduleId === 'lostandfound'}}\">",
      'trade detail'
    ).includes('trade_v4_actbar')
  )

  // 3. communityPublish social v4 branch
  const publishWxml = read('pages/communityPublish/communityPublish.wxml')
  const socialPublishBranch = extractBlockBranch(
    publishWxml,
    SOCIAL_BLOCK_OPEN,
    'communityPublish social'
  )
  function assertSocialPublishBranch(branch) {
    ;[
      'data-field="topic"',
      'data-field="content"',
      'data-field="secretThemeIndex"',
      'bindtap="selectSecretType"',
      'bindchange="handleSecretTimerChange"',
      'bindtap="startSecretRecord"',
      'bindtap="stopSecretRecord"',
      'bindtap="toggleSecretVoicePreview"',
      'data-field="nickname"',
      'data-field="realname"',
      'data-field="expressSelfGenderIndex"',
      'data-field="targetName"',
      'data-field="expressTargetGenderIndex"',
      'bindtap="selectDatingArea"',
      'data-field="datingGradeIndex"',
      'data-field="faculty"',
      'data-field="hometown"',
      'data-field="qq"',
      'data-field="wechat"',
      'bindtap="selectPhotographType"',
      'data-field="title"',
      'bindtap="chooseImages"',
      'bindtap="previewUploadImage"',
      'catchtap="removeImage"',
      'bindtap="submitPublish"'
    ].forEach((token) =>
      assert.ok(branch.includes(token), `social publish branch missing ${token}`)
    )
  }
  assertSocialPublishBranch(socialPublishBranch)
  assert.throws(
    () => assertSocialPublishBranch(socialPublishBranch.replace('bindtap="chooseImages"', '')),
    /chooseImages/
  )

  // 4. communityCenter social v4 branch
  const centerWxml = read('pages/communityCenter/communityCenter.wxml')
  const socialCenterBranch = extractBlockBranch(
    centerWxml,
    SOCIAL_BLOCK_OPEN,
    'communityCenter social'
  )
  function assertSocialCenterBranch(branch) {
    ;[
      'v4-plaque',
      'v4-underline-tabs',
      'bindtap="switchTab"',
      '<empty-state category="error">',
      'bindtap="retryLoad"',
      '<empty-state category="community">',
      'social_v4_retry_banner',
      'bindtap="handleAction"',
      'bindtap="copyValue"',
      'bindtap="openDetail"',
      'catchtap="handleAction"',
      'bindtap="loadMoreCenter"',
      'v4-fab',
      'bindtap="openPublish"'
    ].forEach((token) => assert.ok(branch.includes(token), `social center branch missing ${token}`))
  }
  assertSocialCenterBranch(socialCenterBranch)
  assert.throws(
    () => assertSocialCenterBranch(socialCenterBranch.replaceAll('bindtap="loadMoreCenter"', '')),
    /loadMoreCenter/
  )
})

test('social v4 copy: all six locales define new social keys and zh-HK stays colloquial Cantonese', () => {
  const locales = {
    'zh-CN': JSON.parse(read('locales/zh-CN.json')),
    'zh-TW': JSON.parse(read('locales/zh-TW.json')),
    'zh-HK': JSON.parse(read('locales/zh-HK.json')),
    en: JSON.parse(read('locales/en.json')),
    ja: JSON.parse(read('locales/ja.json')),
    ko: JSON.parse(read('locales/ko.json'))
  }

  for (const [locale, catalog] of Object.entries(locales)) {
    assert.ok(
      typeof catalog.community.detail.noComments === 'string' &&
        catalog.community.detail.noComments.trim().length > 0,
      `${locale} missing community.detail.noComments`
    )
    assert.ok(
      typeof catalog.community.detail.commentsLoadFailed === 'string' &&
        catalog.community.detail.commentsLoadFailed.trim().length > 0,
      `${locale} missing community.detail.commentsLoadFailed`
    )
  }

  assertColloquialCantonese(
    locales['zh-HK'].community.detail.noComments,
    locales['zh-TW'].community.detail.noComments,
    'community.detail.noComments',
    /仲未|啦/
  )
  assertColloquialCantonese(
    locales['zh-HK'].community.detail.commentsLoadFailed,
    locales['zh-TW'].community.detail.commentsLoadFailed,
    'community.detail.commentsLoadFailed',
    /唔|吓|啦/
  )
})
