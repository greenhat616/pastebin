import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { expect, vi } from 'vitest'
import {
  getRevisionDiffTokensAction,
  commitPasteRevisionAction,
  createGistAction,
  revertPasteRevisionAction,
  submitPasteNormalAction,
  upgradePasteToGistAction,
  deletePasteAction
} from '@/actions/paste'
import { createCommentAction } from '@/actions/comments'
import { getVisibleRawPasteById, getVisiblePasteById } from '@/libs/dal/paste'
import { cleanupExpired } from '@/libs/services/tasks/cleanup-expired'
import { pgInline } from '@/libs/storage/envelope'
import { getPasteComments } from '@/libs/dal/comments'
import {
  getPasteRevisions,
  getUserVisibleSnippets,
  searchExtraFilenames
} from '@/libs/dal/paste'
import { lineThreads } from '@/libs/comments/lines'
import db from '@/libs/prisma/client'

// Called only inside the disposable local PostgreSQL + real session suite.
export async function checkStorage(
  userId: string,
  owner: <T>(fn: () => Promise<T>) => Promise<T>
) {
  const pasteId = randomUUID()
  const file = {
    id: 'stable',
    type: 2,
    filename: 'old.ts',
    syntax: 'text',
    content: 'first\nsecond'
  }
  const rest = ['two.ts', 'three.ts', 'literal_%.ts'].map((filename, i) => ({
    ...file,
    id: 'f' + i,
    filename,
    content: 'body' + i
  }))
  const head = [
    { ...file, filename: 'new.ts', content: 'header\n' + file.content },
    ...rest
  ]
  const initial = [file, ...rest]
  const comment = {
    pasteId,
    userId,
    content: 'review',
    targetRevision: 1,
    targetFilename: file.filename,
    targetFileId: file.id,
    lineStart: 2,
    lineEnd: 2
  }
  await db.paste.create({
    data: {
      id: pasteId,
      poster: 'storage',
      userId,
      type: 2,
      currentVersion: 3,
      content: head,
      revisions: {
        create: [
          { version: 1, shortHash: 'aaaaaa', content: initial },
          { version: 2, shortHash: 'bbbbbb', content: [file] },
          { version: 3, shortHash: 'cccccc', content: head }
        ]
      }
    }
  })
  const query = vi.spyOn(Client.prototype, 'query')
  const sql = () =>
    query.mock.calls.map((args) => {
      const command: unknown = args[0]
      return typeof command === 'string'
        ? command
        : (command as { text: string }).text
    })
  try {
    const headers = await getPasteRevisions(pasteId)
    expect(headers.map((h) => [h.version, h.fileCount])).toEqual([
      [3, 4],
      [2, 1],
      [1, 4]
    ])
    expect(headers[0]).not.toHaveProperty('files')
    expect(await owner(() => getUserVisibleSnippets(userId))).toContainEqual(
      expect.objectContaining({
        id: pasteId,
        fileCount: 4,
        filenames: ['new.ts', 'two.ts', 'three.ts']
      })
    )
    expect(await owner(() => searchExtraFilenames(userId, '_%.ts'))).toEqual([
      pasteId
    ])
    const reads = sql().filter((s) => /paste_revisions|filenames/.test(s))
    expect(reads.length).toBeGreaterThanOrEqual(3)
    expect(reads.join(' ')).not.toMatch(/\bcontent\b|SELECT\s+\*/i)
    const select = (version: number) =>
      owner(() =>
        getRevisionDiffTokensAction({
          pasteId,
          version,
          includeSnapshots: true
        })
      )
    expect((await select(2)).data?.snapshots).toEqual({
      before: initial,
      after: [file]
    })
    expect((await select(1)).data?.snapshots).toEqual({
      before: [],
      after: initial
    })
    expect((await select(4)).serverError?.code).toBe('NOT_FOUND')
    await db.comment.create({
      data: { ...comment, hiddenAt: new Date(), targetRevision: 2 }
    })
    query.mockClear()
    expect(await getPasteComments(pasteId, userId)).toEqual([])
    expect(sql().some((s) => s.includes('paste_revisions'))).toBe(false)
    await db.comment.createMany({
      data: [comment, { ...comment, resolvedAt: new Date() }]
    })
    query.mockClear()
    const items = (await getPasteComments(pasteId, userId))!
    expect(items).toHaveLength(2)
    expect(sql().filter((s) => s.includes('paste_revisions'))).toHaveLength(1)
    const threads = lineThreads(items, head, 3)
    expect(threads.size).toBe(2)
    for (const thread of threads.values()) {
      expect(thread.current).toEqual({ lineStart: 3, lineEnd: 3 })
      expect(thread.original).toEqual({ lineStart: 2, lineEnd: 2 })
    }
    expect(items.filter((c) => c.resolved)).toHaveLength(1)
    // Edit a legacy snapshot, keeping the older JSONB revisions readable.
    const next = await owner(() =>
      commitPasteRevisionAction({ pasteId, files: [file] })
    )
    expect(next.data?.version).toBe(4)
    expect((await select(4)).data?.snapshots).toEqual({
      before: head,
      after: [file]
    })
    expect(
      (await getPasteComments(pasteId, userId))?.[0].mappedLine?.lineStart
    ).toBe(2)
    expect(
      (
        await db.pasteRevision.findMany({
          where: { pasteId },
          orderBy: { version: 'asc' },
          select: { content: true }
        })
      ).map((r) => r.content === null)
    ).toEqual([false, false, false, true])
    expect(await owner(() => searchExtraFilenames(userId, '_%.ts'))).toEqual([])
    await db.paste.update({
      where: { id: pasteId },
      data: { expiredAt: new Date(0) }
    })
    expect(await getPasteRevisions(pasteId)).toEqual([])
    expect((await select(1)).serverError?.code).toBe('NOT_FOUND')
  } finally {
    query.mockRestore()
    await db.paste.deleteMany({ where: { id: pasteId } })
  }
  await checkCompact(owner)
}

