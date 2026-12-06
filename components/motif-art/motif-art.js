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
      this.refreshStyle()
    }
  },

  pageLifetimes: {
    show: function () {
      this.refreshStyle()
    }
  },

  methods: {
    refreshStyle: function () {
      const name = this.properties.name
      const known = motifs.MOTIF_NAMES.indexOf(name) >= 0
      this.setData({
        artStyle: known ? motifs.backgroundStyle(name, themeUtil.getEffectiveTheme()) : ''
      })
    }
  }
})
