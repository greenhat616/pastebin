import { expect, it } from 'vitest'
import { mapLines, lineThreads, lineLabel } from '@/libs/comments/lines'
import type { CommentItem } from '@/libs/comments/types'

it('maps only contiguous surviving lines and handles CRLF and reverse moves', () => {
  const before = 'first\r\na\r\nb\r\nc\r\nlast'
  const range = { lineStart: 2, lineEnd: 4 }
  expect(lineLabel(range)).toBe('L2–L4')
  expect(mapLines(before, 'a\nb\nc\nlast')(range)).toEqual({
    lineStart: 1,
    lineEnd: 3
  })
  for (const after of [
    'first\na\nc\nlast',
    'first\na\nx\nb\nc\nlast',
    'first\na\nx\nc\nlast',
    ''
  ]) {
    expect(mapLines(before, after)(range)).toBeUndefined()
  }
})
it('groups replies at renamed files, retaining original positions and snapshots for missing files and revisions', () => {
  const old = {
    id: 'a',
    filename: 'old.ts',
    syntax: 'ts',
    content: 'first\nsecond'
  }
  const head = { ...old, filename: 'new.ts', content: 'header\n' + old.content }
  const item = {
    id: '1',
    targetFileId: 'a',
    targetRevision: 1,
    targetFilename: old.filename,
    lineStart: 2,
    lineEnd: 2,
    anchorSnippet: 'second'
  } as CommentItem
  const reply = { ...item, id: '2', parentId: '1' }
  const history = [{ version: 1, files: [old] }]
  const threads = lineThreads([item, reply], [head], 2, history)
  expect(threads.size).toBe(1)
  expect(threads.get('1')).toMatchObject({
    current: { lineStart: 3, lineEnd: 3 },
    file: head,
    root: item,
    replies: [reply],
    original: { lineStart: 2, lineEnd: 2 }
  })
  expect(lineThreads([item], [head], 2, []).get('1')?.current).toBeUndefined()
  const orphan = lineThreads(
    [reply],
    [{ ...old, id: 'replacement' }],
    2,
    history
  ).get('1')
  expect(orphan?.file).toBeUndefined()
  expect(orphan?.snippet).toBe('second')
  expect(orphan?.replies).toEqual([reply])
})
