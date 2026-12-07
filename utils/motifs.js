// Lingnan motifs: single-colour line art (utils/motif-art/*.json) tinted at runtime.
// A mini program cannot tint an <image> SVG with currentColor, so the colour is substituted into
// the SVG source and the result is used as a base64 data URI background.

// Mirrors --c-illustration / --c-kapok in styles/design-tokens.wxss; the skyline uses the fixed
// login colours from the design spec.
var PALETTE = {
  light: {
    illustration: '#2F6B4F',
    kapok: '#C8553D',
    skylineLine: '#9DB8A6',
    skylineKapok: '#E2A493'
  },
  dark: {
    illustration: '#7DBF9E',
    kapok: '#E07A5F',
    skylineLine: '#3E5A4A',
    skylineKapok: '#7A4436'
  }
}

// Knockout date artwork palette (matches v4 design spec).
var KNOCKOUT_PALETTE = {
  light: {
    line: '#2F6B4F',
    background: '#E3EDE6'
  },
  dark: {
    line: '#7DBF9E',
    background: '#1D3529'
  }
}

var LOADERS = {
  rams: function () {
    return require('./motif-art/rams.json')
  },
  qilou: function () {
    return require('./motif-art/qilou.json')
  },
  frangipani: function () {
    return require('./motif-art/frangipani.json')
  },
  tower: function () {
    return require('./motif-art/tower.json')
  },
  chenjiaci: function () {
    return require('./motif-art/chenjiaci.json')
  },
  diaolou: function () {
    return require('./motif-art/diaolou.json')
  },
  lion: function () {
    return require('./motif-art/lion.json')
  },
  kapok: function () {
    return require('./motif-art/kapok.json')
  },
  skyline: function () {
    return require('./motif-art/skyline.json')
  }
}

var MOTIF_NAMES = Object.keys(LOADERS)

// Display size in px as in the web client; height 0 means "follow the artwork's aspect ratio".
var EMPTY_CATEGORY_MOTIFS = {
  study: { motif: 'rams', width: 104, height: 0 },
  life: { motif: 'qilou', width: 148, height: 0 },
  community: { motif: 'frangipani', width: 110, height: 0 },
  messages: { motif: 'tower', width: 40, height: 150 },
  'no-results': { motif: 'chenjiaci', width: 150, height: 0 },
  error: { motif: 'diaolou', width: 70, height: 138 },
  done: { motif: 'lion', width: 104, height: 0 }
}

var EMPTY_CATEGORIES = Object.keys(EMPTY_CATEGORY_MOTIFS)

var ARCH_PATH = 'M20 170V80a80 70 0 01160 0v90z'
var ARCH_OPACITY = 0.13
var ART_OPACITY = 0.85

var cache = {}

function normalizeTheme(theme) {
  return theme === 'dark' ? 'dark' : 'light'
}

function motifSpec(category) {
  return category && EMPTY_CATEGORY_MOTIFS[category] ? EMPTY_CATEGORY_MOTIFS[category] : null
}

function sourceOf(name) {
  if (!LOADERS[name]) return ''
  return LOADERS[name]().svg
}

// Colour roles for a motif: `line` replaces currentColor, `kapok` replaces the skyline's sprig.
function colorsFor(name, theme) {
  var p = PALETTE[normalizeTheme(theme)]
  if (name === 'skyline') return { line: p.skylineLine, kapok: p.skylineKapok }
  if (name === 'kapok') return { line: p.kapok, kapok: p.kapok }
  return { line: p.illustration, kapok: p.kapok }
}

