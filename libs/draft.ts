export const DRAFT_STORAGE_KEY = 'pesto:draft:v1'
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours
export const DRAFT_DEBOUNCE_MS = 300

export type WorkbenchMode = 'quick' | 'gist'

export type SnippetDraftInput = {
  mode: WorkbenchMode
  poster: string
  title: string
  description: string
  syntax: string
  expiration: number
  commitMessage: string
  content: string
}

export type SnippetDraftPayload = SnippetDraftInput & {
  v: 1
  savedAt: number
  expiresAt: number
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function hasMeaningfulDraft(draft: Partial<SnippetDraftInput>): boolean {
  return Boolean(
    draft.content?.trim() ||
    draft.title?.trim() ||
    draft.description?.trim() ||
    draft.commitMessage?.trim()
  )
}

export function readDraft(
  now: number = Date.now()
): SnippetDraftPayload | null {
  const storage = getStorage()
  if (!storage) return null

  try {
    const raw = storage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') {
      storage.removeItem(DRAFT_STORAGE_KEY)
      return null
    }

    const record = parsed as Partial<SnippetDraftPayload>
    if (
      record.v !== 1 ||
      typeof record.expiresAt !== 'number' ||
      typeof record.savedAt !== 'number' ||
      now > record.expiresAt
    ) {
      storage.removeItem(DRAFT_STORAGE_KEY)
      return null
    }

    return {
      v: 1,
      savedAt: record.savedAt,
      expiresAt: record.expiresAt,
      mode: record.mode === 'gist' ? 'gist' : 'quick',
      poster: typeof record.poster === 'string' ? record.poster : '',
      title: typeof record.title === 'string' ? record.title : '',
      description:
        typeof record.description === 'string' ? record.description : '',
      syntax: typeof record.syntax === 'string' ? record.syntax : 'text',
      expiration:
        typeof record.expiration === 'number' &&
        Number.isFinite(record.expiration)
          ? record.expiration
          : 1800,
      commitMessage:
        typeof record.commitMessage === 'string' ? record.commitMessage : '',
      content: typeof record.content === 'string' ? record.content : ''
    }
  } catch {
    try {
      storage.removeItem(DRAFT_STORAGE_KEY)
    } catch {
      // ignore storage cleanup errors
    }
    return null
  }
}

export function writeDraft(
  draft: SnippetDraftInput,
  now: number = Date.now()
): SnippetDraftPayload | null {
  const storage = getStorage()
  if (!storage) return null

  const payload: SnippetDraftPayload = {
    v: 1,
    savedAt: now,
    expiresAt: now + DRAFT_TTL_MS,
    mode: draft.mode === 'gist' ? 'gist' : 'quick',
    poster: draft.poster,
    title: draft.title,
    description: draft.description,
    syntax: draft.syntax,
    expiration: draft.expiration,
    commitMessage: draft.commitMessage,
    content: draft.content
  }

  try {
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload))
    return payload
  } catch {
    return null
  }
}

export function clearDraft(): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.removeItem(DRAFT_STORAGE_KEY)
  } catch {
    // ignore storage removal errors
  }
}

export function formatDraftTime(timestamp: number): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  return [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
