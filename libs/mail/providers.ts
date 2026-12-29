import 'server-only'
import { formatSender } from './address'
import { signAliyun, signSes, sesPath } from './signatures'
import { mailConfig, healthCheck, type HttpConfig } from './config'

export type Message = {
  to: string
  subject: string
  text: string
  html: string
}
type HttpRequest = {
  url: string
  headers: Record<string, string>
  body: string
}

export function prepareRequest(
  config: HttpConfig,
  message: Message,
  attemptId: string,
  now: Date
): HttpRequest {
  const { to, subject, text, html } = message
  const from = formatSender(config.from)
  switch (config.id) {
    case 'resend':
      return {
        url: 'https://api.resend.com/emails',
        headers: {
          authorization: 'Bearer ' + config.key,
          'content-type': 'application/json',
          'idempotency-key': attemptId
        },
        body: JSON.stringify({ from, to: [to], subject, text, html })
      }
    case 'mailgun':
      return {
        url: `https://${config.host}/v3/${config.domain}/messages`,
        headers: {
          authorization:
            'Basic ' + Buffer.from('api:' + config.key).toString('base64'),
          'content-type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({
          from,
          to,
          subject,
          text,
          html,
          'o:tracking': 'no',
          'o:tracking-clicks': 'no',
          'o:tracking-opens': 'no'
        }).toString()
      }
    case 'aliyun': {
      const body = new URLSearchParams({
        RegionId: config.region,
        AccountName: config.from.address,
        ...(config.from.name ? { FromAlias: config.from.name } : {}),
        AddressType: '1',
        ReplyToAddress: 'false',
        ToAddress: to,
        Subject: subject,
        HtmlBody: html,
        ClickTrace: '0'
      }).toString()
      return {
        url: 'https://' + config.host + '/',
        headers: signAliyun(config, body, now, attemptId),
        body
      }
    }
    case 'ses': {
      const part = (Data: string) => ({ Data, Charset: 'UTF-8' })
      const body = JSON.stringify({
        FromEmailAddress: formatSender(config.from, true),
        Destination: { ToAddresses: [to] },
        Content: {
          Simple: {
            Subject: part(subject),
            Body: { Text: part(text), Html: part(html) }
          }
        }
      })
      return {
        url: 'https://' + config.host + sesPath,
        headers: signSes(config, body, now),
        body
      }
    }
  }
}

export type MailCode =
  | 'ACCEPTED'
  | 'DISABLED'
  | 'CONFIG'
  | 'SIMULATED'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'REJECTED'
  | 'UPSTREAM'
  | 'INVALID_RESPONSE'
  | 'RECIPIENT'
  | 'UNAVAILABLE'

export interface MailProvider {
  healthCheck: typeof healthCheck
  send(
    message: Message,
    attemptId: string,
    signal: AbortSignal
  ): Promise<MailCode>
}

async function responseCode(
  response: Response,
  id: HttpConfig['id']
): Promise<MailCode> {
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 429) return 'RATE_LIMITED'
    if (response.status === 401 || response.status === 403)
      return 'UNAUTHORIZED'
    return response.status >= 500 ? 'UPSTREAM' : 'REJECTED'
  }
  const reader = response.body?.getReader()
  if (!reader) return 'INVALID_RESPONSE'
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 16384) {
        await reader.cancel()
        return 'INVALID_RESPONSE'
      }
      chunks.push(value)
    }
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (id === 'aliyun' && payload?.Code) return 'REJECTED'
    const key =
      id === 'ses' ? 'MessageId' : id === 'aliyun' ? 'RequestId' : 'id'
    return typeof payload?.[key] === 'string' && payload[key]
      ? 'ACCEPTED'
      : 'INVALID_RESPONSE'
  } catch {
    return 'INVALID_RESPONSE'
  } finally {
    reader.releaseLock()
  }
}

export const provider: MailProvider = {
  healthCheck,
  async send(message, attemptId, signal) {
    let request: HttpRequest
    let id: HttpConfig['id']
    try {
      const config = mailConfig()
      if (config.id === 'none') return 'DISABLED'
      if (config.id === 'log') {
        console.warn('[mail] simulated', { attemptId })
        return 'SIMULATED'
      }
      id = config.id
      request = prepareRequest(config, message, attemptId, new Date())
    } catch {
      return 'CONFIG'
    }
    try {
      signal.throwIfAborted()
      const response = await fetch(request.url, {
        method: 'POST',
        headers: { ...request.headers, accept: 'application/json' },
        body: request.body,
        signal,
        redirect: 'error',
        cache: 'no-store'
      })
      const code = await responseCode(response, id)
      return signal.aborted ? 'TIMEOUT' : code
    } catch {
      return signal.aborted ? 'TIMEOUT' : 'NETWORK'
    }
  }
}
