const test = require('node:test')
const assert = require('node:assert/strict')

const { read, detectArchStyle, assertColloquialCantonese } = require('./helpers/me-harness.js')

const PHASE4_TEMPLATES = [
  {
    file: 'pages/conversationList/conversationList.wxml',
    tokens: [
      'v4-plaque',
      'bindtap="openUserSearch"',
      'v4-retry-banner',
      'bindtap="retryLoad"',
      'bindtap="openInbox"',
      'bindtap="openChat"',
      '<empty-state category="error">',
      '<empty-state category="messages">',
      'v4-badge-dot'
    ]
  },
  {
    file: 'pages/inbox/inbox.wxml',
    tokens: [
      'v4-plaque',
      'v4-underline-tabs',
      'bindtap="switchTab"',
      'bindtap="openAnnouncementDetail"',
      'bindtap="retryAnnouncement"',
      'bindtap="openUserSearch"',
      'bindtap="openConversationList"',
      'bindtap="openDirectConversation"',
      'bindtap="retryDirect"',
      'bindtap="markAllInteractionRead"',
      'bindtap="openInteractionItem"',
      'bindtap="retryInteraction"',
      '<empty-state category="error">',
      '<empty-state category="messages">'
    ]
  },
  {
    file: 'pages/news/news.wxml',
    tokens: [
      'v4-plaque',
      'v4-underline-tabs',
      'bindtap="switchTab"',
      'v4-retry-banner',
      'bindtap="retryLoad"',
      'bindtap="openNewsDetail"',
      '<empty-state category="error">',
      '<empty-state category="messages">'
    ]
  },
  {
    file: 'pages/newsDetail/newsDetail.wxml',
    tokens: [
      'v4-retry-banner',
      'bindtap="retryLoad"',
      '<empty-state category="error">',
      'notice_v4_title ds-serif',
      'notice_v4_content ds-serif'
    ]
  },
  {
    file: 'pages/chat/chat.wxml',
    tokens: [
      'chat_header',
      'bindtap="retryBootstrap"',
      'bindtap="loadEarlier"',
      'bindtap="onImageTap"',
      'bindtap="retryMessage"',
      'bindtap="chooseImage"',
      'bindinput="onDraftInput"',
      'bindtap="send"',
      'bindtap="cancelImageDraft"',
      'bindtap="confirmImageDraft"',
      '<empty-state category="error">',
      '<empty-state category="messages">',
      '<privacy-popup />'
    ]
  },
  {
    file: 'pages/profile/profile.wxml',
    tokens: [
      '<surface-card',
      'bindtap="handleAvatarTap"',
      'profile.displayIpArea',
      'class="profile_stats"',
      'data-target="following"',
      'data-target="followers"',
      'data-target="friends"',
      'bindtap="openSocialEntry"',
      'bindtap="openNicknameEditor"',
      'bindchange="handleBirthdayChange"',
      'bindchange="handleFacultyChange"',
      'bindchange="handleMajorChange"',
      'bindchange="handleEnrollmentChange"',
      'data-target="location"',
      'data-target="hometown"',
      'bindchange="handleLocationChange"',
      'bindcolumnchange="handleLocationColumnChange"',
      'bindinput="handleTextInput"',
      'bindblur="handleTextBlur"',
      'bindtap="saveIntroduction"',
      'data-target="messages"',
      'bindtap="openAppearance"',
      'bindtap="openSettings"',
      'bindtap="handleLogout"',
      'v4-retry-banner',
      'bindtap="retryLoad"',
      '<empty-state category="error">',
      '<privacy-popup />'
    ]
  },
  {
    file: 'pages/settings/settings.wxml',
    tokens: [
      'v4-plaque',
      'wx:if="{{canUseDemoMode}}"',
      'bindchange="handleDataSourceChange"',
      'wx:if="{{useMockData}}"',
      'bindtap="openAppearance"',
      'bindtap="openDmPrivacy"',
      'bindtap="openBlockList"',
      'bindtap="retryCampusCredential"',
      'bindchange="handleQuickAuthSwitch"',
      'bindtap="handleCampusCredentialRevoke"',
      'bindtap="handleCampusCredentialDelete"',
      'bindchange="handleFeatureSwitch"',
      'bindtap="handleLogout"'
    ]
  },
  {
    file: 'pages/appearance/appearance.wxml',
    tokens: [
      'v4-plaque',
      'data-mode="system"',
      'data-mode="light"',
      'data-mode="dark"',
      'bindtap="onThemeSelect"',
      'bindchange="onFontChange"',
      'wx:for="{{locales}}"',
      'bindtap="onLocaleSelect"'
    ]
  },
  {
    file: 'subpackages/social/dmPrivacy/dmPrivacy.wxml',
    tokens: ['v4-plaque', 'v4-retry-banner', 'bindtap="retryLoad"', 'bindtap="selectPolicy"']
  },
  {
    file: 'subpackages/social/blockList/blockList.wxml',
    tokens: [
      'v4-plaque',
      'v4-retry-banner',
      'bindtap="retryLoad"',
      'bindtap="openProfile"',
      'bindtap="unblock"',
      '<empty-state category="error">',
      '<empty-state category="community">'
    ]
  },
  {
    file: 'subpackages/social/relationshipList/relationshipList.wxml',
    tokens: [
      'v4-plaque',
      'v4-retry-banner',
      'bindtap="retryLoad"',
      'bindtap="openProfile"',
      '<empty-state category="error">',
      '<empty-state category="community">'
    ]
  },
  {
    file: 'subpackages/social/userProfile/userProfile.wxml',
    tokens: [
      '<surface-card',
      'v4-retry-banner',
      'bindtap="retryLoad"',
      'bindtap="openRelationships"',
      'bindtap="toggleFollow"',
      'bindtap="openMessage"',
      'bindtap="toggleBlock"',
      '<empty-state category="error">',
      '<empty-state category="no-results">'
    ]
  },
  {
    file: 'subpackages/social/userSearch/userSearch.wxml',
    tokens: [
      'v4-plaque',
      'bindinput="onQueryInput"',
      'bindconfirm="onSearch"',
      'v4-retry-banner',
      'bindtap="retryLoad"',
      'bindtap="openProfile"',
      'bindtap="loadMore"',
      '<empty-state category="error">',
      '<empty-state category="no-results">',
      '<empty-state category="community">'
    ]
  },
  {
    file: 'custom-tab-bar/index.wxml',
    tokens: ['bindtap="switchTab"', 'messagesBadgeText']
  }
]

