var THEME_KEY = 'theme'
var FONT_SCALE_KEY = 'font_scale_step'
var FONT_SCALES = [0.85, 1.0, 1.15, 1.3]

function getStoredThemeMode() {
  try {
    return wx.getStorageSync(THEME_KEY) || 'system'
  } catch (e) {
    return 'system'
  }
}

function getSystemTheme() {
  try {
    return wx.getSystemInfoSync().theme || 'light'
  } catch (e) {
    return 'light'
  }
}

function resolveEffective(mode) {
  if (mode === 'light' || mode === 'dark') return mode
  return getSystemTheme()
}

function getStoredFontScaleStep() {
  try {
    var v = parseInt(wx.getStorageSync(FONT_SCALE_KEY), 10)
    return v >= 0 && v <= 3 ? v : 1
  } catch (e) {
    return 1
  }
}

/**
 * Build an inline style string for font scaling based on the current step.
 * Pages should bind this to a root element: style="{{fontStyle}}"
 */
function buildFontStyle(step) {
  var scale = FONT_SCALES[step] || 1.0
  if (scale === 1.0) return ''
  return '--font-scale:' + scale + ';font-size:' + Math.round(scale * 32) + 'rpx;'
}

// Single Lingnan palette (styles/design-tokens.wxss); values mirror --c-primary and --c-bg.
var THEME_COLORS = {
  light: { primary: '#2F6B4F', background: '#FBF4EC' },
  dark: { primary: '#7DBF9E', background: '#15130F' }
}
// The campus accent picker was removed; drop the value an older version may have saved.
var LEGACY_ACCENT_KEY = 'themeAccent'

function paletteFor(effectiveTheme) {
  return effectiveTheme === 'dark' ? THEME_COLORS.dark : THEME_COLORS.light
}

function buildThemeClass(effectiveTheme) {
  return effectiveTheme === 'dark' ? 'theme-dark' : 'theme-light'
}

function clearLegacyAccent() {
  try {
    wx.removeStorageSync(LEGACY_ACCENT_KEY)
  } catch (_e) {
    // Best effort; a lingering unused value is harmless.
  }
}

module.exports = {
  FONT_SCALES: FONT_SCALES,
  THEME_COLORS: THEME_COLORS,
  buildThemeClass: buildThemeClass,
  clearLegacyAccent: clearLegacyAccent,

  getThemeMode: getStoredThemeMode,

  getEffectiveTheme: function () {
    return resolveEffective(getStoredThemeMode())
  },

  setThemeMode: function (mode) {
    wx.setStorageSync(THEME_KEY, mode)
    var app = typeof getApp === 'function' ? getApp() : null
    if (app && app.globalData) {
      app.globalData.theme = resolveEffective(mode)
    }
  },

  getThemeClass: function () {
    return buildThemeClass(resolveEffective(getStoredThemeMode()))
  },

  getThemeColor: function () {
    return paletteFor(resolveEffective(getStoredThemeMode())).primary
  },

  getFontScaleStep: getStoredFontScaleStep,

  getFontScale: function () {
    return FONT_SCALES[getStoredFontScaleStep()] || 1.0
  },

  setFontScaleStep: function (step) {
    wx.setStorageSync(FONT_SCALE_KEY, step)
    var app = typeof getApp === 'function' ? getApp() : null
    if (app && app.globalData) {
      app.globalData.fontScaleStep = step
    }
  },

  buildFontStyle: buildFontStyle,

  applyTheme: function (pageInstance) {
    var effective = resolveEffective(getStoredThemeMode())
    var step = getStoredFontScaleStep()
    var isDark = effective === 'dark'
    pageInstance.setData({
      themeClass: buildThemeClass(effective),
      themeColor: paletteFor(effective).primary,
      isDarkTheme: isDark,
      fontStyle: buildFontStyle(step)
    })
    // Sync navigation bar colors with theme
    if (typeof wx.setNavigationBarColor === 'function') {
      wx.setNavigationBarColor({
        frontColor: isDark ? '#ffffff' : '#000000',
        backgroundColor: paletteFor(effective).background,
        animation: { duration: 200, timingFunc: 'easeIn' }
      })
    }
    if (typeof wx.setBackgroundColor === 'function') {
      var windowBackground = paletteFor(effective).background
      wx.setBackgroundColor({
        backgroundColor: windowBackground,
        backgroundColorTop: windowBackground,
        backgroundColorBottom: windowBackground
      })
    }
  },

  initThemeListener: function () {
    var self = this
    if (typeof wx.onThemeChange !== 'function') {
      return
    }
    wx.onThemeChange(function (res) {
      var mode = getStoredThemeMode()
      if (mode === 'system') {
        var app = typeof getApp === 'function' ? getApp() : null
        if (app && app.globalData) {
          app.globalData.theme = res.theme
        }
        var pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
        if (pages.length > 0) {
          self.applyTheme(pages[pages.length - 1])
        }
      }
    })
  }
}
