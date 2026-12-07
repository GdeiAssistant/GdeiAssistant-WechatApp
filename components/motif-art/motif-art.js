const motifs = require('../../utils/motifs.js')
const themeUtil = require('../../utils/theme.js')

// Decorative motif filling its parent box, tinted for the current theme. Parents set size,
// position and opacity; the artwork is never interactive and is hidden from accessibility.
Component({
  properties: {
    name: {
      type: String,
      value: '',
      observer: function () {
        this.refreshStyle()
      }
    }
  },

  data: {
    artStyle: ''
  },

  lifetimes: {
    attached: function () {
      var self = this
      this.refreshStyle()
      if (typeof themeUtil.subscribeThemeChange === 'function') {
        this._unsubscribeTheme = themeUtil.subscribeThemeChange(function (nextTheme) {
          self.refreshStyle(nextTheme)
        })
      }
    },
    detached: function () {
      if (typeof this._unsubscribeTheme === 'function') {
        this._unsubscribeTheme()
        this._unsubscribeTheme = null
      }
    }
  },

  pageLifetimes: {
    show: function () {
      this.refreshStyle()
    }
  },

  methods: {
    refreshStyle: function (explicitTheme) {
      const name = this.properties.name
      const known = motifs.MOTIF_NAMES.indexOf(name) >= 0
      const theme = explicitTheme || themeUtil.getEffectiveTheme()
      this.setData({
        artStyle: known ? motifs.backgroundStyle(name, theme) : ''
      })
    }
  }
})
