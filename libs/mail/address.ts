import { z } from 'zod'

// Deliberately accept one mailbox, not RFC 5322 groups, comments or lists.
// Quoted names may contain punctuation, never controls or extra mailboxes.
export function mailbox(value: string) {
  if (/[\p{Cc}<>]/u.test(value)) return null
  return z.email().max(254).safeParse(value).success ? value : null
}

export function parseSender(value: string) {
  if (/[\p{Cc}]/u.test(value)) return null
  const input = value.trim()
  const match =
    /^(?:"((?:[^"\\<>@]|\\["\\])*)"|([^"\\<>,;:@()[\]]+))?\s*<([^<>]+)>$/u.exec(
      input
    )
  const address = mailbox(match ? match[3] : input)
  if (!address) return null
  const name = (
    match?.[1]?.replace(/\\(["\\])/g, '$1') ??
    match?.[2] ??
    ''
  ).trim()
  if (name.length > 128 || name.includes('=?')) return null
  return { address, name }
}

export type Sender = NonNullable<ReturnType<typeof parseSender>>

// RFC 2047 encoded words are limited to 75 characters including delimiters.
export function formatSender({ name, address }: Sender, mime = false) {
  if (!name) return address
  if (mime && /[^\x20-\x7e]/.test(name)) {
    const chunks = ['']
    for (const char of name) {
      if (Buffer.byteLength(chunks[chunks.length - 1] + char) > 45)
        chunks.push('')
      chunks[chunks.length - 1] += char
    }
    const encoded = chunks.map(
      (chunk) => '=?UTF-8?B?' + Buffer.from(chunk).toString('base64') + '?='
    )
    return encoded.join(' ') + ' <' + address + '>'
  }
  return '"' + name.replace(/["\\]/g, '\\$&') + '" <' + address + '>'
}
