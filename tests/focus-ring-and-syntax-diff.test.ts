import {
  buildDiffDecorations,
  computeInlineWordDiff,
  computeLineDiff,
  MAX_HIGHLIGHT_LINES,
  mergeTokensWithWordDiff
} from '@/libs/diff'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { tokenizeCodeLines } from '@/libs/shiki'

describe('Shiki continuous per-side tokenization & word-level diff', () => {
  it('tokenizes full code with dual themes (min-light + nord) preserving multi-line syntax context', async () => {
    const code = [
      '/* multi-line',
      '   block comment */',
      'const value = "hello"'
    ].join('\n')

    const lines = await tokenizeCodeLines(code, 'typescript')
    expect(lines).not.toBeNull()
    expect(lines).toHaveLength(3)

    // Line 1 & 2 should both share comment token color (continuous multi-line state)
    // and normalize min-light's faint #C2C3C5 comment color to readable #6E7781
    expect(lines![0][0].darkColor).toBeTruthy()
    expect(lines![0][0].lightColor).toBe('#6E7781')
    expect(lines![1][0].darkColor).toBe(lines![0][0].darkColor)
    expect(lines![1][0].lightColor).toBe('#6E7781')

    // Line 3 should have distinct keyword + string tokens with both light & dark colors
    const keyword = lines![2].find((t) => t.content === 'const')
    const str = lines![2].find((t) => t.content.includes('hello'))
    expect(keyword?.lightColor).toBeTruthy()
    expect(keyword?.darkColor).toBeTruthy()
    expect(str?.darkColor).toBeTruthy()
    expect(keyword?.darkColor).not.toBe(str?.darkColor)
  })

  it('gracefully falls back to null when file exceeds MAX_HIGHLIGHT_LINES (2,000)', async () => {
    const huge = Array.from(
      { length: MAX_HIGHLIGHT_LINES + 1 },
      (_, i) => `const line_${i} = ${i}`
    ).join('\n')

    const result = await tokenizeCodeLines(huge, 'typescript')
    expect(result).toBeNull()
  })

  it('computes accurate intraline word diffs and merges them cleanly with Shiki tokens', () => {
    const { oldSegments, newSegments } = computeInlineWordDiff(
      'const html = codeToHTML(entry.rawText)',
      'const html = codeToHTML(entry.newSyntax)'
    )

    expect(oldSegments.filter((s) => s.changed).map((s) => s.text)).toEqual([
      'rawText'
    ])
    expect(newSegments.filter((s) => s.changed).map((s) => s.text)).toEqual([
      'newSyntax'
    ])

    // Unrelated lines (>75% changed) suppress noisy full-line highlight
    const unrelated = computeInlineWordDiff(
      'function alpha(x: number) { return x + 1 }',
      'import { z } from "zod"'
    )
    expect(unrelated.oldSegments.some((s) => s.changed)).toBe(false)
    expect(unrelated.newSegments.some((s) => s.changed)).toBe(false)

    // Merge a Shiki token that spans across a word-diff boundary
    const merged = mergeTokensWithWordDiff(
      [
        {
          content: 'entry.rawText',
          lightColor: '#1976D2',
          darkColor: '#D8DEE9'
        }
      ],
      'entry.rawText',
      [
        { text: 'entry.', changed: false },
        { text: 'rawText', changed: true }
      ]
    )
    expect(merged).toEqual([
      {
        text: 'entry.',
        changed: false,
        lightColor: '#1976D2',
        darkColor: '#D8DEE9',
        fontStyle: undefined
      },
      {
        text: 'rawText',
        changed: true,
        lightColor: '#1976D2',
        darkColor: '#D8DEE9',
        fontStyle: undefined
      }
    ])
  })

  it('pairs del/add hunks for Split view and word-diff maps accurately', () => {
    const diff = computeLineDiff('a\nold1\nold2\nc', 'a\nnew1\nc\nextra')
    const { rowSegments, splitRows } = buildDiffDecorations(diff.rows)

    expect(splitRows).toHaveLength(5)
    expect(splitRows[0].left?.type).toBe('ctx')
    expect(splitRows[1].left?.text).toBe('old1')
    expect(splitRows[1].right?.text).toBe('new1')
    expect(splitRows[2].left?.text).toBe('old2')
    expect(splitRows[2].right).toBeNull()
    expect(splitRows[3].left?.type).toBe('ctx')
    expect(splitRows[4].left).toBeNull()
    expect(splitRows[4].right?.text).toBe('extra')
    expect(rowSegments.has(1)).toBe(true)
  })
})

describe('Global Teal focus-ring & overflow clipping regressions', () => {
  const repoRoot = process.cwd()

  it('replaces bare defaultSystem with custom Teal focus system in provider.tsx', () => {
    const src = fs.readFileSync(
      path.join(repoRoot, 'components/ui/provider.tsx'),
      'utf8'
    )
    expect(src).toContain('createSystem')
    expect(src).toContain('teal.600')
    expect(src).toContain('teal.500')
    expect(src).not.toContain('value={defaultSystem}')
  })

  it('fixes P0/P1 focus clipping in form.tsx, settings modal, and removes legacy Chakra v2 colorScheme props', () => {
    const formSrc = fs.readFileSync(
      path.join(repoRoot, 'components/form.tsx'),
      'utf8'
    )
    expect(formSrc).toContain('onAnimationComplete')
    expect(formSrc).toContain(
      "overflow: inlineMetaOverflowVisible ? 'visible' : 'hidden'"
    )

    const modalSrc = fs.readFileSync(
      path.join(repoRoot, 'app/(app)/dashboard/settings/_components/modal.tsx'),
      'utf8'
    )
    expect(modalSrc).not.toContain('outline="none"')
    expect(modalSrc).toContain('focusVisibleRing="inside"')

    const authFiles = [
      'app/(auth)/auth/signin/_components/Credentials.tsx',
      'app/(auth)/auth/signup/_components/form.tsx',
      'app/(auth)/auth/password/reset/_components/form.tsx',
      'app/(auth)/auth/password/reset/[token]/_components/form.tsx'
    ]
    for (const rel of authFiles) {
      const src = fs.readFileSync(path.join(repoRoot, rel), 'utf8')
      expect(src).not.toContain('colorScheme=')
    }
  })

  it('keeps shiki out of client FileDiffPanel and libs/diff, and avoids CSS specificity clobber on table cells', () => {
    for (const rel of [
      'libs/diff.ts',
      'app/(app)/v/[cuid]/_components/FileDiffPanel.tsx',
      'app/(app)/v/[cuid]/_components/PasteDetailWorkbench.tsx'
    ]) {
      const src = fs.readFileSync(path.join(repoRoot, rel), 'utf8')
      expect(src).not.toMatch(/from\s+['"]shiki(?:\/[^'"]*)?['"]/)
      expect(src).not.toMatch(/from\s+['"]@\/libs\/shiki['"]/)
    }

    const diffCss = fs.readFileSync(
      path.join(
        repoRoot,
        'app/(app)/v/[cuid]/_components/FileDiffPanel.module.css'
      ),
      'utf8'
    )
    expect(diffCss).toContain(':where(.row td)')
    expect(diffCss).not.toMatch(/^\.row\s+td\s*\{/m)
  })
})
