import type { ActivityFilter } from '@/libs/dal/dashboard'

export function overviewLink(page: number, filter: ActivityFilter) {
  const params = new URLSearchParams()
  if (page) params.set('due', String(page))
  if (filter !== 'all') params.set('activity', filter)
  return params.size ? '/dashboard?' + params.toString() : '/dashboard'
}
