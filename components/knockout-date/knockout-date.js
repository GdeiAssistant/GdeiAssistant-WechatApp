const motifs = require('../../utils/motifs.js')
const themeUtil = require('../../utils/theme.js')

// Home v4 signature moment: large knockout serif day numeral whose glyphs reveal Lingnan
// line art (qilou all year; kapok from 1 Feb to 31 Mar inclusive). Follows live theme switches.
Component({
  properties: {
    day: {
      type: String,
      value: ''
    },
    date: {
      type: String,
      value: '',
      observer: function () {
        this.refreshArtwork()
      }
    },
    theme: {
      type: String,
      value: '',
      observer: function (nextTheme) {
        if (nextTheme === 'light' || nextTheme === 'dark') {
          this.refreshArtwork(nextTheme)
        } else {
          this.refreshArtwork()
        }
      }
    }
  },

  data: {
    motif: 'qilou',
    artStyle: ''
  },

  lifetimes: {
    attached: function () {
      var self = this
      this.refreshArtwork()
      if (typeof themeUtil.subscribeThemeChange === 'function') {
        this._unsubscribeTheme = themeUtil.subscribeThemeChange(function (nextTheme) {
          self.refreshArtwork(nextTheme)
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
      this.refreshArtwork()
    }
  },

  methods: {
    refreshArtwork: function (explicitTheme) {
      var theme =
        explicitTheme === 'light' || explicitTheme === 'dark'
          ? explicitTheme
          : this.properties.theme === 'light' || this.properties.theme === 'dark'
            ? this.properties.theme
            : themeUtil.getEffectiveTheme()
      var dateInput = this.properties.date ? this.properties.date : null
      var spec = motifs.knockoutDateStyle(dateInput, theme)
      this.setData({
        motif: spec.motif,
        artStyle: spec.style
      })
    }
  }
})
