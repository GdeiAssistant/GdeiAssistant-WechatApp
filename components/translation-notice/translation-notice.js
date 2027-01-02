const i18n = require('../../utils/i18n.js')
const translation = require('../../utils/machine-translation.js')

/* Says that the page shows machine translated text and offers the original. */
Component({
  properties: {
    // The page method that loads the texts again, when it is neither reloadContent nor retryLoad.
    reload: { type: String, value: '' }
  },

  data: {
    visible: false,
    label: '',
    action: ''
  },

  lifetimes: {
    attached: function () {
      this._unsubscribe = translation.subscribe((page) => {
        if (page && page === this._page) this.refresh()
      })
    },
    ready: function () {
      this._page = translation.currentPage()
      this.refresh()
    },
    detached: function () {
      if (this._unsubscribe) this._unsubscribe()
    }
  },

  pageLifetimes: {
    show: function () {
      if (this._page) this.refresh()
    }
  },

  methods: {
    refresh: function () {
      const state = translation.stateOf(this._page)
      this.setData({
        visible: state.translated || state.original,
        label: i18n.t(state.original ? 'translation.original' : 'translation.machine'),
        action: i18n.t(state.original ? 'translation.showTranslation' : 'translation.showOriginal')
      })
    },

    toggle: function () {
      translation.toggleOriginal(this._page, this.data.reload)
    }
  }
})