function tintedSvg(name, theme) {
  var colors = colorsFor(name, theme)
  return sourceOf(name)
    .replace(/var\(--kapok, #[0-9A-Fa-f]{3,6}\)/g, colors.kapok)
    .replace(/currentColor/g, colors.line)
}

function archSvg(theme) {
  var color = PALETTE[normalizeTheme(theme)].illustration
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 170"><path d="' +
    ARCH_PATH +
    '" fill="' +
    color +
    '" fill-opacity="' +
    ARCH_OPACITY +
    '"/></svg>'
  )
}

var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function utf8Bytes(text) {
  var encoded = encodeURIComponent(text)
  var bytes = []
  for (var i = 0; i < encoded.length; i++) {
    if (encoded.charAt(i) === '%') {
      bytes.push(parseInt(encoded.substr(i + 1, 2), 16))
      i += 2
    } else {
      bytes.push(encoded.charCodeAt(i))
    }
  }
  return bytes
}

function base64(text) {
  var bytes = utf8Bytes(text)
  var out = []
  for (var i = 0; i < bytes.length; i += 3) {
    var a = bytes[i]
    var b = i + 1 < bytes.length ? bytes[i + 1] : 0
    var c = i + 2 < bytes.length ? bytes[i + 2] : 0
    out.push(
      B64.charAt(a >> 2),
      B64.charAt(((a & 3) << 4) | (b >> 4)),
      i + 1 < bytes.length ? B64.charAt(((b & 15) << 2) | (c >> 6)) : '=',
      i + 2 < bytes.length ? B64.charAt(c & 63) : '='
    )
  }
  return out.join('')
}

function toDataUri(svg) {
  return 'data:image/svg+xml;base64,' + base64(svg)
}

// Data URI of a motif ('arch' is the empty-state backdrop), cached per theme.
function motifUri(name, theme) {
  var t = normalizeTheme(theme)
  var key = name + ':' + t
  if (!cache[key]) {
    var svg = name === 'arch' ? archSvg(t) : tintedSvg(name, t)
    if (!svg) return ''
    cache[key] = toDataUri(svg)
  }
  return cache[key]
}

function aspectOf(name) {
  var match = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(sourceOf(name))
  return match ? Number(match[2]) / Number(match[1]) : 1
}

function px2rpx(px) {
  return Math.round(px * 2 * 100) / 100
}

function backgroundStyle(name, theme) {
  return 'background-image:url(' + motifUri(name, theme) + ');'
}

// Inline styles for the empty-state spot: the arch backdrop and the category motif on top.
function emptyStateStyles(category, theme) {
  var spec = motifSpec(category)
  if (!spec) return null
  var height = spec.height || Math.round(spec.width * aspectOf(spec.motif))
  return {
    motif: spec.motif,
    archStyle: backgroundStyle('arch', theme),
    artStyle:
      backgroundStyle(spec.motif, theme) +
      'width:' +
      px2rpx(spec.width) +
      'rpx;height:' +
      px2rpx(height) +
      'rpx;opacity:' +
      ART_OPACITY +
      ';'
  }
}

var DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

function resolveDate(now) {
  if (now == null) return new Date()
  if (now instanceof Date) return isNaN(now.getTime()) ? new Date() : now
  if (typeof now === 'string') {
    var m = DATE_ONLY.exec(now.trim())
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  }
  var parsed = new Date(now)
  return isNaN(parsed.getTime()) ? new Date() : parsed
}

// The kapok season runs from 1 Feb to 31 Mar (inclusive); `now` is injectable for tests.
function isKapokSeason(now) {
  if (now == null) {
    var beijing = new Date(Date.now() + 8 * 60 * 60 * 1000)
    var bMonth = beijing.getUTCMonth()
    return bMonth === 1 || bMonth === 2
  }
  var month = resolveDate(now).getMonth()
  return month === 1 || month === 2
}

// Knockout date reveals qilou all year and kapok from 1 Feb to 31 Mar inclusive.
function knockoutMotifName(now) {
  return isKapokSeason(now) ? 'kapok' : 'qilou'
}

function knockoutSvg(name, theme) {
  var motifName = name === 'kapok' ? 'kapok' : 'qilou'
  var source = sourceOf(motifName)
  if (!source) return ''
  var p = KNOCKOUT_PALETTE[normalizeTheme(theme)]
  var tinted = source
    .replace(/var\(--kapok, #[0-9A-Fa-f]{3,6}\)/g, p.line)
    .replace(/currentColor/g, p.line)
  return tinted
    .replace('<svg ', '<svg style="background:' + p.background + '" ')
    .replace(/(<svg\b[^>]*>)/, '$1<rect width="100%" height="100%" fill="' + p.background + '"/>')
}

function knockoutUri(name, theme) {
  var motifName = name === 'kapok' ? 'kapok' : 'qilou'
  var t = normalizeTheme(theme)
  var key = 'knockout:' + motifName + ':' + t
  if (!cache[key]) {
    var svg = knockoutSvg(motifName, t)
    if (!svg) return ''
    cache[key] = toDataUri(svg)
  }
  return cache[key]
}

function knockoutDateStyle(now, theme) {
  var t = normalizeTheme(theme)
  var motif = knockoutMotifName(now)
  var p = KNOCKOUT_PALETTE[t]
  var uri = knockoutUri(motif, t)
  return {
    motif: motif,
    theme: t,
    uri: uri,
    lineColor: p.line,
    backgroundColor: p.background,
    style: 'background-image:url(' + uri + ');-webkit-text-stroke:3rpx ' + p.line + ';'
  }
}

module.exports = {
  EMPTY_CATEGORIES: EMPTY_CATEGORIES,
  EMPTY_CATEGORY_MOTIFS: EMPTY_CATEGORY_MOTIFS,
  KNOCKOUT_PALETTE: KNOCKOUT_PALETTE,
  MOTIF_NAMES: MOTIF_NAMES,
  PALETTE: PALETTE,
  backgroundStyle: backgroundStyle,
  colorsFor: colorsFor,
  emptyStateStyles: emptyStateStyles,
  isKapokSeason: isKapokSeason,
  knockoutDateStyle: knockoutDateStyle,
  knockoutMotifName: knockoutMotifName,
  knockoutSvg: knockoutSvg,
  knockoutUri: knockoutUri,
  motifSpec: motifSpec,
  motifUri: motifUri,
  tintedSvg: tintedSvg
}
