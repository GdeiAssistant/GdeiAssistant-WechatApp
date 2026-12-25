// Geometry of the self-drawn navigation bar. Every page uses `navigationStyle: custom`, so the
// page header draws its own strip behind the status bar and keeps clear of the capsule button.
const FALLBACK_STATUS_BAR = 20
const FALLBACK_BAR = 44
const FALLBACK_CAPSULE_SPACE = 96

function readWindowInfo() {
  try {
    if (typeof wx.getWindowInfo === 'function') return wx.getWindowInfo() || {}
    return wx.getSystemInfoSync() || {}
  } catch (_e) {
    return {}
  }
}

function readCapsule() {
  try {
    return wx.getMenuButtonBoundingClientRect() || {}
  } catch (_e) {
    return {}
  }
}

/** All values are px: statusBarHeight, barHeight, navHeight (their sum) and capsuleSpace on the right. */
function getNavMetrics() {
  const info = readWindowInfo()
  const capsule = readCapsule()
  const statusBarHeight = info.statusBarHeight > 0 ? info.statusBarHeight : FALLBACK_STATUS_BAR
  const measured = capsule.height > 0 && capsule.top >= statusBarHeight
  // The capsule is centred in the bar, so the gap above it repeats below.
  const barHeight = measured ? (capsule.top - statusBarHeight) * 2 + capsule.height : FALLBACK_BAR
  const capsuleSpace =
    measured && info.windowWidth > capsule.left
      ? info.windowWidth - capsule.left + 8
      : FALLBACK_CAPSULE_SPACE
  return {
    statusBarHeight: statusBarHeight,
    barHeight: barHeight,
    navHeight: statusBarHeight + barHeight,
    capsuleSpace: capsuleSpace
  }
}

/** Back like the native bar does: a page opened from a share card has nothing behind it, so go home. */
function goBack() {
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
  if (pages.length > 1) {
    wx.navigateBack()
    return
  }
  wx.switchTab({ url: '/pages/index/index' })
}

/** Fill the drawn header of a community page; the native title still names it for sharing. */
function applyPageTitle(page, moduleId, title) {
  page.setData({ bar: { module: moduleId, title: title } })
  wx.setNavigationBarTitle({ title: title })
}

module.exports = {
  applyPageTitle: applyPageTitle,
  getNavMetrics: getNavMetrics,
  goBack: goBack
}
