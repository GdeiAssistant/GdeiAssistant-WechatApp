var latestMessagesUnread = 0

function normalizeUnreadCount(count) {
  var numeric = Number(count)
  if (!isFinite(numeric) || numeric <= 0) {
    return 0
  }
  return Math.floor(numeric)
}

function getMessagesUnread() {
  return latestMessagesUnread
}

function resetMessagesUnread() {
  latestMessagesUnread = 0
}

function setMessagesUnread(count, page) {
  latestMessagesUnread = normalizeUnreadCount(count)
  if (!page || typeof page.getTabBar !== 'function') {
    return
  }
  var bar = page.getTabBar()
  if (!bar || typeof bar.update !== 'function') {
    return
  }
  bar.update({ messagesUnread: latestMessagesUnread })
}

// Keep the custom tab bar (首页 / 消息 / 我的) in sync with the calling tab page.
function syncTabBar(page, selected, options) {
  if (options && typeof options.messagesUnread === 'number') {
    latestMessagesUnread = normalizeUnreadCount(options.messagesUnread)
  }
  if (!page || typeof page.getTabBar !== 'function') {
    return
  }
  var bar = page.getTabBar()
  if (!bar || typeof bar.update !== 'function') {
    return
  }
  bar.update({ selected: selected, messagesUnread: latestMessagesUnread })
}

module.exports = {
  syncTabBar: syncTabBar,
  setMessagesUnread: setMessagesUnread,
  getMessagesUnread: getMessagesUnread,
  resetMessagesUnread: resetMessagesUnread
}
