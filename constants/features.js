const { getMockCredentialsHint } = require('./mock.js')
const i18n = require('../utils/i18n.js')

const FEATURE_DEFS = [
  {
    id: 'grade',
    titleKey: 'features.grade.title',
    descKey: 'features.grade.desc',
    icon: '/image/mono/grade.png',
    page: '/pages/grade/grade',
    section: 'study'
  },
  {
    id: 'schedule',
    titleKey: 'features.schedule.title',
    descKey: 'features.schedule.desc',
    icon: '/image/mono/schedule.png',
    page: '/pages/schedule/schedule',
    section: 'study'
  },
  {
    id: 'cet',
    titleKey: 'features.cet.title',
    descKey: 'features.cet.desc',
    icon: '/image/mono/cet.png',
    page: '/subpackages/campus/cet/cet',
    section: 'study'
  },
  {
    id: 'graduateExam',
    titleKey: 'features.graduateExam.title',
    descKey: 'features.graduateExam.desc',
    icon: '/image/mono/kaoyan.png',
    page: '/subpackages/campus/graduateExam/graduateExam',
    section: 'study'
  },
  {
    id: 'spare',
    titleKey: 'features.spare.title',
    descKey: 'features.spare.desc',
    icon: '/image/mono/spare.png',
    page: '/pages/spare/spare',
    section: 'study'
  },
  {
    id: 'bill',
    titleKey: 'features.bill.title',
    descKey: 'features.bill.desc',
    icon: '/image/mono/bill.png',
    page: '/subpackages/campus/bill/bill',
    section: 'life'
  },
  {
    id: 'card',
    titleKey: 'features.card.title',
    descKey: 'features.card.desc',
    icon: '/image/mono/card.png',
    page: '/pages/card/card',
    section: 'life'
  },
  {
    id: 'cardLost',
    titleKey: 'features.cardLost.title',
    descKey: 'features.cardLost.desc',
    icon: '/image/mono/cardLost.png',
    page: '/subpackages/campus/cardLost/cardLost',
    section: 'life'
  },
  {
    id: 'evaluate',
    titleKey: 'features.evaluate.title',
    descKey: 'features.evaluate.desc',
    icon: '/image/mono/evaluate.png',
    page: '/subpackages/campus/evaluate/evaluate',
    section: 'study'
  },
  {
    id: 'pe',
    titleKey: 'features.pe.title',
    descKey: 'features.pe.desc',
    icon: '/image/mono/pe.png',
    page: '/subpackages/campus/pe/pe',
    section: 'study'
  },
  {
    id: 'collection',
    titleKey: 'features.collection.title',
    descKey: 'features.collection.desc',
    icon: '/image/mono/collection.png',
    page: '/subpackages/campus/collection/collection',
    section: 'study'
  },
  {
    id: 'book',
    titleKey: 'features.book.title',
    descKey: 'features.book.desc',
    icon: '/image/mono/book.png',
    page: '/subpackages/campus/book/book',
    section: 'study'
  },
  {
    id: 'data',
    titleKey: 'features.data.title',
    descKey: 'features.data.desc',
    icon: '/image/mono/data.png',
    page: '/subpackages/campus/data/data',
    section: 'life'
  },
  {
    id: 'yellowPage',
    titleKey: 'features.yellowPage.title',
    descKey: 'features.yellowPage.desc',
    icon: '/image/mono/book.png',
    page: '/subpackages/campus/yellowPage/yellowPage',
    section: 'life'
  },
  {
    id: 'news',
    titleKey: 'features.news.title',
    descKey: 'features.news.desc',
    icon: '/image/mono/news.png',
    page: '/pages/news/news',
    section: 'information'
  },
  {
    id: 'marketplace',
    titleKey: 'features.marketplace.title',
    descKey: 'features.marketplace.desc',
    icon: '/image/mono/ershou.png',
    page: '/pages/communityList/communityList?module=marketplace',
    section: 'life'
  },
  {
    id: 'lostandfound',
    titleKey: 'features.lostandfound.title',
    descKey: 'features.lostandfound.desc',
    icon: '/image/mono/lostandfound.png',
    page: '/pages/communityList/communityList?module=lostandfound',
    section: 'life'
  },
  {
    id: 'secret',
    titleKey: 'features.secret.title',
    descKey: 'features.secret.desc',
    icon: '/image/mono/secret.png',
    page: '/pages/communityList/communityList?module=secret',
    section: 'social'
  },
  {
    id: 'express',
    titleKey: 'features.express.title',
    descKey: 'features.express.desc',
    icon: '/image/mono/express.png',
    page: '/pages/communityList/communityList?module=express',
    section: 'social'
  },
  {
    id: 'topic',
    titleKey: 'features.topic.title',
    descKey: 'features.topic.desc',
    icon: '/image/mono/topic.png',
    page: '/pages/communityList/communityList?module=topic',
    section: 'social'
  },
  {
    id: 'delivery',
    titleKey: 'features.delivery.title',
    descKey: 'features.delivery.desc',
    icon: '/image/mono/delivery.png',
    page: '/pages/communityList/communityList?module=delivery',
    section: 'life'
  },
  {
    id: 'dating',
    titleKey: 'features.dating.title',
    descKey: 'features.dating.desc',
    icon: '/image/mono/dating.png',
    page: '/pages/communityList/communityList?module=dating',
    section: 'social'
  },
  {
    id: 'photograph',
    titleKey: 'features.photograph.title',
    descKey: 'features.photograph.desc',
    icon: '/image/mono/photograph.png',
    page: '/pages/communityList/communityList?module=photograph',
    section: 'social'
  }
]