function assertTemplateBindings(source, tokens, file) {
  tokens.forEach(function (token) {
    assert.ok(source.includes(token), `${file} missing required binding/token: ${token}`)
  })
}

test('phase 4 templates preserve every binding, contain no arch shapes or extra motifs, and mutation guards fail on removal', function () {
  PHASE4_TEMPLATES.forEach(function (entry) {
    const wxml = read(entry.file)
    const wxss = read(entry.file.replace(/\.wxml$/, '.wxss'))
    assert.equal(detectArchStyle(wxml), false, `arch style found in ${entry.file}`)
    assert.equal(
      detectArchStyle(wxss),
      false,
      `arch style found in ${entry.file.replace(/\.wxml$/, '.wxss')}`
    )
    assert.doesNotMatch(wxml, /<motif-art\b/, `extra motif-art found in ${entry.file}`)
    assertTemplateBindings(wxml, entry.tokens, entry.file)

    // Mutation guard: removing the first bindtap/required token must fail verification
    const probe = entry.tokens.find((t) => t.startsWith('bind')) || entry.tokens[0]
    assert.throws(
      () => assertTemplateBindings(wxml.replaceAll(probe, ''), entry.tokens, entry.file),
      new RegExp(probe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    )
  })
})

test('custom-tab-bar imports design tokens and defaults to theme-light in isolated component scope', function () {
  const wxml = read('custom-tab-bar/index.wxml')
  const wxss = read('custom-tab-bar/index.wxss')
  assert.match(wxss, /@import\s+['"]\.\.\/styles\/design-tokens\.wxss['"];/)
  assert.match(wxss, /@import\s+['"]\.\.\/styles\/theme\.wxss['"];/)
  assert.match(wxml, /themeClass\s*\|\|\s*'theme-light'/)
})

function openingTags(source, attr) {
  return (source.match(/<view\b[^>]*>/g) || []).filter(function (tag) {
    return tag.includes(attr)
  })
}

function assertAppearanceOptionBindings(wxml) {
  ;['system', 'light', 'dark'].forEach(function (mode) {
    const cards = openingTags(wxml, `data-mode="${mode}"`)
    assert.equal(cards.length, 1, `theme card ${mode} must exist exactly once`)
    assert.match(cards[0], /bindtap="onThemeSelect"/, `theme card ${mode} lost bindtap`)
  })
  const rows = openingTags(wxml, 'wx:for="{{locales}}"')
  assert.equal(rows.length, 1, 'language option row must exist exactly once')
  assert.match(rows[0], /data-code="\{\{item\.code\}\}"/, 'language row lost data-code')
  assert.match(rows[0], /bindtap="onLocaleSelect"/, 'language row lost bindtap')
}

test('appearance: each theme card and the language row keep their own bindtap and data value', function () {
  const wxml = read('pages/appearance/appearance.wxml')
  assertAppearanceOptionBindings(wxml)
  // Removing a single card's binding must fail even though the token still exists elsewhere
  const darkCard = openingTags(wxml, 'data-mode="dark"')[0]
  assert.throws(
    () =>
      assertAppearanceOptionBindings(
        wxml.replace(darkCard, darkCard.replace('bindtap="onThemeSelect"', ''))
      ),
    /theme card dark lost bindtap/
  )
  const langRow = openingTags(wxml, 'wx:for="{{locales}}"')[0]
  assert.throws(
    () =>
      assertAppearanceOptionBindings(
        wxml.replace(langRow, langRow.replace('bindtap="onLocaleSelect"', ''))
      ),
    /language row lost bindtap/
  )
})

test('phase 4 new locale strings exist in all six locales and zh-HK stays colloquial Cantonese', function () {
  const locales = ['zh-CN', 'zh-HK', 'zh-TW', 'en', 'ja', 'ko'].reduce(function (acc, code) {
    acc[code] = JSON.parse(read(`locales/${code}.json`))
    return acc
  }, {})

  const newKeys = [
    ['inboxPage', 'eyebrow'],
    ['info', 'eyebrow'],
    ['settingsPage', 'eyebrow'],
    ['settingsPage', 'preferencesSection'],
    ['appearance', 'eyebrow'],
    ['profilePage', 'accountSection'],
    ['social', 'conversations', 'eyebrow'],
    ['social', 'conversations', 'openInbox'],
    ['social', 'conversations', 'inboxDesc'],
    ['social', 'chat', 'empty'],
    ['social', 'chat', 'loadFailed']
  ]

  function getAt(obj, pathParts) {
    return pathParts.reduce((cur, key) => (cur ? cur[key] : undefined), obj)
  }

  Object.keys(locales).forEach(function (code) {
    newKeys.forEach(function (parts) {
      const value = getAt(locales[code], parts)
      assert.equal(typeof value, 'string', `${code} missing ${parts.join('.')}`)
      assert.ok(value.trim().length > 0, `${code} empty ${parts.join('.')}`)
    })
  })

  assertColloquialCantonese(
    locales['zh-HK'].social.chat.empty,
    locales['zh-TW'].social.chat.empty,
    'social.chat.empty',
    /仲未/
  )
  assertColloquialCantonese(
    locales['zh-HK'].social.chat.loadFailed,
    locales['zh-TW'].social.chat.loadFailed,
    'social.chat.loadFailed',
    /唔|吓|啦/
  )
  assert.notEqual(
    locales['zh-HK'].social.conversations.inboxDesc,
    locales['zh-TW'].social.conversations.inboxDesc
  )
})
