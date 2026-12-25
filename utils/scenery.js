// Page skies and landmarks. The artwork in image/scenery comes from the web repository
// (design/generate-illustrations.mjs); keep the landmark of each module in step with the web.
const BACKGROUND = { light: '#F3F6F5', dark: '#0E1D28' }
const DEFAULT_TINT = '#C3DEDA'

// Rendered size of each landmark in rpx, and how far it stands from the right edge.
const LANDMARKS = {
  tower: { width: 58, height: 230, right: 96 },
  diaolou: { width: 107, height: 210, right: 72 },
  rams: { width: 172, height: 174, right: 40 },
  lion: { width: 156, height: 180, right: 48 },
  qilou: { width: 207, height: 130, right: 32 },
  chenjiaci: { width: 215, height: 160, right: 32 },
  kapok: { width: 171, height: 172, right: 40 },
  frangipani: { width: 178, height: 168, right: 40 }
}

// Each community module has its own landmark, so no picture repeats across the modules.
const MODULE_BANNERS = {
  marketplace: { landmark: 'qilou', tint: '#C9DFDC' },
  // The five rams brought ears of rice to the city.
  delivery: { landmark: 'rams', tint: '#D5E1C6' },
  lostandfound: { landmark: 'diaolou', tint: '#F0DCB4' },
  secret: { landmark: 'frangipani', tint: '#C3DBC8' },
  express: { landmark: 'kapok', tint: '#F3D0C2' },
  topic: { landmark: 'tower', tint: '#C6DCE4' },
  photograph: { landmark: 'chenjiaci', tint: '#EEDDB0' },
  dating: { landmark: 'lion', tint: '#F2CDB4' }
}

function channel(hex, index) {
  return parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16)
}

function mix(tint, background, share) {
  return (
    '#' +
    [0, 1, 2]
      .map(function (index) {
        const value = channel(tint, index) * share + channel(background, index) * (1 - share)
        return Math.round(value).toString(16).padStart(2, '0')
      })
      .join('')
  )
}

function hillsUri(far, near) {
  // The hills fade out towards the title, so they never run behind the text.
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 750 170" preserveAspectRatio="none"><defs>' +
    '<linearGradient id="m" gradientUnits="userSpaceOnUse" x1="130" x2="520"><stop stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>' +
    '<mask id="f"><path fill="url(#m)" d="M0 0H750V170H0Z"/></mask></defs><g mask="url(#f)">' +
    '<path fill="' +
    far +
    '" d="M0 170C120 108 230 66 330 86S520 40 600 28S700 58 750 36V170Z"/><path fill="' +
    near +
    '" d="M170 170C270 128 380 118 470 132S640 88 750 110V170Z"/></g></svg>'
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")'
}

/** Resolve the look of a page header from a module id or a plain landmark name. */
function getBannerView(options) {
  const opts = options || {}
  const banner = MODULE_BANNERS[opts.module] || { landmark: opts.landmark, tint: DEFAULT_TINT }
  const dark = opts.theme === 'dark'
  const background = dark ? BACKGROUND.dark : BACKGROUND.light
  const sky = mix(banner.tint, background, dark ? 0.11 : 0.58)
  const size = LANDMARKS[banner.landmark]
  return {
    sky: sky,
    // The gradient starts where the solid strip ends, so there is no seam between them.
    skyStyle:
      'background-image:linear-gradient(' +
      sky +
      ' ' +
      (opts.navHeight || 0) +
      'px,' +
      background +
      ' 94%)',
    hillsStyle:
      'background-image:' +
      hillsUri(
        mix(banner.tint, background, dark ? 0.12 : 0.62),
        mix(banner.tint, background, dark ? 0.19 : 0.88)
      ),
    artUrl: size ? '/image/scenery/' + banner.landmark + '-day.svg' : '',
    artStyle: size
      ? 'width:' + size.width + 'rpx;height:' + size.height + 'rpx;right:' + size.right + 'rpx'
      : '',
    // The text column stops before the landmark.
    textStyle: size ? 'padding-right:' + (size.width + size.right + 16) + 'rpx' : ''
  }
}

module.exports = {
  LANDMARKS: LANDMARKS,
  MODULE_BANNERS: MODULE_BANNERS,
  getBannerView: getBannerView,
  mix: mix
}
