import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { expect, vi } from 'vitest'
import { getRevisionDiffTokensAction } from '@/actions/paste'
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
    await db.paste.update({ where: { id: pasteId }, data: { content: [file] } })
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
}
