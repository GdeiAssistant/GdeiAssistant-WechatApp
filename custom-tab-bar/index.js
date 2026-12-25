var i18n = require('../utils/i18n')
var themeUtil = require('../utils/theme')

function formatBadgeText(count) {
  var numeric = Number(count)
  if (!isFinite(numeric) || numeric <= 0) {
    return ''
  }
  var floored = Math.floor(numeric)
  return floored > 99 ? '99+' : String(floored)
}

Component({
  data: {
    themeClass: '',
    selected: 0,
    messagesUnread: 0,
    messagesBadgeText: '',
    list: [
      { pagePath: '/pages/index/index', icon: '/image/icons/house.svg', labelKey: 'home' },
      {
        pagePath: '/pages/conversationList/conversationList',
        icon: '/image/icons/bell.svg',
        labelKey: 'messages'
      },
      {
        pagePath: '/pages/profile/profile',
        icon: '/image/icons/user-round.svg',
        labelKey: 'profile'
      }
    ],
    t: {
      home: '',
      messages: '',
      profile: ''
    }
  },

  lifetimes: {
    attached: function () {
      this.update()
    }
  },

  methods: {
    // Called by tab pages on show so labels, theme, unread badge and selection stay fresh.
    update: function (options) {
      var themeClass = themeUtil.getThemeClass()
      var patch = {
        themeClass: themeClass,
        t: {
          home: i18n.t('tabBar.home'),
          messages: i18n.t('tabBar.messages'),
          profile: i18n.t('tabBar.profile')
        }
      }
      if (options && typeof options.selected === 'number') {
        patch.selected = options.selected
      }
      if (options && typeof options.messagesUnread === 'number') {
        var unread = Math.max(0, Math.floor(options.messagesUnread))
        patch.messagesUnread = unread
        patch.messagesBadgeText = formatBadgeText(unread)
      }
      this.setData(patch)
    },

    switchTab: function (event) {
      var index = event.currentTarget.dataset.index
      var item = this.data.list[index]
      if (!item || index === this.data.selected) {
        return
      }
      wx.switchTab({ url: item.pagePath })
    }
  }
})
