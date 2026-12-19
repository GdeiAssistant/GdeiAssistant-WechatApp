const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const { clearModule, stubModule } = require('./helpers/module.js')

const ROOT = path.resolve(__dirname, '..')
const INDEX_MODULE = path.join(ROOT, 'pages/index/index.js')

function waitForSettled() {
  return new Promise(function (resolve) {
    setTimeout(resolve, 20)
  })
}

function setup() {
  const messages = {
    'index.appName': 'GdeiAssistant',
    'index.navTitle': 'Home',
    'index.viewProfile': 'Profile',
    'index.settingsSection': 'Settings',
    'index.campusTagline': 'Campus',
    'index.campusCardTitle': 'Card',
    'index.cardBalanceLabel': 'Balance',
    'index.cardStatusNormal': 'Normal',
    'index.cardStatusAbnormal': 'Abnormal',
    'index.cardDetailBtn': 'Details',
    'index.todayAgendaTitle': 'Today',
    'index.noAgendaToday': 'No classes today',
    'index.retry': 'Retry',
    'index.firstClassToday': 'First today',
    'index.viewFullSchedule': 'Full week',
    'index.noticeLabel': 'Notice',
    'index.inboxLabel': 'Messages',
    'index.footerNote': 'Footer',
    'index.todayClassCount': '{{count}} classes',
    'index.weekBadge': 'Week {{week}}',
    'index.weekRulerLabel': 'Week {{week}} of {{total}}',
    'common.copyright': 'Copyright',
    'common.rightsReserved': 'All rights reserved',
    'common.loading': 'Loading',
    'common.loadFailed': 'Failed',
    'home.searchLabel': 'Search campus entries',
    'home.searchPlaceholder': 'Search campus entries',
    'home.searchClear': 'Clear search',
    'home.categoryLabel': 'Entry categories',
    'home.categoryAll': 'All',
    'home.categoryStudy': 'Study',
    'home.categoryLifeService': 'Life services',
    'home.categorySocial': 'Campus social',
    'home.categoryService': 'Campus services',
    'home.categoryLife': 'Campus life',
    'home.entriesEmptyHint': 'Try another keyword',
    'home.clearSearchBtn': 'Clear search',
    'home.moreSection': 'More',
    'home.nextClassTitle': 'Next class',
    'home.openWeek': 'Full week',
    'home.todayUnavailable': 'Timetable unavailable',
    'home.todoTitle': 'Still to do',
    'home.todoCount': '{{count}} items',
    'home.todoDelivery': 'Open parcel errands',
    'home.todoDeliveryMeta': '{{count}} in progress',
    'home.todoTagDelivery': 'Errands',
    'home.todoInteraction': 'Unread interaction messages',
    'home.todoUnread': '{{count}} unread',
    'home.todoTagMessage': 'Messages',
    'home.todoService': 'Unread service notices',
    'home.todoAnnouncements': 'Unread announcements',
    'home.todoTagNotice': 'Notices',
    'home.todoOpen': 'Open',
    'home.entriesTitle': 'Campus entries',
    'home.entriesCount': '{{count}} entries',
    'home.entriesEmpty': 'No matching entries',
    'home.sectionService': 'Campus services',
    'home.sectionLife': 'Campus life'
  }

  function translate(key, params) {
    let value = messages[key] || key
    Object.keys(params || {}).forEach(function (name) {
      value = value.replace(new RegExp('\\{\\{' + name + '\\}\\}', 'g'), String(params[name]))
    })
    return value
  }

  global.wx = {
    getStorageSync() {
      return ''
    },
    setNavigationBarTitle() {},
    navigateTo() {},
    switchTab() {},
    setStorageSync() {}
  }
  global.getApp = function () {
    return { globalData: { locale: 'zh-CN' } }
  }

  stubModule(path.join(ROOT, 'utils/i18n.js'), {
    getCurrentLocale() {
      return 'zh-CN'
    },
    t(key) {
      return translate(key)
    },
    tReplace: translate
  })
  stubModule(path.join(ROOT, 'utils/schedule.js'), {
    homeScheduleOutcome: require(path.join(ROOT, 'utils/schedule-weeks.js')).homeScheduleOutcome,
    formatHomeDate() {
      return 'March 16'
    },
    getWeekRulerLabel() {
      return 'Week 5 of 20'
    },
    buildAgendaRows() {
      return []
    },
    buildHeadline() {
      return 'No classes today'
    },
    getBeijingDayIndex() {
      return 0
    },
    buildTodayView() {
      return {
        todayDateText: 'March 16',
        todayClassCountText: '',
        todayClassCount: 0,
        firstClass: null,
        otherClasses: [],
        otherCountText: ''
      }
    }
  })
  stubModule(path.join(ROOT, 'utils/theme.js'), { applyTheme() {} })
  stubModule(path.join(ROOT, 'utils/tab-bar.js'), { syncTabBar() {} })
  stubModule(path.join(ROOT, 'constants/features.js'), {
    getSystemActions() {
      return []
    }
  })
  stubModule(path.join(ROOT, 'constants/storage.js'), {})
  stubModule(path.join(ROOT, 'services/auth.js'), {
    getSessionToken() {
      return ''
    },
    logout() {
      return Promise.resolve()
    },
    clearSession() {}
  })
  stubModule(path.join(ROOT, 'services/data-source.js'), {
    isMockMode() {
      return true
    }
  })
  stubModule(path.join(ROOT, 'services/apis/campus.js'), {
    getCardInfo() {
      return Promise.resolve({ success: false })
    },
    getSchedule() {
      return Promise.resolve({ success: false })
    }
  })
  stubModule(path.join(ROOT, 'services/apis/messages.js'), {
    getUnreadCount() {
      return Promise.resolve({ success: true, data: 3 })
    },
    getAnnouncementList() {
      return Promise.resolve({
        success: true,
        data: [
          { id: 'a1', isRead: false },
          { id: 'a2', isRead: true }
        ]
      })
    }
  })
  stubModule(path.join(ROOT, 'services/apis/social.js'), {
    getUnread() {
      return Promise.resolve({ success: true, data: { total: 0 } })
    }
  })
  stubModule(path.join(ROOT, 'services/social-realtime.js'), { ensureConnected() {} })
  stubModule(path.join(ROOT, 'services/apis/user.js'), {
    getAvatar() {
      return Promise.resolve({ success: false })
    },
    getProfile() {
      return Promise.resolve({ success: false })
    }
  })
  stubModule(path.join(ROOT, 'services/apis/community.js'), {
    getCenter() {
      return Promise.resolve({
        success: true,
        data: {
          published: [{ state: 0 }, { state: 2 }],
          accepted: [{ state: 1 }]
        }
      })
    }
  })
  stubModule(path.join(ROOT, 'services/feature-config.js'), {
    getHomeSections() {
      return [
        {
          id: 'study',
          title: 'Study',
          features: [
            {
              id: 'schedule',
              title: 'Timetable',
              description: 'This week',
              icon: '/image/mono/schedule.png',
              page: '/pages/schedule/schedule',
              category: 'study'
            },
            {
              id: 'grade',
              title: 'Grades',
              description: 'Check term results',
              icon: '/image/mono/grade.png',
              page: '/pages/grade/grade',
              category: 'study'
            }
          ]
        },
        {
          id: 'life',
          title: 'Life services',
          features: [
            {
              id: 'marketplace',
              title: 'Marketplace',
              description: 'Second-hand items',
              icon: '/image/mono/ershou.png',
              page: '/pages/communityList/communityList?module=marketplace',
              category: 'life'
            },
            {
              id: 'lostandfound',
              title: 'Lost and found',
              description: 'Found something',
              icon: '/image/mono/lostandfound.png',
              page: '/pages/communityList/communityList?module=lostandfound',
              category: 'life'
            }
          ]
        },
        {
          id: 'social',
          title: 'Campus social',
          features: [
            {
              id: 'topic',
              title: 'Topics',
              description: 'Campus discussions',
              icon: '/image/mono/topic.png',
              page: '/pages/communityList/communityList?module=topic',
              category: 'social'
            }
          ]
        }
      ]
    },
    getExtraFeatures() {
      return [
        {
          id: 'news',
          title: 'Information Center',
          description: 'Campus news and notices',
          icon: '/image/mono/news.png',
          page: '/pages/news/news',
          section: 'information',
          category: 'information'
        }
      ]
    }
  })

  let definition = null
  global.Page = function (page) {
    definition = page
  }
  clearModule(INDEX_MODULE)
  require(INDEX_MODULE)
  assert.ok(definition)

  const page = Object.create(definition)
  page.data = JSON.parse(JSON.stringify(definition.data))
  page.setData = function (patch) {
    Object.assign(this.data, patch)
  }
  return page
}

