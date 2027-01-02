const config = require('../config/index.js')
const auth = require('./auth.js')
const dataSource = require('./data-source.js')
const { normalizePayload, pickMessage } = require('./response.js')
const { generateRequestId } = require('./request-id.js')
const i18n = require('../utils/i18n.js')
const navLoading = require('../utils/nav-loading.js')
const translation = require('../utils/machine-translation.js')

const loadNodeModule =
  typeof module !== 'undefined' && typeof module.require === 'function'
    ? module.require.bind(module)
    : null

function loadMock() {
  if (typeof require.async === 'function') {
    return require.async('../mock/index.js')
  }
  return Promise.resolve(loadNodeModule ? loadNodeModule('../mock/index.js') : null)
}

const DEVICE_ID_STORAGE_KEY = '__gdei_device_id'

function getDeviceId() {
  try {
    const info = wx.getDeviceInfo()
    if (info && info.deviceId) {
      return info.deviceId
    }
  } catch (_) {
    // getDeviceInfo not available in older base libraries
  }
  let id = wx.getStorageSync(DEVICE_ID_STORAGE_KEY)
  if (!id) {
    id = generateRequestId()
    wx.setStorageSync(DEVICE_ID_STORAGE_KEY, id)
  }
  return id
}

function request(options) {
  const {
    url,
    method = 'GET',
    data = {},
    authRequired = false,
    contentType = 'application/json',
    showLoading = false,
    // A query that is sent as POST but only reads content, such as card records.
    readsContent = method === 'GET',
    loadingTitle = i18n.t('common.loading')
  } = options
  const scope = translation.beginRequest(url)

  const execute = (sessionToken) =>
    new Promise((resolve, reject) => {
      const header = {}
      if (contentType) {
        header['Content-Type'] = contentType
      }
      if (sessionToken) {
        Object.assign(header, auth.buildAuthHeader(sessionToken))
      }
      const app = getApp()
      header['Accept-Language'] = translation.languageFor(
        scope,
        i18n.normalizeLocale((app && app.globalData && app.globalData.locale) || 'zh-CN'),
        readsContent
      )
      header['X-Device-ID'] = getDeviceId()
      header['X-Request-ID'] = options.requestId || generateRequestId()

      if (showLoading) {
        navLoading.show()
        wx.showLoading({ title: loadingTitle, mask: true })
      }

      const finishLoading = function () {
        if (showLoading) {
          navLoading.hide()
          wx.hideLoading()
        }
      }

      const resolvePayload = function (payload) {
        resolve(normalizePayload(payload))
      }

      const shouldClearSessionFor401 = function () {
        const currentToken = auth.getSessionToken() || ''
        return !!(sessionToken && currentToken && sessionToken === currentToken)
      }

      // Mock requests and wx.request both surface 401. Both must clear the same
      // session and reject with the same error; one helper keeps them in sync.
      const unauthorizedError = function () {
        if (shouldClearSessionFor401()) {
          auth.clearSession()
          auth.reLaunchToLogin(i18n.t('auth.loginExpiredTitle'), i18n.t('auth.loginExpiredMessage'))
        }
        return new Error(i18n.t('auth.loginExpiredMessage'))
      }

      const rejectPayload = function (error) {
        if (error && error.statusCode === 401) {
          reject(unauthorizedError())
          return
        }

        const nextError = new Error(
          error && error.message ? error.message : i18n.t('common.serviceUnavailable')
        )
        if (error && error.statusCode) {
          nextError.statusCode = error.statusCode
        }
        if (error && error.errorCode) {
          nextError.errorCode = error.errorCode
        }
        reject(nextError)
      }

      const requestId = header['X-Request-ID']
      const startTime = Date.now()

      if (dataSource.isMockMode()) {
        loadMock()
          .then(function (mock) {
            return mock.handleRequest({
              url,
              path: url,
              method,
              data,
              header,
              sessionToken
            })
          })
          .then(resolvePayload)
          .catch(rejectPayload)
          .finally(finishLoading)
        return
      }

      wx.request({
        url: /^https?:\/\//.test(url)
          ? url
          : config.resourceDomain.replace(/\/$/, '') + '/' + url.replace(/^\//, ''),
        method,
        header,
        timeout: config.requestTimeout,
        data,
        success: function (res) {
          var elapsed = Date.now() - startTime
          console.debug(
            'rid:' +
              requestId +
              ' | ' +
              method +
              ' ' +
              url +
              ' | ' +
              res.statusCode +
              ' | ' +
              elapsed +
              'ms'
          )

          if (res.statusCode >= 200 && res.statusCode < 300) {
            translation.noteResponse(scope, res.header)
            resolvePayload(res.statusCode === 204 ? { success: true, data: null } : res.data)
          } else if (res.statusCode === 401) {
            reject(unauthorizedError())
          } else {
            const nextError = new Error(pickMessage(res.data))
            nextError.statusCode = res.statusCode
            if (res.data && res.data.errorCode) {
              nextError.errorCode = res.data.errorCode
            }
            reject(nextError)
          }
        },
        fail: function () {
          var elapsed = Date.now() - startTime
          console.debug(
            'rid:' + requestId + ' | ' + method + ' ' + url + ' | FAILED | ' + elapsed + 'ms'
          )
          reject(new Error(i18n.t('common.networkTimeout')))
        },
        complete: finishLoading
      })
    })

  const answer = authRequired
    ? auth.ensureSessionToken().then((token) => execute(token))
    : execute(auth.getSessionToken())
  return answer.then(
    (payload) => {
      translation.noteAnswer(scope, !(payload && payload.success === false))
      return payload
    },
    (error) => {
      translation.noteAnswer(scope, false)
      throw error
    }
  )
}

module.exports = {
  request,
  generateRequestId
}
