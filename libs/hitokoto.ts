export const DEFAULT_HITOKOTO_API_URL = 'https://v1.hitokoto.cn'
export const HITOKOTO_TIMEOUT_MS = 2500

const DISABLED_VALUES = new Set(['', 'false', 'off', 'none', '0', 'disabled'])

export type HitokotoQuote = {
  text: string
  from?: string
  fromWho?: string
}

type EnvRecord = Partial<Record<string, string | undefined>>

function normalizeApiUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (DISABLED_VALUES.has(trimmed.toLowerCase())) {
    return null
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed
    }
    return null
  } catch {
    return null
  }
}

export function resolveHitokotoApiUrl(
  envSource: EnvRecord = process.env
): string | null {
  if (envSource.HITOKOTO_API_URL !== undefined) {
    return normalizeApiUrl(envSource.HITOKOTO_API_URL)
  }
  if (envSource.NEXT_PUBLIC_HITOKOTO_API_URL !== undefined) {
    return normalizeApiUrl(envSource.NEXT_PUBLIC_HITOKOTO_API_URL)
  }
  return DEFAULT_HITOKOTO_API_URL
}

function readNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export function parseHitokotoPayload(payload: unknown): HitokotoQuote | null {
  if (typeof payload === 'string') {
    const text = readNonEmptyString(payload)
    return text ? { text } : null
  }
  if (!payload || typeof payload !== 'object') {
    return null
  }
  const record = payload as Record<string, unknown>
  const text =
    readNonEmptyString(record.hitokoto) ??
    readNonEmptyString(record.text) ??
    readNonEmptyString(record.content)
  if (!text) {
    return null
  }
  const from = readNonEmptyString(record.from)
  const fromWho =
    readNonEmptyString(record.from_who) ??
    readNonEmptyString(record.fromWho) ??
    readNonEmptyString(record.author)
  return {
    text,
    ...(from ? { from } : {}),
    ...(fromWho ? { fromWho } : {})
  }
}

export function formatHitokotoAttribution(
  quote: HitokotoQuote,
  locale: string
): string | null {
  const isZh = locale.toLowerCase().startsWith('zh')
  if (quote.from) {
    return isZh ? `——《${quote.from}》` : `— ${quote.from}`
  }
  if (quote.fromWho) {
    return isZh ? `—— ${quote.fromWho}` : `— ${quote.fromWho}`
  }
  return null
}

export async function fetchHitokoto(
  apiUrl: string,
  options?: {
    signal?: AbortSignal
    timeoutMs?: number
    fetcher?: typeof fetch
  }
): Promise<HitokotoQuote | null> {
  const timeoutMs = options?.timeoutMs ?? HITOKOTO_TIMEOUT_MS
  const fetcher = options?.fetcher ?? fetch
  const controller = new AbortController()
  const externalSignal = options?.signal

  const onExternalAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) {
      return null
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true })
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetcher(apiUrl, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json, text/plain'
      }
    })
    if (!response.ok) {
      return null
    }
    const contentType = response.headers?.get?.('content-type') ?? ''
    if (contentType.toLowerCase().includes('text/plain')) {
      return parseHitokotoPayload(await response.text())
    }
    const rawText = await response.text()
    try {
      return parseHitokotoPayload(JSON.parse(rawText))
    } catch {
      return parseHitokotoPayload(rawText)
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    externalSignal?.removeEventListener('abort', onExternalAbort)
  }
}
