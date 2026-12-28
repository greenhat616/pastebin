import { PasteType } from '@/enums/paste'

export type DateFormatOptions = {
  locale?: string
  timeZone?: string
}

export type DateInput = string | number | Date | null | undefined

function toDate(date: DateInput): Date {
  if (date instanceof Date) return date
  if (typeof date === 'string' || typeof date === 'number') {
    return new Date(date)
  }
  return new Date()
}

/**
 * Formats a timestamp as `YYYY-MM-DD HH:mm:ss` in the given time zone using
 * the built-in `Intl.DateTimeFormat` API (zero external date library).
 */
export function formatDateTime(
  date: DateInput,
  { timeZone = 'Asia/Shanghai' }: DateFormatOptions = {}
): string {
  const d = toDate(date)
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(d)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00'
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`
}

/**
 * Formats a localized full date/time string via `Intl.DateTimeFormat`.
 */
export function formatFullDate(
  date: DateInput,
  { locale = 'en', timeZone = 'Asia/Shanghai' }: DateFormatOptions = {}
): string {
  const d = toDate(date)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
    hour12: false
  }).format(d)
}

const RELATIVE_TIME_UNITS: ReadonlyArray<
  readonly [Intl.RelativeTimeFormatUnit, number]
> = [
  ['year', 60 * 60 * 24 * 365],
  ['month', 60 * 60 * 24 * 30],
  ['week', 60 * 60 * 24 * 7],
  ['day', 60 * 60 * 24],
  ['hour', 60 * 60],
  ['minute', 60],
  ['second', 1]
]

/**
 * Formats a relative time string (e.g., "in 30 minutes", "2 days ago") using
 * native `Intl.RelativeTimeFormat`.
 */
export function formatRelativeTime(
  date: DateInput,
  {
    locale = 'en',
    now = new Date()
  }: Pick<DateFormatOptions, 'locale'> & { now?: Date } = {}
): string {
  const d = toDate(date)
  if (Number.isNaN(d.getTime())) return ''
  const diffSeconds = Math.round((d.getTime() - now.getTime()) / 1000)
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })

  for (const [unit, threshold] of RELATIVE_TIME_UNITS) {
    if (Math.abs(diffSeconds) >= threshold || unit === 'second') {
      const value = Math.round(diffSeconds / threshold)
      return rtf.format(value, unit)
    }
  }
  return rtf.format(0, 'second')
}

export function formatPasteType(type: PasteType) {
  switch (type) {
    case PasteType.Normal:
      return 'Normal'
    case PasteType.Gist:
      return 'Gist'
    default:
      return 'Unknown'
  }
}
