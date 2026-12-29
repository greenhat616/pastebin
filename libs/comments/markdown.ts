import 'server-only'
import type { Root as Hast } from 'hast'
import type { Root as Mdast } from 'mdast'
import { toString } from 'mdast-util-to-string'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkRehype from 'remark-rehype'
import rehypeSanitize from 'rehype-sanitize'
import rehypeStringify from 'rehype-stringify'
import { visit, SKIP } from 'unist-util-visit'
import { emoji } from './shared'

export const SANITIZER_POLICY_VERSION = 'v1'
const parser = unified().use(remarkParse).use(remarkGfm)

function walkText(tree: Mdast, handle: (text: string) => string) {
  visit(tree, (node) => {
    if (
      [
        'code',
        'inlineCode',
        'link',
        'linkReference',
        'blockquote',
        'image',
        'imageReference',
        'definition',
        'html'
      ].includes(node.type)
    )
      return SKIP
    if (node.type === 'text') node.value = handle(node.value)
  })
}

const token = /(?<![\p{L}\p{M}\p{N}_@])@[\p{L}\p{M}\p{N}-]+#[\w-]{4}(?![\w-])/gu

export function analyzeComment(source: string) {
  const tree = parser.parse(source)
  const tokens = new Set<string>()
  walkText(tree, (text) => {
    for (const match of text.matchAll(token)) tokens.add(match[0])
    return text
  })
  return {
    tokens,
    excerpt: Array.from(
      toString(tree, { includeHtml: false }).replace(/\s+/g, ' ').trim()
    )
      .slice(0, 160)
      .join('')
  }
}

function safeLinks() {
  return (tree: Hast) => {
    visit(tree, 'element', (node) => {
      if (node.tagName === 'img') {
        node.tagName = 'a'
        node.children = [
          {
            type: 'text',
            value:
              '↗ ' + String(node.properties.alt || node.properties.src || '')
          }
        ]
        node.properties = { href: node.properties.src }
      }
      if (node.tagName !== 'a') return
      const href = String(node.properties.href)
      if (!/^(https?:\/\/|mailto:)/i.test(href)) {
        node.tagName = 'span'
        node.properties = {}
        return
      }
      node.properties = {
        href,
        target: '_blank',
        rel: ['ugc', 'nofollow', 'noopener', 'noreferrer']
      }
    })
  }
}

const renderer = parser()
  .use(remarkRehype, { allowDangerousHtml: false })
  .use(safeLinks)
  .use(rehypeSanitize, {
    tagNames:
      'p br strong em del code pre blockquote ul ol li input table thead tbody tr th td a hr span'.split(
        ' '
      ),
    attributes: {
      a: ['href', 'rel', 'target'],
      input: [['type', 'checkbox'], 'checked', 'disabled'],
      span: [['className', 'mention-chip']],
      ol: ['start'],
      code: [['className', /^language-[\w-]+$/]]
    },
    required: { input: { type: 'checkbox', disabled: true } },
    protocols: { href: ['https', 'http', 'mailto'] }
  })
  .use(rehypeStringify)

export function renderComment(source: string) {
  const tree = parser.parse(source)
  walkText(tree, (text) =>
    text.replace(/:([a-z]+):/g, (all, key: string) =>
      Object.hasOwn(emoji, key) ? emoji[key as keyof typeof emoji] : all
    )
  )
  // Mark the matching text before converting to HAST, so quoted/code mentions stay inert.
  visit(tree, (node, index, parent) => {
    if (
      ['code', 'inlineCode', 'link', 'linkReference', 'blockquote'].includes(
        node.type
      )
    )
      return SKIP
    if (node.type !== 'text' || !parent || index === undefined) return
    const parts = node.value.split(new RegExp('(' + token.source + ')', 'gu'))
    if (parts.length === 1) return
    parent.children.splice(
      index,
      1,
      ...parts.map((value, i) => ({
        type: 'text' as const,
        value,
        ...(i % 2
          ? {
              data: {
                hName: 'span',
                hProperties: { className: ['mention-chip'] }
              }
            }
          : {})
      }))
    )
    return index + parts.length
  })
  return renderer.stringify(renderer.runSync(tree))
}
