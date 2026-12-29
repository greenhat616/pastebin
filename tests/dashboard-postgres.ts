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
  const simple = await owner(() => submitPasteNormalAction(base))
  const gist = await owner(() =>
    createGistAction({ files, expiration: -1, redirect: false })
  )
  const id = simple.data!.id
  const pasteId = gist.data!.id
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
  const data = await owner(() => getDashboard())
  expect(data).toMatchObject({
    simple: 1,
    gists: 1,
    soon: 1,
    credentials: { password: true, total: 1 },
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
