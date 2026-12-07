const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const { freshRequire, stubModule } = require('./helpers/module.js')

const ROOT = path.resolve(__dirname, '..')
const motifs = require(path.join(ROOT, 'utils/motifs.js'))

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8')
}

function listFiles(dir, extension) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(dir, entry.name)
    if (entry.isDirectory()) return listFiles(relative, extension)
    return relative.endsWith(extension) ? [relative] : []
  })
}

test('empty-state categories map to the shared motifs', () => {
  const expected = {
    study: 'rams',
    life: 'qilou',
    community: 'frangipani',
    messages: 'tower',
    'no-results': 'chenjiaci',
    error: 'diaolou',
    done: 'lion'
  }
  assert.deepEqual(motifs.EMPTY_CATEGORIES.slice().sort(), Object.keys(expected).sort())
  Object.keys(expected).forEach((category) => {
    assert.equal(motifs.motifSpec(category).motif, expected[category])
  })
  assert.equal(motifs.motifSpec(''), null)
  assert.equal(motifs.motifSpec('unknown'), null)
})

test('every wxml empty-state category is a known category', () => {
  const used = new Set()
  ;['pages', 'subpackages'].forEach((dir) => {
    listFiles(dir, '.wxml').forEach((file) => {
      const source = read(file)
      const tags = source.match(/<empty-state\b[^>]*>/g) || []
      tags.forEach((tag) => {
        const match = /category="([^"]+)"/.exec(tag)
        assert.ok(match, `${file}: <empty-state> without a category`)
        used.add(match[1])
      })
    })
  })
  assert.ok(used.size > 0)
  used.forEach((category) => assert.ok(motifs.EMPTY_CATEGORIES.includes(category), category))
})

test('kapok season runs from 1 Feb to 31 Mar inclusive', () => {
  assert.equal(motifs.isKapokSeason('2026-01-31'), false)
  assert.equal(motifs.isKapokSeason('2026-02-01'), true)
  assert.equal(motifs.isKapokSeason('2026-03-31'), true)
  assert.equal(motifs.isKapokSeason('2026-04-01'), false)
  assert.equal(motifs.isKapokSeason(new Date(2028, 1, 29, 23, 59)), true)
  assert.equal(motifs.isKapokSeason(new Date(2026, 11, 7)), false)
})

test('motif colours follow the design tokens and the login skyline spec', () => {
  const tokens = read('styles/design-tokens.wxss')
  const light = tokens.slice(0, tokens.indexOf('.theme-dark'))
  const dark = tokens.slice(tokens.indexOf('.theme-dark'))
  const pick = (css, name) => new RegExp(`--c-${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(css)[1]
  assert.equal(motifs.PALETTE.light.illustration, pick(light, 'illustration'))
  assert.equal(motifs.PALETTE.light.kapok, pick(light, 'kapok'))
  assert.equal(motifs.PALETTE.dark.illustration, pick(dark, 'illustration'))
  assert.equal(motifs.PALETTE.dark.kapok, pick(dark, 'kapok'))
  assert.deepEqual(motifs.colorsFor('skyline', 'light'), { line: '#9DB8A6', kapok: '#E2A493' })
  assert.deepEqual(motifs.colorsFor('skyline', 'dark'), { line: '#3E5A4A', kapok: '#7A4436' })
})

test('tinted motifs bake the colours in and decode back to the SVG', () => {
  motifs.MOTIF_NAMES.forEach((name) => {
    ;['light', 'dark'].forEach((theme) => {
      const svg = motifs.tintedSvg(name, theme)
      assert.match(svg, /^<svg /)
      assert.doesNotMatch(svg, /currentColor|var\(--kapok/)
      const uri = motifs.motifUri(name, theme)
      const prefix = 'data:image/svg+xml;base64,'
      assert.ok(uri.startsWith(prefix))
      assert.equal(Buffer.from(uri.slice(prefix.length), 'base64').toString('utf8'), svg)
    })
  })
  assert.match(motifs.tintedSvg('skyline', 'light'), /#E2A493/)
  assert.match(motifs.tintedSvg('skyline', 'dark'), /#3E5A4A/)
  assert.match(motifs.tintedSvg('rams', 'dark'), /#7DBF9E/)
  assert.match(motifs.tintedSvg('kapok', 'light'), /#C8553D/)
})

test('empty-state styles use the arch and the category motif', () => {
  const styles = motifs.emptyStateStyles('error', 'light')
  assert.equal(styles.motif, 'diaolou')
  assert.match(styles.archStyle, /^background-image:url\(data:image\/svg\+xml;base64,/)
  assert.match(styles.artStyle, /width:140rpx;height:276rpx;opacity:0.85;$/)
  const arch = Buffer.from(
    motifs.motifUri('arch', 'light').slice('data:image/svg+xml;base64,'.length),
    'base64'
  ).toString('utf8')
  assert.match(arch, /M20 170V80a80 70 0 01160 0v90z/)
  assert.match(arch, /fill="#2F6B4F" fill-opacity="0.13"/)
  assert.equal(motifs.emptyStateStyles('', 'light'), null)
})

function mountEmptyState(category, theme) {
  let definition
  global.Component = (options) => {
    definition = options
  }
  stubModule(path.join(ROOT, 'utils/theme.js'), { getEffectiveTheme: () => theme || 'light' })
  freshRequire(path.join(ROOT, 'components/empty-state/empty-state.js'))
  delete global.Component
  const instance = {
    properties: { category },
    data: {},
    setData(patch) {
      Object.assign(this.data, patch)
    }
  }
  Object.assign(instance, definition.methods)
  definition.lifetimes.attached.call(instance)
  return instance
}

test('empty-state without a category still renders its slot only', () => {
  const instance = mountEmptyState('')
  assert.equal(instance.data.spot, false)
  assert.equal(instance.data.archStyle, '')
  const wxml = read('components/empty-state/empty-state.wxml')
  assert.match(wxml, /<slot><\/slot>/)
  assert.match(wxml, /wx:if="\{\{spot\}\}"/)
})

test('empty-state with a category draws the motif for the current theme', () => {
  const dark = mountEmptyState('study', 'dark')
  assert.equal(dark.data.spot, true)
  assert.match(dark.data.artStyle, /^background-image:url\(/)
  assert.notEqual(dark.data.artStyle, mountEmptyState('study', 'light').data.artStyle)
})

test('login skyline is decorative and home seasonal motif lives in knockout-date', () => {
  const login = read('pages/login/login.wxml')
  assert.match(
    login,
    /<view class="login_skyline" aria-hidden="true"><motif-art name="skyline" \/>/
  )
  assert.match(read('pages/login/login.wxss'), /\.login_skyline \{[^}]*pointer-events: none/)
  const home = read('pages/index/index.wxml')
  assert.doesNotMatch(home, /home_next_season/)
  assert.match(home, /<knockout-date\b/)
  assert.doesNotMatch(read('pages/index/index.wxss'), /home_next_season/)
})

test('the new components are registered globally', () => {
  const app = JSON.parse(read('app.json'))
  assert.equal(app.usingComponents['empty-state'], '/components/empty-state/empty-state')
  assert.equal(app.usingComponents['motif-art'], '/components/motif-art/motif-art')
  assert.equal(app.usingComponents['knockout-date'], '/components/knockout-date/knockout-date')
  assert.equal(app.usingComponents['room-seal'], '/components/room-seal/room-seal')
  assert.equal(app.usingComponents['section-title'], '/components/section-title/section-title')
  assert.equal(app.usingComponents['surface-card'], '/components/surface-card/surface-card')
})
