import 'server-only'
import { cache } from 'react'
import { cacheLife, cacheTag, io } from 'next/cache'
import client from '@/libs/prisma/client'
import {
  settingRows,
  settingsSchema,
  type SettingKey
} from '@/libs/settings/schema'
import { resolveBlogUrl } from '@/libs/about'
import { resolveHitokotoApiUrl } from '@/libs/hitokoto'

export const SETTINGS_TAG = 'site-settings'
const ttl = 60_000
const select = {
  key: true,
  value: true,
  version: true,
  schemaVersion: true,
  updatedAt: true
} as const

// Admin reads and last-mile delivery checks must never consult the snapshot.
export async function readSettingFromPrimary<K extends SettingKey>(key: K) {
  const row = await client.siteSetting.findUniqueOrThrow({
    where: { key },
    select
  })
  return settingRows[key].parse(row) as ReturnType<
    (typeof settingRows)[K]['parse']
  >
}

async function fetchTaggedSettings(minute: number) {
  'use cache'
  cacheTag(SETTINGS_TAG)
  cacheLife({ stale: 60, revalidate: 60, expire: 300 })
  // The minute is a cache-key argument. Cap the lease from the start of the
  // read so a slow query cannot extend it past the following minute.
  const loadedAt = Math.min(Date.now(), (minute + 1) * ttl)
  const rows = await client.siteSetting.findMany({ select })
  const settings = settingsSchema.parse(
    Object.fromEntries(rows.map((row) => [row.key, row]))
  )
  return {
    ...settings,
    etag: `m${settings.mail.version}:c${settings.captcha.version}:d${settings.display.version}`,
    loadedAt
  }
}

type Snapshot = Awaited<ReturnType<typeof fetchTaggedSettings>>
let snapshot: Snapshot | undefined
let flight: Promise<Snapshot> | undefined

export function clearLocalSiteSettingsCache() {
  snapshot = undefined
  flight = undefined
}

async function loadSnapshot() {
  await io()
  const now = Date.now()
  if (snapshot && now - snapshot.loadedAt < ttl) return snapshot
  if (flight) return flight
  // Bound L3 staleness on hosts without shared invalidation. Never start
  // another 60s lease on an old result returned by stale-while-revalidate.
  const pending = fetchTaggedSettings(Math.floor(now / ttl))
  flight = pending
  try {
    const result = await pending
    if (flight === pending) snapshot = result
    return result
  } finally {
    // A pre-invalidation query must not overwrite or clear its successor.
    if (flight === pending) flight = undefined
  }
}

// React.cache would otherwise memoize rejected promises for an entire render.
const requestState = cache((): { current?: Promise<Snapshot> } => ({}))

export function getSiteSettings() {
  const state = requestState()
  return (state.current ??= loadSnapshot().catch((error) => {
    state.current = undefined
    throw error
  }))
}

// Only cosmetic callers may fall back. Never cache a failure as a policy.
export async function getPublicDisplay() {
  const settings = await getSiteSettings().catch(() => null)
  const display = settings?.display.value
  return {
    blogUrl: display?.blogUrl ?? resolveBlogUrl(),
    hitokotoApiUrl:
      display?.hitokotoEnabled === false ? null : resolveHitokotoApiUrl()
  }
}
