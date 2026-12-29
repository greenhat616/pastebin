import 'server-only'

import { MAX_HIGHLIGHT_LINES, type ShikiDiffToken } from '@/libs/diff'
import {
  attrsToLines,
  getDisplayNameByLanguageID,
  getShikiAllSupportedLanguages,
  isSupportedShikiLanguage,
  type ShikiLanguage
} from '@/libs/shiki/languages'
import { DistributiveOmit, DistributivePick } from '@/utils/types'
import {
  createHighlighter,
  type BundledLanguage,
  type Highlighter
} from 'shiki'

export {
  attrsToLines,
  getDisplayNameByLanguageID,
  getShikiAllSupportedLanguages,
  isSupportedShikiLanguage,
  MAX_HIGHLIGHT_LINES,
  type ShikiDiffToken,
  type ShikiLanguage
}

type HighlighterOptions = Parameters<typeof createHighlighter>[0]
const defaultHighlighterOptions: HighlighterOptions = {
  themes: ['nord', 'min-light'],
  langs: []
}

let shikiPromise: Promise<Highlighter> | undefined

/**
 * Get Shiki highlighter singleton (server-only, on-demand language loading).
 */
export async function getShikiSingleton(): Promise<Highlighter> {
  if (!shikiPromise) {
    shikiPromise = createHighlighter(defaultHighlighterOptions)
  }
  return shikiPromise
}

export type Options = Parameters<Highlighter['codeToHtml']>['1']
const defaultOptions: Options = {
  lang: 'text',
  themes: {
    dark: 'nord',
    light: 'min-light'
  }
}

/**
 * Create a singleton of Shiki highlighter, and replace the default one.
 */
export async function createShikiSingleton(
  options: Partial<HighlighterOptions> = {}
) {
  const mergedOptions = {
    ...defaultHighlighterOptions,
    ...options
  } as HighlighterOptions
  shikiPromise = createHighlighter(mergedOptions)
  return shikiPromise
}

async function ensureLanguageLoaded(
  shiki: Highlighter,
  lang: string
): Promise<string> {
  if (lang === 'text' || !isSupportedShikiLanguage(lang)) {
    return 'text'
  }
  const loadedLangs = shiki.getLoadedLanguages()
  if (!loadedLangs.includes(lang)) {
    await shiki.loadLanguage(lang as BundledLanguage)
  }
  return lang
}

/**
 * Convert code to HTML using Shiki 4 native codeToHtml().
 */
export async function codeToHTML(
  code: string,
  options: Partial<Options>
): Promise<string> {
  const mergedOptions = { ...defaultOptions, ...options } as Options
  const shiki = await getShikiSingleton()
  const safeLang = await ensureLanguageLoaded(shiki, mergedOptions.lang)
  return shiki.codeToHtml(code, { ...mergedOptions, lang: safeLang })
}

export type TransformersOptions = {
  highlightLines?: Array<string>
}

/**
 * Convert code to HTML with custom transformers (language class, highlighted lines, token spans).
 */
export async function codeToHTMLWithTransformers(
  code: string,
  options: DistributiveOmit<Partial<Options>, 'lang'> &
    Required<DistributivePick<Options, 'lang'>> &
    Partial<TransformersOptions>
): Promise<string> {
  const highlightLines = options.highlightLines
    ? attrsToLines(options.highlightLines.join(','))
    : undefined

  const mergedOptions = {
    ...defaultOptions,
    ...options,
    transformers: [
      ...(options.transformers || []),
      {
        code(node) {
          if (options.lang) {
            node.properties.class = `language-${options.lang}`
          }
        },
        line(node, line) {
          if (highlightLines && highlightLines.includes(line)) {
            node.properties.class = `${node.properties.class ?? ''} highlight`
          }
        },
        span(node, line, col) {
          node.properties.class = `token:${line}:${col}`
        }
      }
    ]
  } as Options

  return codeToHTML(code, mergedOptions)
}

/**
 * Normalize ultra-low-contrast light-mode token colors from `min-light`
 * (e.g. `#C2C3C5` comments) so they remain crisp over subtle diff tints.
 */
function normalizeLightTokenColor(color?: string): string | undefined {
  if (!color) return undefined
  const lower = color.toLowerCase()
  if (lower === '#c2c3c5' || lower === '#c2c3c5ff') {
    return '#6E7781'
  }
  return color
}

/**
 * Tokenize a full file into dual-theme (`min-light` + `nord`) per-line tokens.
 * Preserves multi-line syntax context (comments, heredocs, template literals, YAML blocks)
 * and falls back to `null` when line count exceeds `MAX_HIGHLIGHT_LINES`.
 */
export async function tokenizeCodeLines(
  code: string,
  lang: string
): Promise<ShikiDiffToken[][] | null> {
  if (!code) return []

  const normalized = code.replace(/\r\n/g, '\n')
  if (normalized.split('\n').length > MAX_HIGHLIGHT_LINES) {
    return null
  }

  const shiki = await getShikiSingleton()
  const safeLang = await ensureLanguageLoaded(shiki, lang || 'text')
  const { tokens } = shiki.codeToTokens(normalized, {
    lang: safeLang as BundledLanguage | 'text',
    themes: {
      dark: 'nord',
      light: 'min-light'
    }
  })

  return tokens.map((line) =>
    line.map((tok) => {
      const style = tok.htmlStyle
      const token: ShikiDiffToken = { content: tok.content }
      const lightColor = normalizeLightTokenColor(style?.color ?? tok.color)
      const darkColor = style?.['--shiki-dark']
      if (lightColor) token.lightColor = lightColor
      if (darkColor) token.darkColor = darkColor

      const fontStyle =
        tok.fontStyle ??
        (style?.['font-style'] === 'italic' ||
        style?.['--shiki-dark-font-style'] === 'italic'
          ? 1
          : 0) |
          (style?.['font-weight'] === 'bold' ||
          style?.['--shiki-dark-font-weight'] === 'bold'
            ? 2
            : 0) |
          (style?.['text-decoration'] === 'underline' ||
          style?.['--shiki-dark-text-decoration'] === 'underline'
            ? 4
            : 0)
      if (fontStyle) token.fontStyle = fontStyle
      return token
    })
  )
}