const SECTION_DEFS = [
  {
    id: 'study',
    titleKey: 'features.sections.study',
    featureIds: [
      'schedule',
      'grade',
      'cet',
      'graduateExam',
      'pe',
      'evaluate',
      'spare',
      'collection'
    ]
  },
  {
    id: 'life',
    titleKey: 'features.sections.life',
    featureIds: ['card', 'data', 'yellowPage', 'delivery', 'marketplace', 'lostandfound']
  },
  {
    id: 'social',
    titleKey: 'features.sections.social',
    featureIds: ['topic', 'express', 'secret', 'dating', 'photograph']
  }
]

const EXTRA_SECTION_DEFS = [
  {
    id: 'information',
    titleKey: 'features.sections.information',
    featureIds: ['news']
  }
]

const SYSTEM_ACTION_DEFS = [
  {
    id: 'appearance',
    titleKey: 'features.actions.appearance.title',
    descKey: 'features.actions.appearance.desc',
    icon: '/image/mono/about.png',
    page: '/pages/appearance/appearance'
  },
  {
    id: 'settings',
    titleKey: 'features.actions.settings.title',
    descKey: 'features.actions.settings.desc',
    icon: '/image/mono/about.png',
    page: '/pages/settings/settings'
  },
  {
    id: 'logout',
    titleKey: 'features.actions.logout.title',
    descKey: 'features.actions.logout.desc',
    icon: '/image/mono/exit.png',
    action: 'logout'
  }
]

/**
 * Feature category matches the three v4 groups: study, life, social (plus
 * information for extra non-group entries such as news).
 */
function featureCategory(def) {
  return def.section
}

function resolveFeature(def) {
  return {
    id: def.id,
    title: i18n.t(def.titleKey),
    description: i18n.t(def.descKey),
    icon: def.icon,
    page: def.page,
    section: def.section,
    category: featureCategory(def)
  }
}

function getFeatureList() {
  return FEATURE_DEFS.map(resolveFeature)
}

function getFeatureMap() {
  return getFeatureList().reduce(function(map, feature) {
    map[feature.id] = feature
    return map
  }, {})
}

function getFeatureSections() {
  return SECTION_DEFS.map(function(section) {
    return {
      id: section.id,
      title: i18n.t(section.titleKey),
      featureIds: section.featureIds
    }
  })
}

function getExtraFeatureSections() {
  return EXTRA_SECTION_DEFS.map(function(section) {
    return {
      id: section.id,
      title: i18n.t(section.titleKey),
      featureIds: section.featureIds
    }
  })
}

function getSystemActions() {
  return SYSTEM_ACTION_DEFS.map(function(def) {
    var result = {
      id: def.id,
      title: i18n.t(def.titleKey),
      description: i18n.t(def.descKey),
      icon: def.icon
    }
    if (def.page) result.page = def.page
    if (def.action) result.action = def.action
    return result
  })
}

function getDefaultFeatureVisibility() {
  return FEATURE_DEFS.reduce(function(result, def) {
    result[def.id] = true
    return result
  }, {})
}

module.exports = {
  FEATURE_DEFS,
  SECTION_DEFS,
  EXTRA_SECTION_DEFS,
  getFeatureList,
  getFeatureMap,
  getFeatureSections,
  getExtraFeatureSections,
  getSystemActions,
  featureCategory,
  getMockCredentialsHint,
  getDefaultFeatureVisibility
}
