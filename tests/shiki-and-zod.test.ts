import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { codeToHTML, codeToHTMLWithTransformers } from '@/libs/shiki'
import {
  CredentialsAuthTypeSchema,
  SignInWithPasswordSchema,
  SignUpWithPasswordSchema
} from '@/libs/validation/auth'
import { UserProfileSchema } from '@/libs/validation/user'

describe('Phase 1: Shiki 4 native codeToHtml & Zod 4 validation regressions', () => {
  it('renders TypeScript, plain text, escaped HTML, unknown language fallback, and highlighted lines with Shiki 4', async () => {
    const tsHtml = await codeToHTMLWithTransformers(
      'const msg = "<script>alert(1)</script>"\nconsole.log(msg)',
      { lang: 'typescript', highlightLines: ['2'] }
    )
    expect(tsHtml).toContain('language-typescript')
    expect(tsHtml).toMatch(/(?:&lt;|&#x3C;)script/)
    expect(tsHtml).not.toContain('<script>')
    expect(tsHtml).toContain('highlight')
    expect(tsHtml).toContain('token:')

    const plainHtml = await codeToHTML('hello <world>', { lang: 'text' })
    expect(plainHtml).toMatch(/(?:&lt;|&#x3C;)world/)
    expect(plainHtml).not.toContain('<world>')

    const fallbackHtml = await codeToHTML('plain fallback', {
      lang: 'unknown-language-id'
    })
    expect(fallbackHtml).toContain('plain fallback')
  })

  it('validates auth and user schemas cleanly with Zod 4', () => {
    expect(CredentialsAuthTypeSchema.safeParse(0).success).toBe(true)
    expect(CredentialsAuthTypeSchema.safeParse(99).success).toBe(false)

    expect(
      SignInWithPasswordSchema.safeParse({
        email: 'alice@example.com',
        password: 'secret'
      }).success
    ).toBe(true)
    expect(
      SignInWithPasswordSchema.safeParse({
        email: 'not-an-email',
        password: 'secret'
      }).success
    ).toBe(false)

    const mismatch = SignUpWithPasswordSchema.safeParse({
      email: 'alice@example.com',
      nickname: 'Alice',
      password: 'abc',
      password_confirmation: 'xyz'
    })
    expect(mismatch.success).toBe(false)

    expect(
      UserProfileSchema.safeParse({
        name: 'Alice',
        website: 'https://example.com'
      }).success
    ).toBe(true)
    expect(
      UserProfileSchema.safeParse({
        name: 'Alice',
        website: 'not-a-url'
      }).success
    ).toBe(false)
  })
})
