const i18n = require('../../utils/i18n.js')
const navBar = require('../../utils/nav-bar.js')
const navLoading = require('../../utils/nav-loading.js')
const scenery = require('../../utils/scenery.js')
const themeUtil = require('../../utils/theme.js')

/*
 * Page header: a strip behind the status bar and the capsule, then a sky with one landmark
 * standing on the ground line beside the title. The strip stays while the page scrolls and
 * shows the title once the large one has moved under it.
 */
Component({
  options: {
    multipleSlots: true
  },

  properties: {
    title: { type: String, value: '' },
    subtitle: { type: String, value: '' },
    /** Landmark for pages outside the community modules */
    landmark: { type: String, value: '' },
    /** Community module id; decides both the landmark and the colour of the sky */
    module: { type: String, value: '' },
    /** Tab pages have no back button and show the app name instead */
    back: { type: Boolean, value: true },
    /** Only the strip, as part of the layout: for chats that fill the screen */
    compact: { type: Boolean, value: false },
    /** Full-bleed inside the padded .v4-page; turn off when the page has no side padding */
    bleed: { type: Boolean, value: true }
  },

  data: {
    metrics: { statusBarHeight: 20, barHeight: 44, navHeight: 64, capsuleSpace: 96 },
    view: {},
    backLabel: '',
    appName: '',
    collapsed: false,
    busy: false
  },

  observers: {
    'landmark, module': function () {
      this.refresh()
    }
  },

  lifetimes: {
    attached: function () {
      this.setData({ metrics: navBar.getNavMetrics() })
      this.refresh()
      this._unsubscribeTheme = themeUtil.subscribeThemeChange(this.refresh.bind(this))
      this.setData({ busy: navLoading.isBusy() })
      this._unsubscribeLoading = navLoading.subscribe((busy) => this.setData({ busy: busy }))
    },
    ready: function () {
      this.watchTitle()
    },
    detached: function () {
      if (this._unsubscribeTheme) this._unsubscribeTheme()
      if (this._unsubscribeLoading) this._unsubscribeLoading()
      if (this._titleObserver) this._titleObserver.disconnect()
    }
  },

  pageLifetimes: {
    show: function () {
      this.refresh()
    }
  },

  methods: {
    refresh: function () {
      this.setData({
        view: scenery.getBannerView({
          module: this.data.module,
          landmark: this.data.landmark,
          navHeight: this.data.metrics.navHeight,
          theme: themeUtil.getEffectiveTheme()
        }),
        backLabel: i18n.t('common.back'),
        appName: i18n.t('index.appName')
      })
    },

    watchTitle: function () {
      if (this.data.compact || typeof this.createIntersectionObserver !== 'function') return
      const page = this
      this._titleObserver = this.createIntersectionObserver()
      this._titleObserver
        .relativeToViewport({ top: -this.data.metrics.navHeight })
        .observe('.page_bar_title', function (entry) {
          const collapsed =
            entry.intersectionRatio === 0 &&
            entry.boundingClientRect.top < page.data.metrics.navHeight
          if (collapsed !== page.data.collapsed) page.setData({ collapsed: collapsed })
        })
    },

    goBack: function () {
      navBar.goBack()
    }
  }
})
