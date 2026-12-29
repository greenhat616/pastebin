import {
  computeFoldRegions,
  findEnclosingFoldStarts,
  getLongFileTruncationLimit,
  LONG_FILE_PREVIEW_LINES,
  MULTI_FILE_TRUNCATE_THRESHOLD,
  SINGLE_FILE_TRUNCATE_THRESHOLD
} from '@/libs/folding'
import { describe, expect, it } from 'vitest'

describe('libs/folding (zero-AST fold range scanner & L3 truncation)', () => {
  it('detects TypeScript imports, interfaces, classes, nested methods, and ignores braces inside strings/comments', () => {
    const code = [
      "import a from 'a'",
      "import b from 'b'",
      "import c from 'c'",
      '',
      'export interface Config {',
      '  // brace in comment {',
      '  pattern: "{not a block}"',
      '}',
      '',
      'export class Limiter {',
      '  consume(key: string) {',
      '    if (key) {',
      '      return 1',
      '    }',
      '    return 0',
      '  }',
      '}'
    ]
    const regions = computeFoldRegions(code, 'typescript')
    expect(regions).toEqual([
      { start: 1, end: 3, kind: 'imports' },
      { start: 5, end: 8, kind: 'bracket' },
      { start: 10, end: 17, kind: 'bracket' },
      { start: 11, end: 16, kind: 'bracket' },
      { start: 12, end: 14, kind: 'bracket' }
    ])
  })

  it('detects JSON nested objects and arrays', () => {
    const code = [
      '{',
      '  "info": {',
      '    "title": "Pesto",',
      '    "tags": [',
      '      "gist",',
      '      "fold"',
      '    ]',
      '  }',
      '}'
    ]
    const regions = computeFoldRegions(code, 'json')
    expect(regions).toEqual([
      { start: 1, end: 9, kind: 'bracket' },
      { start: 2, end: 8, kind: 'bracket' },
      { start: 4, end: 7, kind: 'bracket' }
    ])
  })

  it('detects Python indentation blocks and multi-line comment runs', () => {
    const code = [
      '# header line 1',
      '# header line 2',
      '# header line 3',
      'def rate_limit(key):',
      '    if key:',
      '        tokens = 10',
      '        return tokens',
      '    return 0'
    ]
    const regions = computeFoldRegions(code, 'python')
    expect(regions).toEqual([
      { start: 1, end: 3, kind: 'comment' },
      { start: 4, end: 8, kind: 'indent' },
      { start: 5, end: 7, kind: 'indent' }
    ])
  })

  it('detects Lua keyword-ended blocks including closing `end`', () => {
    const code = [
      'local tokens = tonumber(ARGV[1])',
      'if tokens < 1 then',
      '  local retry = 60',
      '  return { 0, retry }',
      'end',
      'return { 1, tokens }'
    ]
    const regions = computeFoldRegions(code, 'lua')
    expect(regions).toEqual([{ start: 2, end: 5, kind: 'indent' }])
  })

  it('detects YAML nested indentation blocks', () => {
    const code = [
      'services:',
      '  web:',
      '    image: pesto:latest',
      '    ports:',
      '      - "3000:3000"',
      '      - "3001:3001"'
    ]
    const regions = computeFoldRegions(code, 'yaml')
    expect(regions).toEqual([
      { start: 1, end: 6, kind: 'indent' },
      { start: 2, end: 6, kind: 'indent' },
      { start: 4, end: 6, kind: 'indent' }
    ])
  })

  it('detects multi-line /* ... */ block comments and skips trivial 2-line blocks', () => {
    const code = [
      '/*',
      ' * License header',
      ' */',
      'function tiny() {',
      '}',
      'function normal() {',
      '  const x = 1',
      '  return x',
      '}'
    ]
    const regions = computeFoldRegions(code, 'javascript')
    expect(regions).toEqual([
      { start: 1, end: 3, kind: 'comment' },
      { start: 6, end: 9, kind: 'bracket' }
    ])
  })

  it('computes L3 long-file truncation limits per DEC-02 Option A', () => {
    expect(
      getLongFileTruncationLimit(MULTI_FILE_TRUNCATE_THRESHOLD, 2)
    ).toBeNull()
    expect(
      getLongFileTruncationLimit(MULTI_FILE_TRUNCATE_THRESHOLD + 1, 2)
    ).toBe(LONG_FILE_PREVIEW_LINES)

    expect(
      getLongFileTruncationLimit(SINGLE_FILE_TRUNCATE_THRESHOLD, 1)
    ).toBeNull()
    expect(
      getLongFileTruncationLimit(SINGLE_FILE_TRUNCATE_THRESHOLD + 1, 1)
    ).toBe(LONG_FILE_PREVIEW_LINES)
  })

  it('finds all enclosing folded region starts for a line or multi-line range', () => {
    const regions = [
      { start: 1, end: 4, kind: 'imports' as const },
      { start: 10, end: 30, kind: 'bracket' as const },
      { start: 15, end: 25, kind: 'bracket' as const },
      { start: 35, end: 45, kind: 'bracket' as const }
    ]
    expect(findEnclosingFoldStarts(regions, 18, 20)).toEqual([10, 15])
    // Opening line itself stays visible; only hidden body (start+1..end) counts
    expect(findEnclosingFoldStarts(regions, 10, 10)).toEqual([])
    expect(findEnclosingFoldStarts(regions, 10, 11)).toEqual([10])
    expect(findEnclosingFoldStarts(regions, 32, 34)).toEqual([])
  })
})
