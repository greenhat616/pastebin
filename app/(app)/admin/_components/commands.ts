import * as actions from '@/actions/admin/governance'
import { Role } from '@/enums/user'
import type { Detail } from '@/libs/dal/admin/detail'
import type messages from '@/messages/en.json'

export type Operation = keyof typeof messages.admin.edit.label
export type NoticeFields = {
  title: string
  content: string
  pinned: boolean
  start: string
  end: string
}
export const blank: NoticeFields = {
  title: '',
  content: '',
  pinned: false,
  start: '',
  end: ''
}
export function localTime(iso: string | null) {
  return iso
    ? new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 16)
    : ''
}
function utc(value: string) {
  return value ? new Date(value + '+08:00').toISOString() : null
}

export function available(row: Detail | null): Operation[] {
  if (!row) return ['save']
  switch (row.area) {
    case 'users':
      if (row.self) return []
      return [
        ...(row.suspended && row.role !== Role.Admin
          ? []
          : [
              row.role === Role.Admin
                ? ('demote' as const)
                : ('promote' as const)
            ]),
        row.suspended ? 'resume' : 'suspend'
      ]
    case 'pastes':
      return row.expired
        ? []
        : row.removed
          ? ['restore']
          : row.deleted
            ? []
            : ['remove']
    case 'comments':
      return row.deleted
        ? row.root && row.hidden
          ? ['unhide']
          : []
        : [row.hidden ? 'unhide' : 'hide', 'erase']
    case 'announcements':
      return row.startsAt &&
        (!row.endsAt || Date.parse(row.endsAt) > Date.now())
        ? ['update', 'publish', 'stop', 'discard']
        : ['update', 'publish', 'discard']
  }
}

export async function submit(
  row: Detail | null,
  op: Operation,
  fields: NoticeFields,
  reason: string,
  requestId: string
) {
  const audit = { reason, requestId }
  if (row?.area === 'users') {
    const target = {
      ...audit,
      targetId: row.id,
      expectedUpdatedAt: row.updatedAt,
      expectedRole: row.role,
      expectedSuspended: row.suspended
    }
    if (op === 'promote' || op === 'demote')
      return actions.setUserRole({
        ...target,
        role: op === 'promote' ? Role.Admin : Role.User
      })
    return actions.setSuspended({ ...target, isSuspend: op === 'suspend' })
  }
  if (row?.area === 'pastes') {
    const target = {
      ...audit,
      targetId: row.id,
      expectedUpdatedAt: row.updatedAt
    }
    return op === 'remove'
      ? actions.removePaste(target)
      : actions.restorePaste(target)
  }
  if (row?.area === 'comments') {
    const target = {
      ...audit,
      targetId: row.id,
      pasteId: row.pasteId,
      expectedVersion: row.version
    }
    if (op === 'erase')
      return actions.deleteComment({ ...target, confirmErase: true })
    return op === 'hide'
      ? actions.hideComment(target)
      : actions.unhideComment(target)
  }
  const { title, content, pinned, start, end } = fields
  const text = { title, content, pinned }
  if (!row)
    return actions.saveAnnouncement({
      ...audit,
      ...text,
      targetId: null,
      expectedUpdatedAt: null
    })
  const target = {
    ...audit,
    targetId: row.id,
    expectedUpdatedAt: row.updatedAt
  }
  if (op === 'stop') return actions.stopAnnouncement(target)
  if (op === 'discard') return actions.deleteAnnouncement(target)
  if (op === 'publish')
    return actions.publishAnnouncement({
      ...target,
      ...text,
      startsAt: utc(start),
      endsAt: utc(end)
    })
  return actions.saveAnnouncement({ ...target, ...text })
}
