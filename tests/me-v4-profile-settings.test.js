const test = require('node:test')
const assert = require('node:assert/strict')

const { createMeRuntime, createDeferred, flush } = require('./helpers/me-harness.js')

test('appearance: exact 6 language labels & order, immediate language/theme/font apply', function (t) {
  const rt = createMeRuntime({ locale: 'zh-CN', systemTheme: 'light' })
  t.after(rt.restore)

  const page = rt.mountPage('pages/appearance/appearance.js')
  page.onLoad()

  assert.deepEqual(page.data.locales, [
    { code: 'zh-CN', label: '简体中文' },
    { code: 'zh-HK', label: '繁體中文（港澳）' },
    { code: 'zh-TW', label: '繁體中文（台灣）' },
    { code: 'en', label: 'English' },
    { code: 'ja', label: '日本語' },
    { code: 'ko', label: '한국어' }
  ])

  // Switching theme applies immediately across light, dark and system
  page.onThemeSelect({ currentTarget: { dataset: { mode: 'dark' } } })
  assert.equal(page.data.themeMode, 'dark')
  assert.equal(page.data.themeClass, 'theme-dark')
  assert.equal(page.data.themeColor, '#86CDB8')

  page.onThemeSelect({ currentTarget: { dataset: { mode: 'light' } } })
  assert.equal(page.data.themeMode, 'light')
  assert.equal(page.data.themeClass, 'theme-light')
  assert.equal(page.data.themeColor, '#1F6B5C')

  page.onThemeSelect({ currentTarget: { dataset: { mode: 'system' } } })
  assert.equal(page.data.themeMode, 'system')
  assert.equal(page.data.themeClass, 'theme-light')

  // Font scale applies immediately
  page.onFontChange({ detail: { value: '3' } })
  assert.equal(page.data.fontScaleStep, 3)
  assert.match(page.data.fontStyle, /--font-scale:\s*1\.3/)

  // Switching language applies immediately
  page.onLocaleSelect({ currentTarget: { dataset: { code: 'en' } } })
  assert.equal(page.data.currentLocale, 'en')
  assert.equal(page.data.t.title, 'Interface & Appearance')
  assert.equal(rt.calls.setNavigationBarTitle.at(-1), 'Interface & Appearance')

  page.onLocaleSelect({ currentTarget: { dataset: { code: 'zh-HK' } } })
  assert.equal(page.data.currentLocale, 'zh-HK')
  assert.equal(page.data.t.themeLabel, '主題')
})

test('settings: demo-only gate, credential retry & latest-request-wins, privacy/appearance/logout actions', async function (t) {
  const statusQueue = []
  let canDemo = false
  let logoutCount = 0

  const rt = createMeRuntime({
    stubs: {
      'services/auth.js': {
        getSessionToken: () => 'tok-1',
        clearSession() {},
        logout: () => {
          logoutCount += 1
          return Promise.resolve()
        }
      },
      'services/data-source.js': {
        DATA_SOURCE_MODES: { remote: 'remote', mock: 'mock' },
        canUseDemoMode: () => canDemo,
        isMockMode: () => false,
        setDataSourceMode() {},
        getDataSourceLabel: () => '真实接口'
      },
      'services/apis/campusCredential.js': {
        getCampusCredentialStatus: () => {
          const d = createDeferred()
          statusQueue.push(d)
          return d.promise
        },
        revokeCampusCredentialConsent: () => Promise.resolve({ success: true }),
        deleteCampusCredential: () => Promise.resolve({ success: true }),
        updateQuickAuth: () => Promise.resolve({ success: true })
      }
    }
  })
  t.after(rt.restore)

  const page = rt.mountPage('pages/settings/settings.js')
  page.onLoad()
  assert.equal(page.data.canUseDemoMode, false)
  await flush()

  // Failed status load triggers retry banner flag
  statusQueue[0].reject(new Error('cred fail'))
  await flush()
  await flush()
  assert.equal(page.data.campusCredentialFailed, true)

  // Latest-request-wins: stale failure and stale success cannot overwrite newer status
  page.retryCampusCredential() // statusQueue[1] (stale success)
  page.retryCampusCredential() // statusQueue[2] (stale failure)
  page.retryCampusCredential() // statusQueue[3] (newest)
  await flush()
  statusQueue[3].resolve({
    success: true,
    data: {
      hasActiveConsent: true,
      hasSavedCredential: true,
      quickAuthEnabled: true,
      maskedCampusAccount: 'gd***01'
    }
  })
  await flush()
  await flush()
  statusQueue[1].resolve({ success: true, data: { maskedCampusAccount: 'stale***' } })
  statusQueue[2].reject(new Error('stale fail'))
  await flush()
  await flush()

  assert.equal(page.data.campusCredentialFailed, false)
  assert.equal(page.data.campusCredential.maskedCampusAccount, 'gd***01')

  // Demo mode gate flips only when allowed
  canDemo = true
  page.refreshPageState()
  assert.equal(page.data.canUseDemoMode, true)

  // Navigation entries + logout confirmation
  page.openAppearance()
  page.openDmPrivacy()
  page.openBlockList()
  assert.deepEqual(rt.calls.navigateTo, [
    '/pages/appearance/appearance',
    '/subpackages/social/dmPrivacy/dmPrivacy',
    '/subpackages/social/blockList/blockList'
  ])

  page.handleLogout()
  await flush()
  assert.equal(rt.calls.showModal.length, 1)
  assert.equal(logoutCount, 1)
  assert.deepEqual(rt.calls.reLaunch, ['/pages/login/login'])
})

