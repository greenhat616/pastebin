import { defaultFilename } from '@/libs/shiki/languages'
import { z } from 'zod'

export const DRAFT_STORAGE_KEY = 'pesto:draft:v2'
export const LEGACY_DRAFT_KEY = 'pesto:draft:v1'
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours
export const DRAFT_DEBOUNCE_MS = 300

export type WorkbenchMode = 'quick' | 'gist'

const fileSchema = z.object({
  id: z.string().min(1),
  filename: z.string(),
  syntax: z.string(),
  syntaxManual: z.boolean(),
  content: z.string()
})
export type DraftFile = z.infer<typeof fileSchema>

export function primaryFile(content = '', syntax = 'text'): DraftFile {
  return {
    id: 'main',
    filename: defaultFilename(syntax),
    syntax,
    syntaxManual: syntax !== 'text',
    content
  }
}

const metadata = z.object({
  mode: z.enum(['quick', 'gist']).catch('quick'),
  poster: z.string().catch(''),
  title: z.string().catch(''),
  description: z.string().catch(''),
  expiration: z.number().catch(1800),
  commitMessage: z.string().catch(''),
  savedAt: z.number(),
  expiresAt: z.number()
})
const draftSchema = metadata.extend({
  v: z.literal(2),
  files: z.array(fileSchema).min(1)
})
const legacySchema = metadata.extend({
  v: z.literal(1),
  syntax: z.string().catch('text'),
  content: z.string().catch('')
})
export type SnippetDraftPayload = z.infer<typeof draftSchema>
export type SnippetDraftInput = Omit<
  SnippetDraftPayload,
  'v' | 'savedAt' | 'expiresAt'
>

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
    (draft.files &&
      (draft.files.length > 1 ||
        draft.files.some(
          (f) =>
            f.content.length > 0 || f.filename !== defaultFilename(f.syntax)
        ))) ||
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

  for (const key of [DRAFT_STORAGE_KEY, LEGACY_DRAFT_KEY]) {
    try {
      const raw = storage.getItem(key)
      if (!raw) continue
      const parsed = (
        key === DRAFT_STORAGE_KEY ? draftSchema : legacySchema
      ).safeParse(JSON.parse(raw))
      if (!parsed.success || parsed.data.expiresAt <= now) {
        storage.removeItem(key)
        continue
      }
      if (parsed.data.v === 2) return parsed.data
      const { content, syntax, ...meta } = parsed.data
      const migrated: SnippetDraftPayload = {
        ...meta,
        v: 2,
        files: [primaryFile(content, syntax)]
      }
      persist(storage, migrated)
      return migrated
    } catch {
      try {
        storage.removeItem(key)
      } catch {
        return null
      }
    }
  }
  return null
}

function persist(storage: Storage, payload: SnippetDraftPayload) {
  try {
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload))
    storage.removeItem(LEGACY_DRAFT_KEY)
    return payload
  } catch {
    return null
  }
}

export function writeDraft(draft: SnippetDraftInput, now = Date.now()) {
  const storage = getStorage()
  if (!storage) return null
  return persist(storage, {
    ...draft,
    v: 2,
    savedAt: now,
    expiresAt: now + DRAFT_TTL_MS
  })
}

export function clearDraft(): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.removeItem(DRAFT_STORAGE_KEY)
    storage.removeItem(LEGACY_DRAFT_KEY)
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
