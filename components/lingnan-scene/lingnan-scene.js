const themeUtil = require('../../utils/theme.js')

const ART = '/image/scenery/'

/* Old town by the water: temple and arcades in front, the tower and the rams far behind. */
Component({
  properties: {
    /** auto follows the theme: day in light mode, night in dark mode */
    time: { type: String, value: 'auto' }
  },

  data: {
    palette: 'day',
    art: {}
  },

  observers: {
    time: function () {
      this.refresh()
    }
  },

  lifetimes: {
    attached: function () {
      this.refresh()
      this._unsubscribeTheme = themeUtil.subscribeThemeChange(this.refresh.bind(this))
    },
    detached: function () {
      if (this._unsubscribeTheme) this._unsubscribeTheme()
    }
  },

  pageLifetimes: {
    show: function () {
      this.refresh()
    }
  },

  methods: {
    refresh: function () {
      const time = this.data.time
      const palette =
        time === 'auto' ? (themeUtil.getEffectiveTheme() === 'dark' ? 'night' : 'day') : time
      this.setData({
        palette: palette,
        art: {
          street: ART + 'street-' + palette + '.svg',
          temple: ART + 'chenjiaci-' + palette + '.svg',
          rams: ART + 'rams-far-' + palette + '.svg',
          tower: ART + (palette === 'night' ? 'tower-night' : 'tower-far-' + palette) + '.svg'
        }
      })
    }
  }
})