test('home filters campus entries by tab and query and keeps real checklist targets', async function () {
  const page = setup()
  page.onLoad()
  page.refreshI18n()
  page.loadHomeSections()

  assert.equal(page.data.homeEntries.length, 5)
  assert.deepEqual(
    page.data.homeEntries.map(function (entry) {
      return entry.category
    }),
    ['study', 'study', 'life', 'life', 'social']
  )
  assert.equal(page.data.entrySections.length, 3)
  assert.deepEqual(
    page.data.entrySections.map(function (section) {
      return section.id
    }),
    ['study', 'life', 'social']
  )
  assert.equal(page.data.extraEntries.length, 1)
  assert.equal(page.data.extraEntries[0].id, 'news')

  page.selectCategory({ currentTarget: { dataset: { category: 'life' } } })
  assert.equal(page.data.entries.length, 2)
  assert.deepEqual(
    page.data.entries.map(function (entry) {
      return entry.id
    }),
    ['marketplace', 'lostandfound']
  )

  page.selectCategory({ currentTarget: { dataset: { category: 'all' } } })
  page.onSearchInput({ detail: { value: '  second  ' } })
  assert.deepEqual(
    page.data.entries.map(function (entry) {
      return entry.id
    }),
    ['marketplace']
  )

  page.clearSearch()
  assert.equal(page.data.entries.length, 5)

  await page.loadChecklist()
  await waitForSettled()

  assert.deepEqual(
    page.data.checklist.map(function (item) {
      return item.key
    }),
    ['delivery', 'interaction', 'announcement']
  )
  assert.equal(page.data.todoLoading, false)
  assert.equal(page.data.showChecklist, true)
  assert.equal(page.data.todoCountText, '3 items')
  assert.equal(page.data.checklist[0].to, '/pages/communityCenter/communityCenter?module=delivery')
  assert.equal(page.data.checklist[1].meta, '3 unread')
  assert.equal(page.data.checklist[2].tag, 'Notices')
})
