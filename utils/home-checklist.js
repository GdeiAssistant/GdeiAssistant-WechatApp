/**
 * Pure helpers for the home page checklist and campus-entry filtering.
 *
 * The checklist only lists work that an existing API actually returned as
 * pending. A missing value or a failed request is treated as "no data" and
 * never becomes placeholder copy.
 */

function validCount(value) {
  return Number.isInteger(value) && value > 0
}

function unreadCount(value, failed) {
  return failed ? 0 : validCount(value) ? value : 0
}

/**
 * @param {object} input
 * @param {number} input.interaction unread interaction messages
 * @param {number} input.service unread service notices
 * @param {number} input.announcement unread announcements
 * @param {number} input.deliveryPending open parcel errands
 * @param {object} [input.errors] per-source request failure flags
 * @param {(key: string, params?: object) => string} t
 * @returns {Array<{ key: string, title: string, meta: string, tag: string }>}
 */
function selectChecklistItems(input, t) {
  const source = input && typeof input === 'object' ? input : {}
  const errors = source.errors && typeof source.errors === 'object' ? source.errors : {}
  const translate =
    typeof t === 'function'
      ? t
      : function (key) {
          return key
        }
  const items = []

  const deliveryPending = validCount(source.deliveryPending) ? source.deliveryPending : 0
  if (deliveryPending > 0) {
    items.push({
      key: 'delivery',
      title: translate('home.todoDelivery'),
      meta: translate('home.todoDeliveryMeta', { count: deliveryPending }),
      tag: translate('home.todoTagDelivery'),
      dotTone: 'kapok',
      to: '/pages/communityCenter/communityCenter?module=delivery'
    })
  }

  const interaction = unreadCount(source.interaction, errors.interaction)
  if (interaction > 0) {
    items.push({
      key: 'interaction',
      title: translate('home.todoInteraction'),
      meta: translate('home.todoUnread', { count: interaction }),
      tag: translate('home.todoTagMessage'),
      dotTone: 'jade',
      to: '/pages/inbox/inbox'
    })
  }

  const service = unreadCount(source.service, errors.service)
  if (service > 0) {
    items.push({
      key: 'service',
      title: translate('home.todoService'),
      meta: translate('home.todoUnread', { count: service }),
      tag: translate('home.todoTagMessage'),
      dotTone: 'amber',
      to: '/pages/inbox/inbox'
    })
  }

  const announcement = unreadCount(source.announcement, errors.announcement)
  if (announcement > 0) {
    items.push({
      key: 'announcement',
      title: translate('home.todoAnnouncements'),
      meta: translate('home.todoUnread', { count: announcement }),
      tag: translate('home.todoTagNotice'),
      dotTone: 'amber',
      to: '/pages/inbox/inbox'
    })
  }

  return items.slice(0, 4)
}

/** Pending delivery orders: state 0 (waiting) or 1 (accepted, in progress). */
function countPendingDelivery(data) {
  if (!data || typeof data !== 'object') return 0
  const lists = [data.published, data.accepted]
  let count = 0
  for (const list of lists) {
    if (!Array.isArray(list)) continue
    for (const order of list) {
      if (!order || typeof order !== 'object') continue
      const state = order.state !== undefined && order.state !== null ? order.state : order.status
      if (state === 0 || state === 1) count++
    }
  }
  return count
}

/**
 * Search and category filtering for the campus entry list.
 * @param {Array<{ title: string, description: string, category: string }>} entries
 * @param {string} category 'all' or a category id
 * @param {string} query
 */
function filterEntries(entries, category, query) {
  const list = Array.isArray(entries) ? entries : []
  const activeCategory = category || 'all'
  const term = String(query === undefined || query === null ? '' : query)
    .trim()
    .toLowerCase()
  return list.filter(function (entry) {
    if (!entry) return false
    if (activeCategory !== 'all' && entry.category !== activeCategory) return false
    if (!term) return true
    const haystack = String(entry.title || '') + ' ' + String(entry.description || '')
    return haystack.toLowerCase().indexOf(term) !== -1
  })
}

module.exports = {
  selectChecklistItems: selectChecklistItems,
  countPendingDelivery: countPendingDelivery,
  filterEntries: filterEntries
}
