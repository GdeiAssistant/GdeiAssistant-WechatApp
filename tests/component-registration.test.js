const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const BUILTIN = new Set([
  'view',
  'text',
  'image',
  'navigator',
  'button',
  'input',
  'textarea',
  'picker',
  'picker-view',
  'picker-view-column',
  'scroll-view',
  'swiper',
  'swiper-item',
  'block',
  'template',
  'import',
  'include',
  'wxs',
  'icon',
  'progress',
  'rich-text',
  'checkbox',
  'checkbox-group',
  'radio',
  'radio-group',
  'switch',
  'slider',
  'form',
  'label',
  'map',
  'canvas',
  'video',
  'audio',
  'camera',
  'live-player',
  'live-pusher',
  'web-view',
  'ad',
  'official-account',
  'open-data',
  'editor',
  'movable-area',
  'movable-view',
  'cover-view',
  'cover-image',
  'functional-page-navigator',
  'page-container',
  'page-meta',
  'navigation-bar',
  'match-media',
  'root-portal',
  'share-element',
  'keyboard-accessory',
  'slot',
  'voip-room',
  'channel-live',
  'channel-video',
  'store-product'
])

function wxmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : wxmlFiles(full)
    return entry.name.endsWith('.wxml') ? [full] : []
  })
}

// Drops <!-- ... --> blocks by index so no partial comment marker can survive.
function stripComments(source) {
  let out = ''
  let pos = 0
  for (;;) {
    const start = source.indexOf('<!--', pos)
    if (start === -1) return out + source.slice(pos)
    out += source.slice(pos, start)
    const end = source.indexOf('-->', start + 4)
    if (end === -1) return out
    pos = end + 3
  }
}

function readJson(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
}

test('every custom component tag used in a page or component template is registered', () => {
  const global = Object.keys(readJson(path.join(ROOT, 'app.json')).usingComponents || {})
  const files = ['pages', 'subpackages', 'components', 'custom-tab-bar']
    .map((dir) => path.join(ROOT, dir))
    .filter((dir) => fs.existsSync(dir))
    .flatMap(wxmlFiles)
  const missing = []
  files.forEach((file) => {
    const json = readJson(file.replace(/\.wxml$/, '.json'))
    const registered = new Set(global.concat(Object.keys(json.usingComponents || {})))
    const tags = new Set(
      (stripComments(fs.readFileSync(file, 'utf8')).match(/<([a-z][a-z0-9-]*)/g) || []).map((t) =>
        t.slice(1)
      )
    )
    tags.forEach((tag) => {
      if (tag.includes('-') && !BUILTIN.has(tag) && !registered.has(tag))
        missing.push(`${path.relative(ROOT, file)}: <${tag}>`)
    })
  })
  assert.deepEqual(missing, [])
})
