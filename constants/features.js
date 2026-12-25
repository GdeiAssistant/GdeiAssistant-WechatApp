const { getMockCredentialsHint } = require('./mock.js')
const i18n = require('../utils/i18n.js')

const FEATURE_DEFS = [
  {
    id: 'grade',
    titleKey: 'features.grade.title',
    descKey: 'features.grade.desc',
    icon: '/image/icons/chart-column.svg',
    page: '/pages/grade/grade',
    section: 'study'
  },
  {
    id: 'schedule',
    titleKey: 'features.schedule.title',
    descKey: 'features.schedule.desc',
    icon: '/image/icons/calendar-days.svg',
    page: '/pages/schedule/schedule',
    section: 'study'
  },
  {
    id: 'cet',
    titleKey: 'features.cet.title',
    descKey: 'features.cet.desc',
    icon: '/image/icons/languages.svg',
    page: '/subpackages/campus/cet/cet',
    section: 'study'
  },
  {
    id: 'graduateExam',
    titleKey: 'features.graduateExam.title',
    descKey: 'features.graduateExam.desc',
    icon: '/image/icons/graduation-cap.svg',
    page: '/subpackages/campus/graduateExam/graduateExam',
    section: 'study'
  },
  {
    id: 'spare',
    titleKey: 'features.spare.title',
    descKey: 'features.spare.desc',
    icon: '/image/icons/search.svg',
    page: '/pages/spare/spare',
    section: 'study'
  },
  {
    id: 'bill',
    titleKey: 'features.bill.title',
    descKey: 'features.bill.desc',
    icon: '/image/icons/receipt-text.svg',
    page: '/subpackages/campus/bill/bill',
    section: 'life'
  },
  {
    id: 'card',
    titleKey: 'features.card.title',
    descKey: 'features.card.desc',
    icon: '/image/icons/credit-card.svg',
    page: '/pages/card/card',
    section: 'life'
  },
  {
    id: 'cardLost',
    titleKey: 'features.cardLost.title',
    descKey: 'features.cardLost.desc',
    icon: '/image/icons/credit-card.svg',
    page: '/subpackages/campus/cardLost/cardLost',
    section: 'life'
  },
  {
    id: 'evaluate',
    titleKey: 'features.evaluate.title',
    descKey: 'features.evaluate.desc',
    icon: '/image/icons/clipboard-check.svg',
    page: '/subpackages/campus/evaluate/evaluate',
    section: 'study'
  },
  {
    id: 'pe',
    titleKey: 'features.pe.title',
    descKey: 'features.pe.desc',
    icon: '/image/icons/dumbbell.svg',
    page: '/subpackages/campus/pe/pe',
    section: 'study'
  },
  {
    id: 'collection',
    titleKey: 'features.collection.title',
    descKey: 'features.collection.desc',
    icon: '/image/icons/library.svg',
    page: '/subpackages/campus/collection/collection',
    section: 'study'
  },
  {
    id: 'book',
    titleKey: 'features.book.title',
    descKey: 'features.book.desc',
    icon: '/image/icons/book-open.svg',
    page: '/subpackages/campus/book/book',
    section: 'study'
  },
  {
    id: 'electricity',
    titleKey: 'features.electricity.title',
    descKey: 'features.electricity.desc',
    icon: '/image/icons/zap.svg',
    page: '/pages/electricity/electricity',
    section: 'life'
  },
  {
    id: 'yellowPage',
    titleKey: 'features.yellowPage.title',
    descKey: 'features.yellowPage.desc',
    icon: '/image/icons/phone.svg',
    page: '/subpackages/campus/yellowPage/yellowPage',
    section: 'life'
  },
  {
    id: 'news',
    titleKey: 'features.news.title',
    descKey: 'features.news.desc',
    icon: '/image/icons/newspaper.svg',
    page: '/pages/news/news',
    section: 'life'
  },
  {
    id: 'marketplace',
    titleKey: 'features.marketplace.title',
    descKey: 'features.marketplace.desc',
    icon: '/image/icons/shopping-bag.svg',
    page: '/pages/communityList/communityList?module=marketplace',
    section: 'life'
  },
  {
    id: 'lostandfound',
    titleKey: 'features.lostandfound.title',
    descKey: 'features.lostandfound.desc',
    icon: '/image/icons/map-pin.svg',
    page: '/pages/communityList/communityList?module=lostandfound',
    section: 'life'
  },
  {
    id: 'secret',
    titleKey: 'features.secret.title',
    descKey: 'features.secret.desc',
    icon: '/image/icons/heart.svg',
    page: '/pages/communityList/communityList?module=secret',
    section: 'social'
  },
  {
    id: 'express',
    titleKey: 'features.express.title',
    descKey: 'features.express.desc',
    icon: '/image/icons/truck.svg',
    page: '/pages/communityList/communityList?module=express',
    section: 'social'
  },
  {
    id: 'topic',
    titleKey: 'features.topic.title',
    descKey: 'features.topic.desc',
    icon: '/image/icons/messages-square.svg',
    page: '/pages/communityList/communityList?module=topic',
    section: 'social'
  },
  {
    id: 'delivery',
    titleKey: 'features.delivery.title',
    descKey: 'features.delivery.desc',
    icon: '/image/icons/package.svg',
    page: '/pages/communityList/communityList?module=delivery',
    section: 'life'
  },
  {
    id: 'dating',
    titleKey: 'features.dating.title',
    descKey: 'features.dating.desc',
    icon: '/image/icons/heart-handshake.svg',
    page: '/pages/communityList/communityList?module=dating',
    section: 'social'
  },
  {
    id: 'photograph',
    titleKey: 'features.photograph.title',
    descKey: 'features.photograph.desc',
    icon: '/image/icons/camera.svg',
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
    featureIds: ['card', 'electricity', 'yellowPage', 'news', 'delivery', 'marketplace', 'lostandfound']
  },
  {
    id: 'social',
    titleKey: 'features.sections.social',
    featureIds: ['topic', 'express', 'secret', 'dating', 'photograph']
  }
]

/** Feature category matches the three groups: study, life, social. */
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

function getDefaultFeatureVisibility() {
  return FEATURE_DEFS.reduce(function(result, def) {
    result[def.id] = true
    return result
  }, {})
}

module.exports = {
  FEATURE_DEFS,
  SECTION_DEFS,
  getFeatureList,
  getFeatureMap,
  getFeatureSections,
  featureCategory,
  getMockCredentialsHint,
  getDefaultFeatureVisibility
}
