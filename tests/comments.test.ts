import { readFileSync } from 'node:fs'
import { describe, it, expect, vi } from 'vitest'
import { commentId, createInput } from '@/libs/comments/validation'
import {
  findAnchorFile,
  mentionToken,
  publicName
} from '@/libs/comments/shared'
import { analyzeComment, renderComment } from '@/libs/comments/markdown'
import { recipients, reconcile } from '@/libs/comments/reconcile'
import {
  limitCandidates,
  participants,
  analyzeForWrite
} from '@/libs/comments/participants'
import { visibleNotifications } from '@/libs/dal/notifications'
import type { Comment, Prisma } from '@/generated/prisma/client'

vi.mock('server-only', () => ({}))
vi.mock('@/libs/prisma/client', () => ({ default: {} }))
vi.mock('@/libs/dal/auth', () => ({}))

describe('Comment contracts', () => {
  it('accepts only positive canonical PostgreSQL bigint strings', () => {
    for (const id of [
      0,
      1,
      1n,
      '1.0',
      '0',
      '01',
      '-1',
      '9223372036854775808',
      '10000000000000000000'
    ])
      expect(commentId.safeParse(id).success).toBe(false)
    expect(commentId.parse('9223372036854775807')).toBe('9223372036854775807')
    expect(
      createInput.safeParse({
        pasteId: 'p',
        clientMutationId: crypto.randomUUID(),
        content: 'a',
        mentionedUserIds: Array(11).fill('u')
      }).success
    ).toBe(false)
  })
  it('preserves broadcasts and scopes both foreign keys to their paste', () => {
    const sql = readFileSync(
      'prisma/postgresql/migrations/20261229080000_comments_and_notifications/migration.sql',
      'utf8'
    )
    expect(sql).not.toMatch(/DROP|ALTER TABLE "notifications"/)
    for (const field of ['parent_id', 'comment_id'])
      expect(sql).toContain(
        'FOREIGN KEY ("' +
          field +
          '", "paste_id") REFERENCES "comments"("id", "paste_id")'
      )
  })
  it('matches renamed files by ID, never by a recycled filename', () => {
    const files = [
      { fileId: 'x', filename: 'new.ts', syntax: 'ts' },
      { fileId: 'y', filename: 'old.ts', syntax: 'ts' }
    ]
    const anchor = {
      targetFileId: 'x',
      targetFilename: 'old.ts',
      targetRevision: 1
    }
    expect(findAnchorFile(anchor, files, 2)).toBe(files[0])
    expect(findAnchorFile(anchor, files.slice(1), 2)).toBeUndefined()
    expect(
      findAnchorFile({ ...anchor, targetFileId: null }, files, 2)
    ).toBeUndefined()
  })
  it('only resolves public participant handles and limits by both user and IP', () => {
    expect(publicName({ id: 'abcdef', name: 'hidden@example.org' })).toBe(
      'User-cdef'
    )
    expect(mentionToken('Alice Chen', 'abc1234')).toBe('@Alice-Chen#1234')
    expect(participants('p', 'owner')).toMatchObject({
      deletedAt: null,
      isSuspend: false,
      OR: [
        { id: 'owner' },
        {
          comments: {
            some: { pasteId: 'p', deletedAt: null, paste: { deletedAt: null } }
          }
        }
      ]
    })
    for (let i = 0; i < 30; i++) limitCandidates('a', '1', 100)
    expect(() => limitCandidates('b', '1', 101)).toThrow()
    expect(() => limitCandidates('a', '2', 101)).toThrow()
    expect(() => limitCandidates('a', '1', 60100)).not.toThrow()
  })
})

describe('Markdown policy', () => {
  it('ignores quoted, linked and code mentions and rejects forged recipients', async () => {
    const content = [
      '@阿明#abcd **@Alice#1234**',
      '',
      '> @Bob#0000',
      '',
      '`@Bob#0000` [@Bob#0000](https://example.org)',
      '',
      '~~~ts',
      '@Bob#0000',
      '~~~'
    ].join('\n')
    expect([...analyzeComment(content).tokens]).toEqual([
      '@阿明#abcd',
      '@Alice#1234'
    ])
    const findMany = vi.fn().mockResolvedValue([
      { id: 'u1234', name: 'Alice' },
      { id: 'u0000', name: 'Bob' }
    ])
    expect(
      (
        await analyzeForWrite(
          { user: { findMany } } as unknown as Prisma.TransactionClient,
          {
            content,
            pasteId: 'p',
            mentionedUserIds: ['u0000', 'u1234', 'stranger']
          },
          null
        )
      ).mentions
    ).toEqual(['u1234'])
    expect(renderComment(content).match(/mention-chip/g)).toHaveLength(2)
  })
  it('keeps GFM and safe links, suppressing HTML, images and unsafe URLs', () => {
    const html = renderComment(
      [
        '<script>alert(1)</script>',
        '',
        '<img src="x" onerror="alert(1)">',
        '',
        '[bad](javascript:alert) [rel](//host) ![pic](https://host/t) [mail](mailto:x@y.net)',
        '',
        '- [x] ~~done~~ :rocket:',
        '',
        '|a|b|',
        '|-|-|',
        '|1|2|'
      ].join('\n')
    )
    expect(html).not.toMatch(
      /<script|<img|onerror|href="javascript|href="\/\//i
    )
    for (const s of [
      '<table>',
      '<del>done</del>',
      '🚀',
      'disabled',
      'type="checkbox"',
      'href="https://host/t"',
      'href="mailto:x@y.net"',
      'rel="ugc nofollow noopener noreferrer"'
    ])
      expect(html).toContain(s)
  })
})

describe('Inbox', () => {
  it('prioritizes reply, then mention, then snippet and excludes self', () => {
    expect([
      ...recipients('actor', 'owner', ['actor', 'owner', 'bob'], 'bob')
    ]).toEqual([
      ['owner', 'MENTION_IN_COMMENT'],
      ['bob', 'REPLY_TO_COMMENT']
    ])
    expect(recipients('me', 'me', ['me'], 'me').size).toBe(0)
  })
  it('filters on live paste and comment for the recipient', () => {
    expect(visibleNotifications('me')).toMatchObject({
      recipientId: 'me',
      paste: {
        deletedAt: null,
        OR: [{ expiredAt: null }, { expiredAt: { gt: expect.any(Date) } }]
      },
      comment: { deletedAt: null }
    })
  })
  it('retracts obsolete targets and preserves existing read timestamps', async () => {
    const notification = { deleteMany: vi.fn(), upsert: vi.fn() }
    await reconcile(
      { notification } as unknown as Prisma.TransactionClient,
      {
        id: 45n,
        pasteId: 'p',
        userId: 'a',
        mentions: ['b'],
        replyToUserId: null
      } as Comment,
      null,
      'new'
    )
    expect(notification.deleteMany).toHaveBeenCalledWith({
      where: { pasteId: 'p', commentId: 45n, recipientId: { notIn: ['b'] } }
    })
    expect(notification.upsert.mock.calls[0][0].update).toEqual({
      type: 'MENTION_IN_COMMENT',
      excerpt: 'new'
    })
  })
})
