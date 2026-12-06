const motifs = require('../../utils/motifs.js')
const themeUtil = require('../../utils/theme.js')

// Empty / error / done state. Without a category it only renders its slot, so existing callers
// keep their plain text note; with a category a faint qilou arch and the category motif sit above.
Component({
  properties: {
    category: {
      type: String,
      value: '',
      observer: function () {
        this.refreshMotif()
      }
    }
  },

  data: {
    spot: false,
    archStyle: '',
    artStyle: ''
  },

  lifetimes: {
    attached: function () {
      this.refreshMotif()
    }
  },

  pageLifetimes: {
    show: function () {
      this.refreshMotif()
    }
  },

  methods: {
    refreshMotif: function () {
      const styles = motifs.emptyStateStyles(this.properties.category, themeUtil.getEffectiveTheme())
      if (!styles) {
        this.setData({ spot: false, archStyle: '', artStyle: '' })
        return
      }
      this.setData({ spot: true, archStyle: styles.archStyle, artStyle: styles.artStyle })
    }
  }
})