async function checkCompact(owner: <T>(fn: () => Promise<T>) => Promise<T>) {
  const source = '\uFEFFconst value = "測試 😄"\r\n'.repeat(500)
  const base = {
    poster: 'storage',
    expiration: -1,
    syntax: 'text',
    redirect: false,
    content: source
  }
  const simple = await owner(() => submitPasteNormalAction(base))
  const id = simple.data!.id
  const row = (id: string) => db.paste.findUniqueOrThrow({ where: { id } })
  const raw = async (id: string, name?: string) =>
    (await getVisibleRawPasteById(id, name))?.content[0]?.content
  const snippet = await row(id)
  expect(snippet).toMatchObject({
    content: null,
    backend: 'pg-inline',
    codec: 'gzip',
    dictId: null,
    rawBytes: Buffer.byteLength(source)
  })
  expect(snippet.payload!.length).toBeLessThan(snippet.rawBytes! / 2)
  expect(await raw(id)).toBe(source)
  expect(
    (await owner(() => upgradePasteToGistAction({ pasteId: id }))).data
      ?.currentVersion
  ).toBe(1)
  expect(await row(id)).toMatchObject({
    payload: null,
    content: null,
    codec: null
  })
  expect(await raw(id)).toBe(source)

  const first = {
    filename: 'first.txt',
    id: 'a',
    syntax: 'text',
    content: 'one\ntwo'
  }
  const second = {
    filename: 'second.txt',
    id: 'b',
    syntax: 'text',
    content: source
  }
  const files = [first, second]
  const gist = await owner(() =>
    createGistAction({ files, redirect: false, expiration: -1 })
  )
  const pasteId = gist.data!.id
  const where = { pasteId }
  const blobs = () => db.contentBlob.findMany({ where })
  const list = () =>
    db.pasteRevisionFile.findMany({
      where,
      orderBy: [{ version: 'asc' }, { ordinal: 'asc' }]
    })
  expect(await row(pasteId)).toMatchObject({
    content: null,
    payload: null,
    filenames: ['first.txt', 'second.txt']
  })
  expect(await raw(pasteId, second.filename)).toBe(source)
  expect(
    (await getVisiblePasteById(pasteId))?.files.map((f) => f.content)
  ).toEqual([first.content, source])
  expect(await blobs()).toHaveLength(2)
  expect(await db.contentBlob.count({ where: { pasteId: id } })).toBe(1)
  const line = await owner(() =>
    createCommentAction({
      pasteId,
      content: 'line',
      clientMutationId: randomUUID(),
      targetFileId: 'a',
      targetRevision: 1,
      lineStart: 2,
      lineEnd: 2
    })
  )
  expect(line.data?.id).toBeTruthy()
  const encode = vi.spyOn(pgInline, 'encode')
  const changed = {
    ...first,
    content: 'zero\none\ntwo',
    filename: 'renamed.txt'
  }
  expect(
    (
      await owner(() =>
        commitPasteRevisionAction({ pasteId, files: [changed, second] })
      )
    ).data?.version
  ).toBe(2)
  expect(encode).toHaveBeenCalledExactlyOnceWith(changed.content)
  encode.mockClear()
  const manifest = await list()
  expect(manifest).toHaveLength(4)
  expect(manifest[1].sha256).toEqual(manifest[3].sha256)
  expect(manifest[0].sha256).not.toEqual(manifest[2].sha256)
  expect(await blobs()).toHaveLength(3)
  expect((await getPasteComments(pasteId))?.[0]).toMatchObject({
    anchorSnippet: 'two',
    mappedLine: { lineStart: 3, lineEnd: 3, revision: 2 }
  })
  const diff = await owner(() =>
    getRevisionDiffTokensAction({ pasteId, version: 2, includeSnapshots: true })
  )
  expect(diff.data?.snapshots?.after[0].content).toBe(changed.content)
  expect(diff.data?.snapshots?.before[0].content).toBe(first.content)
  expect(Object.keys(diff.data!.files)).toEqual(['id:a'])
  expect(
    (
      await owner(() =>
        revertPasteRevisionAction({ pasteId, targetVersion: 1 })
      )
    ).data?.version
  ).toBe(3)
  expect(await blobs()).toHaveLength(3)
  expect(encode).not.toHaveBeenCalled()
  encode.mockRestore()
  expect(await raw(pasteId)).toBe(first.content)
  expect(await list()).toHaveLength(6)
  expect(
    await db.pasteRevision.findMany({
      where,
      select: { content: true, fileCount: true }
    })
  ).toEqual(Array(3).fill({ content: null, fileCount: 2 }))
  const [size] = await db.$queryRaw<{ stored: number; raw: number }[]>`SELECT
    (SELECT sum(pg_column_size(b)) FROM content_blobs b WHERE b.paste_id=${pasteId})::int
    + sum(pg_column_size(f))::int AS stored, sum(b.raw_bytes)::int AS raw
    FROM paste_revision_files f JOIN content_blobs b USING(paste_id,sha256)
    WHERE f.paste_id=${pasteId}`
  expect(size.stored).toBeLessThan(size.raw / 2)
  await owner(() => deletePasteAction({ id: pasteId }))
  expect(await getVisiblePasteById(pasteId)).toBeNull()
  expect(await blobs()).toHaveLength(3)
  await db.paste.update({
    where: { id: pasteId },
    data: { expiredAt: new Date(0) }
  })
  expect(await cleanupExpired()).toMatchObject({ status: 'finish', deleted: 1 })
  expect(await blobs()).toHaveLength(0)
  expect(await list()).toHaveLength(0)
  expect(await db.pasteRevision.count({ where })).toBe(0)
  expect(await raw(id)).toBe(source)
  // Verify rollback of current, inline and historical files, including BOM
  // and original timestamps. The outer suite has already checked this URL.
  const inline = (await owner(() => submitPasteNormalAction(base))).data!.id
  const before = await row(inline)
  const restore = () =>
    promisify(execFile)(
      process.execPath,
      ['scripts/restore-paste-json.mjs', '--apply'],
      {
        env: {
          ...process.env,
          PG_DIRECT_URL: process.env.PG_URL,
          PASTE_STORAGE_LEGACY_WRITES: 'true'
        }
      }
    )
  await restore()
  expect(await row(inline)).toMatchObject({
    content: [{ content: source, filename: '', type: 1, syntax: 'text' }],
    payload: null,
    updatedAt: before.updatedAt
  })
  const restored = await db.pasteRevision.findFirstOrThrow({
    where: { pasteId: id }
  })
  expect((await row(id)).content).toEqual(restored.content)
  expect(await raw(id)).toBe(source)
  await restore()
  expect((await row(inline)).updatedAt).toEqual(before.updatedAt)
  await db.paste.delete({ where: { id: inline } })
  await db.paste.delete({ where: { id } })
  expect(await db.contentBlob.count({ where: { pasteId: id } })).toBe(0)
}
