// Replaces wx.showNavigationBarLoading, which draws nothing once pages use their own title bar.
// The page header listens here and shows a small spinner beside the back button.
let busy = false
const listeners = []

function update(next) {
  if (busy === next) return
  busy = next
  listeners.slice().forEach(function (listener) {
    listener(next)
  })
}

module.exports = {
  show: function () {
    update(true)
  },
  hide: function () {
    update(false)
  },
  isBusy: function () {
    return busy
  },
  subscribe: function (listener) {
    listeners.push(listener)
    return function () {
      const index = listeners.indexOf(listener)
      if (index !== -1) listeners.splice(index, 1)
    }
  }
}
