import { env } from '@/env.mjs'
import { readFileSync } from 'node:fs'
import { expect, vi } from 'vitest'
import { revalidatePath, revalidateTag } from 'next/cache'
import {
  commitPasteRevisionAction,
  createGistAction,
  revertPasteRevisionAction,
  submitPasteNormalAction,
  upgradePasteToGistAction
} from '@/actions/paste'
import { renewPasteAction } from '@/actions/renew'
import { getActivity, getDashboard } from '@/libs/dal/dashboard'
import { saveWeather } from '@/actions/weather'
import { postgresStore } from '@/libs/weather/postgres'
import { dailyKey } from '@/libs/weather/time'
import { cityById } from '@/libs/weather/cities'
import db from '@/libs/prisma/client'

type Run = <T>(fn: () => Promise<T>) => Promise<T>

// Runs inside the disposable, local-only Better Auth integration suite.
export async function checkDashboard(userId: string, owner: Run, other: Run) {
  const base = {
    poster: 'Ada',
    content: 'hello',
    syntax: 'text',
    expiration: 3600,
    redirect: false
  }
  const files = ['typescript', 'json', 'typescript'].map((syntax, i) => ({
    syntax,
    content: 'example',
    filename: 'file' + i
  }))
  // The historical language_stats migration only ran against JSONB rows.
  // Simulate the rolling deployment, then edit and revert with compact writes.
  const previous = env.PASTE_STORAGE_LEGACY_WRITES
  const [id, pasteId] = await (async () => {
    Object.assign(env, { PASTE_STORAGE_LEGACY_WRITES: 'true' })
    try {
      const simple = await owner(() => submitPasteNormalAction(base))
      const gist = await owner(() =>
        createGistAction({ files, expiration: -1, redirect: false })
      )
      return [simple.data!.id, gist.data!.id]
    } finally {
      Object.assign(env, { PASTE_STORAGE_LEGACY_WRITES: previous })
    }
  })()
  const row = (key: string) =>
    db.paste.findUniqueOrThrow({ where: { id: key } })
  const stats = { typescript: 2, json: 1 }
  expect((await row(id)).languageStats).toEqual({ text: 1 })
  expect((await row(pasteId)).languageStats).toEqual(stats)
  await db.$executeRaw`UPDATE pastes SET language_stats = NULL WHERE user_id = ${userId}`
  const migration = readFileSync(
    'prisma/postgresql/migrations/20261230010000_paste_language_stats/migration.sql',
    'utf8'
  )
  for (let i = 0; i < 2; i++) {
    for (const sql of migration.split(';').filter((sql) => sql.trim()))
      await db.$executeRawUnsafe(sql)
  }
  expect((await row(id)).languageStats).toEqual({ text: 1 })
  expect((await row(pasteId)).languageStats).toEqual(stats)
  await owner(() =>
    commitPasteRevisionAction({ pasteId, files: files.slice(1) })
  )
  expect((await row(pasteId)).languageStats).toEqual({ json: 1, typescript: 1 })
  await owner(() => revertPasteRevisionAction({ pasteId, targetVersion: 1 }))
  expect((await row(pasteId)).languageStats).toEqual(stats)
  // Raw Better Auth sign-up bypasses the app's explicit password marker.
  expect((await owner(() => getDashboard()))?.credentials.password).toBe(false)
  await db.user.update({
    where: { id: userId },
    data: { extraFields: { hasPassword: true } }
  })
  const weather = { enabled: true, cityId: 'cn-shanghai' }
  expect(await owner(() => saveWeather(weather))).toBe(true)
  expect(
    (
      await db.user.findUniqueOrThrow({
        where: { id: userId },
        select: { extraFields: true }
      })
    ).extraFields
  ).toEqual({ hasPassword: true, weather })
  const slot = dailyKey(cityById(weather.cityId)!, 'test', Date.now())
  try {
    const claims = await Promise.all(
      Array.from({ length: 4 }, () => postgresStore.claim(slot))
    )
    expect(claims.filter(Boolean)).toHaveLength(1)
    const day = { text: '晴', code: '100' }
    const forecast = {
      high: 14,
      low: 6,
      day,
      night: day,
      expiresAt: Date.now() + 60000
    }
    await postgresStore.publish(slot, forecast)
    const [stored] = await db.$queryRaw<{ ms: bigint }[]>`
      SELECT (extract(epoch FROM expires_at) * 1000)::bigint AS ms
      FROM weather_daily_cache WHERE city_id=${slot.cityId}`
    expect(Number(stored.ms)).toBe(forecast.expiresAt)
    expect(await postgresStore.read(slot)).toEqual(forecast)
    expect(await postgresStore.read({ ...slot, key: 'next' })).toBeNull()
    await db.$executeRaw`INSERT INTO weather_monthly_usage(month,requests)
      VALUES (to_char(now() AT TIME ZONE 'Asia/Shanghai','YYYY-MM'),44999)`
    const reservations = await Promise.all(
      Array.from({ length: 4 }, () => postgresStore.reserveRequest())
    )
    expect(reservations.filter(Boolean)).toHaveLength(1)
  } finally {
    await db.weatherDailyCache.deleteMany({ where: { cityId: slot.cityId } })
    await db.weatherMonthlyUsage.deleteMany()
  }
  const data = await owner(() => getDashboard())
  expect(data).toMatchObject({
    simple: 1,
    gists: 1,
    soon: 1,
    credentials: {
      password: true,
      total: 1,
      weather: { userId, preference: weather }
    },
    languages: [
      { lang: 'typescript', count: 2 },
      { lang: 'json', count: 1 },
      { lang: 'text', count: 1 }
    ]
  })
  expect(data?.recent.find((item) => item.id === pasteId)).toMatchObject({
    files: 3,
    version: 3
  })
  expect(data?.recent[0]).not.toHaveProperty('content')
  expect((await owner(() => getDashboard(1)))?.recent.map((p) => p.id)).toEqual(
    [id]
  )
  expect((await other(() => getDashboard()))?.recent).toEqual([])
  await owner(() => upgradePasteToGistAction({ pasteId: id }))
  expect(await row(id)).toMatchObject({ type: 2, languageStats: { text: 1 } })
  const before = (await row(id)).expiredAt!
  const input = { id, expires: before.toISOString(), period: '7' as const }
  vi.mocked(revalidateTag).mockClear()
  vi.mocked(revalidatePath).mockClear()
  expect((await other(() => renewPasteAction(input))).serverError?.code).toBe(
    'NOT_FOUND'
  )
  expect(revalidateTag).not.toHaveBeenCalled()
  expect((await owner(() => renewPasteAction(input))).data).toEqual({ id })
  expect(revalidatePath).toHaveBeenCalledWith('/dashboard')
  expect(revalidatePath).toHaveBeenCalledWith('/dashboard/snippets')
  expect(revalidateTag).toHaveBeenCalledWith('paste-' + id, { expire: 0 })
  expect((await owner(() => renewPasteAction(input))).serverError?.code).toBe(
    'NOT_FOUND'
  )
  const week = (await row(id)).expiredAt!
  expect(+week - +before).toBe(7 * 86400000)
  await owner(() =>
    renewPasteAction({ id, expires: week.toISOString(), period: '30' })
  )
  const month = (await row(id)).expiredAt!
  expect(+month - +week).toBe(30 * 86400000)
  await owner(() =>
    renewPasteAction({ id, expires: month.toISOString(), period: 'forever' })
  )
  expect((await row(id)).expiredAt).toBeNull()
  const old = new Date(0)
  await db.paste.update({ where: { id }, data: { expiredAt: old } })
  expect(
    (
      await owner(() =>
        renewPasteAction({ ...input, expires: old.toISOString() })
      )
    ).serverError?.code
  ).toBe('NOT_FOUND')
  await db.paste.update({
    where: { id },
    data: { expiredAt: before, deletedAt: new Date() }
  })
  expect((await owner(() => renewPasteAction(input))).serverError?.code).toBe(
    'NOT_FOUND'
  )
  await db.comment.createMany({
    data: [
      {},
      { resolvedAt: new Date() },
      { hiddenAt: new Date() },
      { deletedAt: new Date() },
      { lineStart: null, lineEnd: null }
    ].map((fields) => ({
      userId,
      pasteId,
      content: 'review',
      lineStart: 3,
      lineEnd: 4,
      targetRevision: 3,
      targetFilename: 'file0',
      ...fields
    }))
  })
  expect(await owner(() => getDashboard())).toMatchObject({
    pending: 1,
    gists: 1,
    soon: 0
  })
  expect((await owner(() => getActivity('open')))?.items).toHaveLength(1)
  expect((await other(() => getActivity('open')))?.items).toHaveLength(0)
  await db.paste.deleteMany({ where: { id: { in: [id, pasteId] } } })
}
