const endpoints = require('../endpoints.js')
const { request } = require('../request.js')

function reportContent(data) {
  return request({
    url: endpoints.moderation.report,
    method: 'POST',
    data: data,
    authRequired: true
  })
}

module.exports = {
  reportContent
}
