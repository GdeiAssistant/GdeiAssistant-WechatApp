const assert = require('node:assert/strict')
const path = require('node:path')

const { clearModule, stubModule } = require('./module.js')
const tradeHarness = require('./trade-harness.js')

const ROOT = tradeHarness.ROOT
const TOPIC_HANDLER = path.join(ROOT, 'services/community/module-handlers/topic.js')
const EXPRESS_HANDLER = path.join(ROOT, 'services/community/module-handlers/express.js')
const SECRET_HANDLER = path.join(ROOT, 'services/community/module-handlers/secret.js')
const DATING_HANDLER = path.join(ROOT, 'services/community/module-handlers/dating.js')
const PHOTOGRAPH_HANDLER = path.join(ROOT, 'services/community/module-handlers/photograph.js')
const DEBOUNCE_UTIL = path.join(ROOT, 'utils/debounce.js')

const SOCIAL_BLOCK_OPEN =
  "<block wx:elif=\"{{moduleId === 'topic' || moduleId === 'express' || moduleId === 'secret' || moduleId === 'dating' || moduleId === 'photograph'}}\">"

function mountSocialPage(pagePath, overrides) {
  ;[
    TOPIC_HANDLER,
    EXPRESS_HANDLER,
    SECRET_HANDLER,
    DATING_HANDLER,
    PHOTOGRAPH_HANDLER,
    DEBOUNCE_UTIL
  ].forEach(clearModule)

  stubModule(DEBOUNCE_UTIL, {
    createSubmitGuard() {
      let locked = false
      return {
        acquire() {
          if (locked) return false
          locked = true
          return true
        },
        release() {
          locked = false
        },
        isSubmitting() {
          return locked
        }
      }
    }
  })

  const mounted = tradeHarness.mountPage(pagePath, overrides)
  const audioEvents = {
    created: 0,
    played: [],
    stopped: 0,
    destroyed: 0,
    handlers: {}
  }

  global.wx.createInnerAudioContext = function () {
    audioEvents.created += 1
    const ctx = {
      src: '',
      play() {
        audioEvents.played.push(ctx.src)
      },
      stop() {
        audioEvents.stopped += 1
      },
      destroy() {
        audioEvents.destroyed += 1
      },
      onEnded(fn) {
        audioEvents.handlers.ended = fn
      },
      onStop(fn) {
        audioEvents.handlers.stop = fn
      },
      onError(fn) {
        audioEvents.handlers.error = fn
      }
    }
    return ctx
  }

  return Object.assign({}, mounted, { audioEvents })
}

function extractSocialRetryBanner(branch, label, fromIndex) {
  const start = branch.indexOf('class="social_v4_retry_banner"', fromIndex || 0)
  assert.notEqual(start, -1, `${label} must render the social retry banner`)
  const end = branch.indexOf('{{t.retry}}</view>', start)
  assert.notEqual(end, -1, `${label} retry banner must contain its retry button`)
  const banner = branch.slice(start, end)
  const condMatch = banner.match(/wx:if="\{\{([^}]+)\}\}"/)
  const handlerMatch = banner.match(
    /<view\s+class="social_v4_retry_btn"[^>]*?bindtap="(\w+)"[^>]*>$/
  )
  assert.ok(handlerMatch, `${label} retry banner button must bind a tap handler`)
  return {
    start,
    end,
    condition: condMatch ? condMatch[1] : null,
    handler: handlerMatch[1]
  }
}

module.exports = Object.assign({}, tradeHarness, {
  TOPIC_HANDLER,
  EXPRESS_HANDLER,
  SECRET_HANDLER,
  DATING_HANDLER,
  PHOTOGRAPH_HANDLER,
  SOCIAL_BLOCK_OPEN,
  mountSocialPage,
  extractSocialRetryBanner
})
