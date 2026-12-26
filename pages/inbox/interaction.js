// Turns interaction messages into list rows and into the page they open.
const { normalizeCommunityModuleId } = require('../../constants/community.js')
const i18n = require('../../utils/i18n.js')

function normalizeInteractionModule(moduleId) {
  const normalizedModule = normalizeCommunityModuleId(
    String(moduleId || '')
      .trim()
      .toLowerCase()
  )

  switch (normalizedModule) {
    case 'lost_found':
    case 'lostfound':
      return 'lostandfound'
    case 'roommate':
      return 'dating'
    default:
      return normalizedModule
  }
}

function buildInteractionModuleLabel(moduleId) {
  switch (moduleId) {
    case 'marketplace':
      return i18n.t('inboxPage.moduleMarketplace')
    case 'lostandfound':
      return i18n.t('inboxPage.moduleLostFound')
    case 'secret':
      return i18n.t('inboxPage.moduleSecret')
    case 'express':
      return i18n.t('inboxPage.moduleExpress')
    case 'topic':
      return i18n.t('inboxPage.moduleTopic')
    case 'delivery':
      return i18n.t('inboxPage.moduleDelivery')
    case 'dating':
      return i18n.t('inboxPage.moduleDating')
    case 'photograph':
      return i18n.t('inboxPage.modulePhotograph')
    default:
      return i18n.t('inboxPage.tabInteraction')
  }
}

function buildInteractionActionLabel(item) {
  const normalizedType = String(item.targetType || item.type || '')
    .trim()
    .toLowerCase()

  switch (normalizedType) {
    case 'comment':
      return i18n.t('inboxPage.actionComment')
    case 'like':
      return i18n.t('inboxPage.actionLike')
    case 'guess':
      return i18n.t('inboxPage.actionGuess')
    case 'published':
      return i18n.t('inboxPage.actionPublished')
    case 'accepted':
      return i18n.t('inboxPage.actionAccepted')
    case 'sent':
      return i18n.t('inboxPage.actionSent')
    case 'received':
      return i18n.t('inboxPage.actionReceived')
    case 'posts':
      return i18n.t('inboxPage.actionPosts')
    default:
      return i18n.t('inboxPage.actionNew')
  }
}

function normalizeInteractionItem(item) {
  const moduleId = normalizeInteractionModule(item.module)

  return {
    id: item.id,
    moduleId: moduleId,
    title: item.title || buildInteractionModuleLabel(moduleId),
    content: item.content || item.message || i18n.t('inboxPage.newInteractionMessage'),
    createdAt: item.createdAt || '',
    targetType: item.targetType || '',
    targetId: item.targetId || '',
    targetSubId: item.targetSubId || '',
    isRead: !!item.isRead,
    moduleLabel: buildInteractionModuleLabel(moduleId),
    actionLabel: buildInteractionActionLabel(item),
    readLabel: item.isRead ? i18n.t('inboxPage.read') : i18n.t('inboxPage.unread')
  }
}

function buildInteractionUrl(item) {
  const targetId = String(item.targetId || '').trim()

  switch (item.moduleId) {
    case 'marketplace':
    case 'lostandfound':
    case 'secret':
    case 'express':
    case 'topic':
    case 'photograph':
      return targetId
        ? `/pages/communityDetail/communityDetail?module=${item.moduleId}&id=${targetId}`
        : `/pages/communityList/communityList?module=${item.moduleId}`
    case 'delivery':
      return targetId
        ? `/pages/communityDetail/communityDetail?module=delivery&id=${targetId}`
        : '/pages/communityList/communityList?module=delivery'
    case 'dating': {
      const normalizedTargetType = String(item.targetType || '')
        .trim()
        .toLowerCase()
      const tabKey =
        normalizedTargetType === 'sent'
          ? 'sent'
          : normalizedTargetType === 'posts' || normalizedTargetType === 'published'
            ? 'posts'
            : 'received'
      return `/pages/communityCenter/communityCenter?module=dating&tab=${tabKey}`
    }
    default:
      return ''
  }
}

module.exports = { normalizeInteractionItem, buildInteractionUrl }
