export const DEFAULT_BLOG_URL = 'https://i.a632079.me'
export const PESTO_GITHUB_URL = 'https://github.com/greenhat616/pesto'
export const PESTO_ISSUES_URL = 'https://github.com/greenhat616/pesto/issues'

export const PESTO_TECH_STACK = [
  'Next.js',
  'React',
  'Chakra UI',
  'Shiki',
  'Prisma',
  'Better Auth',
  'TypeScript'
] as const

type EnvRecord = Partial<Record<string, string | undefined>>

function normalizeHttpUrl(raw: string | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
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

export function resolveBlogUrl(envSource: EnvRecord = process.env): string {
  return (
    normalizeHttpUrl(envSource.BLOG_URL) ??
    normalizeHttpUrl(envSource.NEXT_PUBLIC_BLOG_URL) ??
    DEFAULT_BLOG_URL
  )
}
