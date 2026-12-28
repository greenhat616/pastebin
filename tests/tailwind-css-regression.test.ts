import tailwindcss from '@tailwindcss/postcss'
import fs from 'node:fs'
import path from 'node:path'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

describe('Tailwind CSS v4 + Chakra UI v3 build CSS regression checks', () => {
  const repoRoot = process.cwd()
  const globalCssPath = path.join(repoRoot, 'styles/global.css')

  it('declares Chakra reset/tokens/recipes layers before Tailwind utilities and compiles Zinc + Teal tokens', async () => {
    const rawCss = fs.readFileSync(globalCssPath, 'utf8')
    const result = await postcss([tailwindcss()]).process(rawCss, {
      from: globalCssPath
    })
    const compiled = result.css

    // Cascade layer order regression guard:
    // Chakra UI v3 emits `@layer reset, base, tokens, recipes;`.
    // `reset` and `recipes` MUST be declared before `utilities` so Chakra's
    // `* { margin: 0; padding: 0; }` never overrides Tailwind utility classes.
    const layerDeclMatch = compiled.match(
      /@layer\s+reset\s*,\s*theme\s*,\s*base\s*,\s*tokens\s*,\s*recipes\s*,\s*components\s*,\s*utilities\s*;/
    )
    expect(layerDeclMatch).not.toBeNull()

    // Core layout, spacing, surface, and typography utilities actually emitted
    const requiredSelectors = [
      '.mx-auto',
      '.max-w-7xl',
      '.max-w-4xl',
      '.px-4',
      '.py-8',
      '.rounded-xl',
      '.border-border',
      '.bg-card',
      '.bg-background',
      '.text-foreground',
      '.text-muted-foreground',
      '.grid-cols-1',
      '.hidden',
      '.font-code'
    ]
    for (const selector of requiredSelectors) {
      expect(compiled).toContain(selector)
    }

    // Theme design tokens present for both light (:root) and dark (.dark)
    expect(compiled).toContain('--background:')
    expect(compiled).toContain('--card:')
    expect(compiled).toContain('--foreground:')
    expect(compiled).toContain('--primary:')
    expect(compiled).toContain('--border:')
    expect(compiled).toContain('.dark')

    // Chakra UI v3 Zinc + Teal tokens (light & dark)
    expect(rawCss).toContain('--background: 0 0% 100%;')
    expect(rawCss).toContain('--primary: 175 84% 32%;')
    expect(rawCss).toContain('--background: 240 10% 3.9%;')
    expect(rawCss).toContain('--card: 240 5.9% 7%;')
    expect(rawCss).toContain('--primary: 173 80% 40%;')

    // Guard against legacy deep-blue-gray / blue primary regressions
    expect(rawCss).not.toContain('224 45% 6%')
    expect(rawCss).not.toContain('217.2 91.2% 56%')

    // Guard against self-referential circular `--font-sans: var(--font-sans)`
    expect(compiled).not.toMatch(/--font-sans:\s*var\(--font-sans\)/)
    expect(compiled).not.toMatch(/--font-heading:\s*var\(--font-heading\)/)
  })

  it('does not contain hardcoded dummy placeholder announcement copy', () => {
    const announcementSrc = fs.readFileSync(
      path.join(
        repoRoot,
        'app/[locale]/(app)/_components/home/Announcement.tsx'
      ),
      'utf8'
    )
    expect(announcementSrc).not.toContain('Your application has been received')
    expect(announcementSrc).not.toContain('respond within the next 48 hours')
  })
})