test('profile: error vs loaded refresh retry banner, latest-request-wins, stats & account entries', async function (t) {
  const profileQueue = []
  let logoutCount = 0

  const rt = createMeRuntime({
    stubs: {
      'services/auth.js': {
        logout: () => {
          logoutCount += 1
          return Promise.resolve()
        }
      },
      'services/apis/user.js': {
        getAvatar: () => Promise.resolve({ success: true, data: '/image/avatar-default.svg' }),
        getProfile: () => {
          const d = createDeferred()
          profileQueue.push(d)
          return d.promise
        },
        getProfileOptions: () => Promise.resolve({ success: true, data: {} }),
        updateProfile: () => Promise.resolve({ success: true })
      },
      'services/apis/social.js': {
        getMe: () =>
          Promise.resolve({
            success: true,
            data: { id: 'u1', followingCount: 3, followerCount: 8, friendCount: 2 }
          })
      }
    }
  })
  t.after(rt.restore)

  const page = rt.mountPage('pages/profile/profile.js')
  page.onLoad()
  await flush()
  profileQueue[0].reject(new Error('profile down'))
  await flush()
  await flush()

  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.profile, null)

  // Latest-request-wins on retryLoad
  page.retryLoad() // profileQueue[1] (stale)
  page.retryLoad() // profileQueue[2] (newest)
  await flush()
  profileQueue[2].resolve({
    success: true,
    data: { username: 'gdei_test', nickname: '林知远', introduction: '你好' }
  })
  await flush()
  await flush()
  profileQueue[1].reject(new Error('stale profile error'))
  await flush()

  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.profile.nickname, '林知远')

  // Failed pull-down refresh keeps loaded profile and unsaved introduction draft
  page.handleTextInput({
    currentTarget: { dataset: { field: 'introduction' } },
    detail: { value: '未保存的新简介' }
  })
  page.onPullDownRefresh()
  await flush()
  profileQueue[3].resolve({ success: false, message: 'refresh fail' })
  await flush()
  await flush()
  assert.equal(page.data.profile.nickname, '林知远')
  assert.equal(page.data.form.introduction, '未保存的新简介')
  assert.equal(page.data.loadFailed, true)
  assert.equal(page.data.loadError, 'refresh fail')

  // Entries & logout
  page.openSocialEntry({ currentTarget: { dataset: { target: 'following' } } })
  page.openSocialEntry({ currentTarget: { dataset: { target: 'messages' } } })
  page.openAppearance()
  page.openSettings()
  assert.deepEqual(rt.calls.navigateTo, [
    '/subpackages/social/relationshipList/relationshipList?id=u1&kind=following',
    '/pages/appearance/appearance',
    '/pages/settings/settings'
  ])
  assert.deepEqual(rt.calls.switchTab, ['/pages/conversationList/conversationList'])

  page.handleLogout()
  await flush()
  assert.equal(logoutCount, 1)
  assert.deepEqual(rt.calls.reLaunch, ['/pages/login/login'])
  page.onUnload()
})

