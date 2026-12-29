import type { City } from './cities'

function dateFormatter(zone: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })
}

export function localDay(zone: string, now: number) {
  return dateFormatter(zone).format(now)
}

export function isDaytime(zone: string, now: number) {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      hourCycle: 'h23'
    }).format(now)
  )
  return hour >= 7 && hour < 19
}

export function dailyKey(city: City, epoch: string, now: number) {
  const date = localDay(city.zone, now)
  return { cityId: city.id, date, key: `qw:${epoch}:d1:${city.id}:${date}` }
}

// Find the first instant of the next calendar date, even on 23/25-hour days.
// Only used on a cache miss.
export function nextMidnight(zone: string, now: number) {
  const day = dateFormatter(zone)
  const today = day.format(now)
  let end = now + 27 * 3600000
  while (end - now > 1) {
    const mid = Math.floor((now + end) / 2)
    if (day.format(mid) === today) now = mid
    else end = mid
  }
  return end
}
