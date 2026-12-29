import { randomUUID } from 'node:crypto'
import { expect, vi } from 'vitest'
import { contentChallengeAction } from '@/actions/content-captcha'
import { createCommentAction, updateCommentAction } from '@/actions/comments'
import {
  submitPasteNormalAction,
  createGistAction,
  commitPasteRevisionAction,
  revertPasteRevisionAction,
  upgradePasteToGistAction
} from '@/actions/paste'
import {
  captchaSchema,
  mailSchema,
  contentAction
} from '@/libs/settings/schema'
import { clearLocalSiteSettingsCache } from '@/libs/dal/settings'
import { guestCookie } from '@/libs/captcha/subject'
import type { ContentTarget } from '@/libs/captcha/targets'
import db from '@/libs/prisma/client'

type Run = <T>(cookie: string, call: () => Promise<T>) => Promise<T>
export async function checkContentCaptcha(
  run: Run,
  admin: string,
  member: string,
  userId: string
) {
  const originals = await db.siteSetting.findMany({
    where: { key: { in: ['captcha', 'mail'] } }
  })
  const captcha = captchaSchema.parse(
    originals.find((row) => row.key === 'captcha')!.value
  )
  const mail = mailSchema.parse(
    originals.find((row) => row.key === 'mail')!.value
  )
  for (const action of [...contentAction.options, 'snippet_guest' as const])
    captcha.actions[action] = true
  const ids: string[] = []
  const guest = guestCookie + '=' + randomUUID()
  const write = {
    poster: 'Test',
    syntax: 'text',
    content: 'Example',
    expiration: 3600,
    redirect: false
  }
  const save = async () => {
    for (const [key, value] of Object.entries({ captcha, mail })) {
      await db.siteSetting.update({
        where: { key },
        data: { value, version: { increment: 1 } }
      })
    }
    clearLocalSiteSettingsCache()
  }
  let calls = 0
  let expected: Record<string, string> = {}
  let revoke = false
  vi.stubGlobal('fetch', async (url: string) => {
    if (!url.endsWith('/siteverify')) throw Error('Unexpected network request')
    calls++
    if (revoke) await verify(false)
    return Response.json({
      ...expected,
      success: true,
      hostname: 'example.org'
    })
  })
  const verify = (emailVerified: boolean) =>
    db.user.update({
      where: { id: userId },
      data: { emailVerified },
      select: { id: true }
    })
  const get = (cookie: string, target: ContentTarget) =>
    run(cookie, () => contentChallengeAction(target))
  const issue = async (
    cookie: string,
    target: ContentTarget,
    action: string
  ) => {
    const { data } = await get(cookie, target)
    if (!data?.required) throw new Error('Expected ' + action)
    expect(data.action).toBe(action)
    expected = { action, cdata: data.id }
    return { challengeId: data.id, token: randomUUID() }
  }
  const snippet = { kind: 'snippet' } as const
  const fromMember = <T>(call: () => Promise<T>) => run(member, call)
  try {
    await save()
    const anonymous = await issue(guest, snippet, 'snippet_guest')
    const stale = guest + '; better-auth.session_token=' + randomUUID()
    expect((await get(stale, snippet)).serverError?.code).toBe('UNAUTHORIZED')
    expect(
      (
        await run(stale, () =>
          submitPasteNormalAction({ ...write, captcha: anonymous })
        )
      ).serverError?.code
    ).toBe('UNAUTHORIZED')
    const spoof = {
      ...write,
      captcha: anonymous,
      action: 'snippet_guest',
      role: 100,
      passed: true
    }
    expect(
      (await fromMember(() => submitPasteNormalAction(spoof))).serverError?.code
    ).toBe('VALIDATION_FAILED')
    expect(calls).toBe(0)
    ids.push(
      (
        await run(guest, () =>
          submitPasteNormalAction({ ...write, captcha: anonymous })
        )
      ).data!.id
    )
    expect(calls).toBe(1)
    const proof = await issue(member, snippet, 'snippet_member')
    mail.verification = 'required_write'
    mail.requiredSince = new Date().toISOString()
    await save()
    expect(
      (await run(guest, () => submitPasteNormalAction(write))).serverError?.code
    ).toBe('UNAUTHORIZED')
    expect(
      (
        await fromMember(() =>
          submitPasteNormalAction({ ...write, captcha: proof })
        )
      ).serverError?.code
    ).toBe('FORBIDDEN')
    expect(calls).toBe(1)
    await verify(true)
    expect(
      (await fromMember(() => submitPasteNormalAction(write))).serverError?.code
    ).toBe('VALIDATION_FAILED')
    const changed = await issue(member, snippet, 'snippet_member')
    revoke = true
    expect(
      (
        await fromMember(() =>
          submitPasteNormalAction({ ...write, captcha: changed })
        )
      ).serverError?.code
    ).toBe('FORBIDDEN')
    revoke = false
    await verify(true)
    const current = await issue(member, snippet, 'snippet_member')
    const normal = (
      await fromMember(() =>
        submitPasteNormalAction({ ...write, captcha: current })
      )
    ).data!.id
    ids.push(normal)
    const upgrade = { pasteId: normal }
    expect(
      (await fromMember(() => upgradePasteToGistAction(upgrade))).serverError
        ?.code
    ).toBe('VALIDATION_FAILED')
    const upgradeProof = await issue(
      member,
      { kind: 'upgrade', ...upgrade },
      'gist_revision'
    )
    expect(
      (
        await fromMember(() =>
          upgradePasteToGistAction({ ...upgrade, captcha: upgradeProof })
        )
      ).data?.id
    ).toBe(normal)
    const gist = await issue(member, { kind: 'gist' }, 'gist_create')
    const pasteId = (
      await fromMember(() => createGistAction({ ...write, captcha: gist }))
    ).data!.id
    ids.push(pasteId)
    const commit = await issue(
      member,
      { kind: 'commit', pasteId },
      'gist_revision'
    )
    const revision = { ...write, pasteId, content: 'Revision', captcha: commit }
    expect(
      (await fromMember(() => commitPasteRevisionAction(revision))).data
        ?.version
    ).toBe(2)
    const rollback = await issue(
      member,
      { kind: 'revert', pasteId, targetVersion: 1 },
      'gist_revision'
    )
    expect(
      (
        await fromMember(() =>
          commitPasteRevisionAction({ ...revision, captcha: rollback })
        )
      ).serverError?.code
    ).toBe('VALIDATION_FAILED')
    expect(
      (
        await fromMember(() =>
          revertPasteRevisionAction({
            pasteId,
            targetVersion: 1,
            captcha: rollback
          })
        )
      ).data?.version
    ).toBe(3)

    // Exemptions apply only to the selected member actions. They cannot
    // authorize an anonymous request or bypass the email gate.
    captcha.exemptVerified = ['snippet_member']
    captcha.exemptAdmin = ['gist_create']
    mail.verification = 'optional'
    mail.requiredSince = null
    await save()
    const prior = calls
    expect((await get(member, snippet)).data).toEqual({ required: false })
    ids.push((await fromMember(() => submitPasteNormalAction(write))).data!.id)
    expect((await get(admin, { kind: 'gist' })).data).toEqual({
      required: false
    })
    ids.push((await run(admin, () => createGistAction(write))).data!.id)
    expect(
      (await run(guest, () => submitPasteNormalAction(write))).serverError?.code
    ).toBe('VALIDATION_FAILED')
    expect(
      (await fromMember(() => createGistAction(write))).serverError?.code
    ).toBe('VALIDATION_FAILED')
    expect(calls).toBe(prior)

    // Start a new quota window for the comment scenarios.
    await db.actionRateBucket.deleteMany({ where: { scope: 'captcha.issue' } })
    const top = { kind: 'comment', pasteId } as const
    const body = { pasteId, content: 'Hello', clientMutationId: randomUUID() }
    const root = await issue(member, top, 'comment_create')
    const created = await fromMember(() =>
      createCommentAction({ ...body, captcha: root })
    )
    const commentId = created.data!.id
    expect((await fromMember(() => createCommentAction(body))).data?.id).toBe(
      commentId
    )
    expect(
      (await run(admin, () => createCommentAction(body))).serverError?.code
    ).toBe('VALIDATION_FAILED')
    expect(calls).toBe(prior + 1)
    const reply = {
      ...body,
      clientMutationId: randomUUID(),
      replyToCommentId: commentId
    }
    const anotherTop = await issue(member, top, 'comment_create')
    expect(
      (
        await fromMember(() =>
          createCommentAction({ ...reply, captcha: anotherTop })
        )
      ).serverError?.code
    ).toBe('VALIDATION_FAILED')
    expect(
      (
        await fromMember(() =>
          createCommentAction({
            ...reply,
            replyToCommentId: '9999999999',
            captcha: anotherTop
          })
        )
      ).serverError?.code
    ).toBe('NOT_FOUND')
    expect(calls).toBe(prior + 1)
    const replyProof = await issue(
      member,
      { ...top, replyId: commentId },
      'comment_reply'
    )
    const replyId = (
      await fromMember(() =>
        createCommentAction({ ...reply, captcha: replyProof })
      )
    ).data!.id
    expect((await fromMember(() => createCommentAction(reply))).data?.id).toBe(
      replyId
    )
    const edit = { pasteId, commentId, content: 'Edited', expectedVersion: 1 }
    expect(
      (await fromMember(() => updateCommentAction(edit))).serverError?.code
    ).toBe('VALIDATION_FAILED')
    const editProof = await issue(
      member,
      { kind: 'edit', pasteId, commentId },
      'comment_edit'
    )
    expect(
      (
        await fromMember(() =>
          updateCommentAction({ ...edit, captcha: editProof })
        )
      ).data?.id
    ).toBe(commentId)
    expect(calls).toBe(prior + 3)
    expect(await db.comment.count({ where: { pasteId } })).toBe(2)
  } finally {
    vi.unstubAllGlobals()
    await verify(false)
    await db.paste.deleteMany({ where: { id: { in: ids } } })
    for (const row of originals) {
      await db.siteSetting.update({
        where: { key: row.key },
        data: {
          value: row.value!,
          version: row.version,
          updatedBy: row.updatedBy,
          updatedAt: row.updatedAt
        }
      })
    }
    await db.captchaChallenge.deleteMany()
    await db.actionRateBucket.deleteMany({ where: { scope: 'captcha.issue' } })
    clearLocalSiteSettingsCache()
  }
}