test('dmPrivacy, blockList, relationshipList, userProfile, userSearch: error/retry & latest-request-wins', async function (t) {
  const privacyQueue = []
  const blockQueue = []
  const relQueue = []
  const userQueue = []
  const searchQueue = []
  const unblocked = []

  const rt = createMeRuntime({
    stubs: {
      'services/social-avatar.js': {
        attachDisplayAvatar: (u) => Promise.resolve(u),
        attachDisplayAvatars: (list) => Promise.resolve(list)
      },
      'services/apis/social.js': {
        getPrivacy: () => {
          const d = createDeferred()
          privacyQueue.push(d)
          return d.promise
        },
        updatePrivacy: (dmPolicy) => Promise.resolve({ success: true, data: { dmPolicy } }),
        getBlocks: () => {
          const d = createDeferred()
          blockQueue.push(d)
          return d.promise
        },
        unblockUser: (id) => {
          unblocked.push(id)
          return Promise.resolve({ success: true })
        },
        getRelationships: () => {
          const d = createDeferred()
          relQueue.push(d)
          return d.promise
        },
        getUser: () => {
          const d = createDeferred()
          userQueue.push(d)
          return d.promise
        },
        searchUsers: () => {
          const d = createDeferred()
          searchQueue.push(d)
          return d.promise
        }
      }
    }
  })
  t.after(rt.restore)

  // 1. dmPrivacy
  const dmPrivacy = rt.mountPage('subpackages/social/dmPrivacy/dmPrivacy.js')
  dmPrivacy.onShow() // privacyQueue[0] stale
  dmPrivacy.retryLoad() // privacyQueue[1] newest
  privacyQueue[1].resolve({ success: true, data: { dmPolicy: 'FOLLOWING' } })
  await flush()
  privacyQueue[0].reject(new Error('stale privacy fail'))
  await flush()
  assert.equal(dmPrivacy.data.dmPolicy, 'FOLLOWING')
  assert.equal(dmPrivacy.data.loadFailed, false)
  dmPrivacy.selectPolicy({ currentTarget: { dataset: { value: 'NONE' } } })
  await flush()
  assert.equal(dmPrivacy.data.dmPolicy, 'NONE')

  // 2. blockList
  const blockList = rt.mountPage('subpackages/social/blockList/blockList.js')
  blockList.onShow()
  blockQueue[0].reject(new Error('block err'))
  await flush()
  assert.equal(blockList.data.loadFailed, true)
  blockList.retryLoad()
  blockQueue[1].resolve({ success: true, data: { items: [{ id: 'b1', nickname: '某同学' }] } })
  await flush()
  await flush()
  assert.equal(blockList.data.loadFailed, false)
  assert.equal(blockList.data.users.length, 1)
  blockList.unblock({ currentTarget: { dataset: { id: 'b1' } } })
  await flush()
  blockQueue[2].resolve({ success: true, data: { items: [] } })
  await flush()
  await flush()
  assert.deepEqual(unblocked, ['b1'])
  assert.equal(blockList.data.users.length, 0)

  // 3. relationshipList
  const rel = rt.mountPage('subpackages/social/relationshipList/relationshipList.js')
  rel.onLoad({ id: 'u1', kind: 'followers' })
  rel.retryLoad()
  relQueue[1].resolve({ success: true, data: { items: [{ id: 'f1', nickname: '粉丝甲' }] } })
  await flush()
  await flush()
  relQueue[0].reject(new Error('stale rel'))
  await flush()
  assert.equal(rel.data.loadFailed, false)
  assert.equal(rel.data.users[0].id, 'f1')

  // 4. userProfile
  const userProfile = rt.mountPage('subpackages/social/userProfile/userProfile.js')
  userProfile.onLoad({ id: 'u2' })
  await flush()
  userQueue[0].reject(new Error('user err'))
  await flush()
  assert.equal(userProfile.data.loadFailed, true)
  userProfile.retryLoad()
  await flush()
  userQueue[1].resolve({
    success: true,
    data: { id: 'u2', nickname: '陈同学', relationship: 'NONE', canMessage: true }
  })
  await flush()
  await flush()
  assert.equal(userProfile.data.loadFailed, false)
  assert.equal(userProfile.data.user.nickname, '陈同学')

  // 5. userSearch
  const search = rt.mountPage('subpackages/social/userSearch/userSearch.js')
  search.onLoad()
  search.onQueryInput({ detail: { value: '林' } })
  search.onSearch()
  searchQueue[1].resolve({ success: true, data: { items: [{ id: 's1', nickname: '林同学' }] } })
  await flush()
  await flush()
  searchQueue[0].resolve({ success: true, data: { items: [{ id: 's-old', nickname: '旧结果' }] } })
  await flush()
  assert.equal(search.data.users[0].id, 's1')
})

test('settings and profile cancel confirmations prevent revoke, delete and logout side effects', async function (t) {
  let revokeCalls = 0
  let deleteCalls = 0
  let logoutCalls = 0

  const rt = createMeRuntime({
    modalConfirm: false,
    stubs: {
      'services/auth.js': {
        getSessionToken: () => 'tok-1',
        clearSession() {},
        logout: () => {
          logoutCalls += 1
          return Promise.resolve()
        }
      },
      'services/apis/campusCredential.js': {
        getCampusCredentialStatus: () =>
          Promise.resolve({
            success: true,
            data: { hasActiveConsent: true, hasSavedCredential: true, quickAuthEnabled: true }
          }),
        revokeCampusCredentialConsent: () => {
          revokeCalls += 1
          return Promise.resolve({ success: true })
        },
        deleteCampusCredential: () => {
          deleteCalls += 1
          return Promise.resolve({ success: true })
        }
      }
    }
  })
  t.after(rt.restore)

  const settings = rt.mountPage('pages/settings/settings.js')
  settings.onLoad()
  await flush()
  await flush()

  settings.handleCampusCredentialRevoke()
  settings.handleCampusCredentialDelete()
  settings.handleLogout()
  await flush()

  assert.equal(rt.calls.showModal.length, 3)
  assert.equal(revokeCalls, 0)
  assert.equal(deleteCalls, 0)
  assert.equal(logoutCalls, 0)
  assert.deepEqual(rt.calls.reLaunch, [])
})
