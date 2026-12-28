// Shikiji is a fork of Shiki, and it will be merged back to Shiki soon
// TODO: use shiki internal plugin instead our own extension
import 'server-only'

import {
  attrsToLines,
  getDisplayNameByLanguageID,
  getShikiAllSupportedLanguages,
  isSupportedShikiLanguage,
  type ShikiLanguage
} from '@/libs/shiki/languages'
import { DistributiveOmit, DistributivePick } from '@/utils/types'
import type { Root } from 'hast'
import { toHtml as hastToHTML } from 'hast-util-to-html'
import { getHighlighter, type BundledLanguage, type Highlighter } from 'shiki'

export {
  attrsToLines,
  getDisplayNameByLanguageID,
  getShikiAllSupportedLanguages,
  isSupportedShikiLanguage,
  type ShikiLanguage
}

type HighlighterOptions = Parameters<typeof getHighlighter>[0]
const defaultHighlighterOptions: HighlighterOptions = {
  themes: ['nord', 'min-light'],
  langs: []
}

let shikiPromise: Promise<Highlighter> | undefined

/**
 * Get Shiki highlighter singleton (server-only, on-demand language loading).
 * @returns {Promise<Highlighter>} - Shiki highlighter singleton
 */
export async function getShikiSingleton(): Promise<Highlighter> {
  if (!shikiPromise) {
    shikiPromise = getHighlighter(defaultHighlighterOptions)
  }
  return shikiPromise
}

export type Options = Parameters<Highlighter['codeToHtml']>['1']
const defaultOptions: Options = {
  lang: 'text', // default is plain text
  themes: {
    dark: 'nord',
    light: 'min-light'
  }
}

/**
 * Create a singleton of Shiki highlighter, and replace the default one.
 * @param {Partial<HighlighterOptions>} options - Shiki highlighter options
 * @return {Promise<Highlighter>}
 */
export async function createShikiSingleton(
  options: Partial<HighlighterOptions> = {}
) {
  const mergedOptions = {
    ...defaultHighlighterOptions,
    ...options
  } as HighlighterOptions
  shikiPromise = getHighlighter(mergedOptions)
  return shikiPromise
}

/**
 * Convert code to HTML.
 * This function will load the language if it's not loaded yet.
 * @param {string} code - code to be converted
 * @param {Partial<Options>} options - Shiki highlighter options
 * @return {Promise<string>} - HTML string
 */
export async function codeToHTML(
  code: string,
  options: Partial<Options>
): Promise<string> {
  return hastToHTML(await codeToHast(code, options))
}

/**
 * Convert code to Hast.
 * This function will load the language if it's not loaded yet.
 * @param {string} code - code to be converted
 * @param {Partial<Options>} options - Shiki highlighter options
 * @return {Promise<Root>} - Hast output
 */
export async function codeToHast(
  code: string,
  options: Partial<Options>
): Promise<Root> {
  const mergedOptions = { ...defaultOptions, ...options } as Options
  const shiki = await getShikiSingleton()
  const loadedLangs = await shiki.getLoadedLanguages()
  if (
    mergedOptions.lang !== 'text' &&
    isSupportedShikiLanguage(mergedOptions.lang) &&
    !loadedLangs.includes(mergedOptions.lang)
  ) {
    await shiki.loadLanguage(mergedOptions.lang as BundledLanguage)
  }
  const safeLang =
    mergedOptions.lang === 'text' ||
    isSupportedShikiLanguage(mergedOptions.lang)
      ? mergedOptions.lang
      : 'text'
  return shiki.codeToHast(code, { ...mergedOptions, lang: safeLang })
}

export type TransformersOptions = {
  highlightLines?: Array<string>
}

/**
 * Convert code to HTML, with transformer included.
 * This function will load the language if it's not loaded yet.
 * @param {string} code - code to be converted
 * @param {Partial<Options & TransformersOptions>} options - Shiki highlighter options
 * @return {Promise<string>} - HTML string
 */
export async function codeToHTMLWithTransformers(
  code: string,
  options: DistributiveOmit<Partial<Options>, 'lang'> &
    Required<DistributivePick<Options, 'lang'>> &
    Partial<TransformersOptions>
): Promise<string> {
  // Highlight lines feature
  let highlightLines = undefined as Array<number> | undefined
  if (options.highlightLines) {
    highlightLines = attrsToLines(options.highlightLines.join(','))
  }
  const mergedOptions = {
    transformers: [
      ...(options.transformers || []),
      {
        code(node) {
          if (options.lang) {
            node.properties.class = `language-${options.lang}`
          }
        },
        line(node, line) {
          if (highlightLines && highlightLines.includes(line))
            node.properties.class += ' highlight'
        },
        span(node, line, col) {
          node.properties.class = `token:${line}:${col}`
        }
      }
    ],
    ...options
  } as Options
  const hast = await codeToHast(code, mergedOptions)
  return hastToHTML(hast)
}
