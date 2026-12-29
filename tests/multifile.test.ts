import { computeMultiFileDiff } from '@/libs/diff'
import { GistFilesSchema, CreateGistFormSchema } from '@/libs/validation/paste'
import { describe, it, expect } from 'vitest'

const file = (id: string, filename = id + '.ts', content = 'old') => ({
  id,
  filename,
  content,
  syntax: 'typescript'
})
describe('multi-file validation', () => {
  it.each([
    '',
    '..',
    '.',
    'a/b',
    'a\\b',
    'file\x00',
    'x\n',
    ' a',
    'a ',
    'a'.repeat(121)
  ])('rejects unsafe filename %j', (name) => {
    expect(GistFilesSchema.safeParse([file('a', name)]).success).toBe(false)
  })
  it('bounds files, file size, and total independently, with unique ids and names', () => {
    const files = Array.from({ length: 10 }, (_, i) => file(String(i)))
    const large = files
      .slice(0, 4)
      .map((f) => ({ ...f, content: 'a'.repeat(65535) }))
    expect(GistFilesSchema.safeParse(files).success).toBe(true)
    expect(
      GistFilesSchema.safeParse([...large, file('z', '中文.md', '1234')])
        .success
    ).toBe(true)
    for (const invalid of [
      [],
      [...files, file('x')],
      [file('x', 'a', 'a'.repeat(65536))],
      [...large, file('z', 'x', '12345')],
      [file('x'), file('x', 'y')],
      [file('x'), file('y', 'X.TS')]
    ]) {
      expect(
        CreateGistFormSchema.safeParse({
          files: invalid,
          syntax: 'text',
          content: 'legacy'
        }).success
      ).toBe(false)
    }
  })
})
it('matches stable IDs across swaps and edits, using exact legacy names only without IDs', () => {
  const legacy = { filename: 'old', content: 'one', syntax: 'text' }
  const diff = computeMultiFileDiff(
    [file('a'), file('b'), file('c'), file('d'), legacy],
    [
      file('b', 'a.ts', 'rewritten'),
      file('a', 'b.ts'),
      file('c'),
      file('e', 'd.ts'),
      { ...legacy, id: 'new', content: 'two' }
    ]
  )
  expect(diff.entries.map((e) => e.status)).toEqual([
    'renamed',
    'renamed',
    'unchanged',
    'added',
    'modified',
    'deleted'
  ])
  expect(diff.entries[0].oldFilename).toBe('b.ts')
  expect(diff.totalAdded).toBe(3)
  expect(diff.totalRemoved).toBe(3)
  expect(
    computeMultiFileDiff(
      [legacy],
      [{ ...legacy, filename: 'OLD' }]
    ).entries.map((e) => e.status)
  ).toEqual(['added', 'deleted'])
})
