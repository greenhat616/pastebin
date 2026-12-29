import 'server-only'
import { createHash, createHmac } from 'node:crypto'
import type { HttpConfig } from './config'

function hash(data: string) {
  return createHash('sha256').update(data, 'utf8').digest('hex')
}
function mac(key: string | Buffer, data: string) {
  return createHmac('sha256', key).update(data, 'utf8').digest()
}

// Both endpoints are POSTs to fixed ASCII paths with no query string.
// Sign the exact serialized UTF-8 body that will be passed to fetch.
function canonical(
  path: string,
  headers: Record<string, string>,
  payload: string
) {
  const keys = Object.keys(headers).sort()
  const signed = keys.join(';')
  const lines = keys.map((k) => k + ':' + headers[k].trim() + '\n').join('')
  return {
    signed,
    digest: hash(['POST', path, '', lines, signed, payload].join('\n'))
  }
}

export function signAliyun(
  config: Extract<HttpConfig, { id: 'aliyun' }>,
  body: string,
  now: Date,
  nonce: string
) {
  const payload = hash(body)
  const headers: Record<string, string> = {
    host: config.host,
    'content-type': 'application/x-www-form-urlencoded',
    'x-acs-action': 'SingleSendMail',
    'x-acs-version': config.version,
    'x-acs-date': now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    'x-acs-signature-nonce': nonce,
    'x-acs-content-sha256': payload
  }
  if (config.token) headers['x-acs-security-token'] = config.token
  const { signed, digest } = canonical('/', headers, payload)
  const signature = mac(config.secret, 'ACS3-HMAC-SHA256\n' + digest).toString(
    'hex'
  )
  headers.authorization = `ACS3-HMAC-SHA256 Credential=${config.keyId},SignedHeaders=${signed},Signature=${signature}`
  return headers
}

export const sesPath = '/v2/email/outbound-emails'

export function signSes(
  config: Extract<HttpConfig, { id: 'ses' }>,
  body: string,
  now: Date
) {
  const timestamp = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const date = timestamp.slice(0, 8)
  const headers: Record<string, string> = {
    host: config.host,
    'content-type': 'application/json',
    'x-amz-date': timestamp
  }
  if (config.token) headers['x-amz-security-token'] = config.token
  const { signed, digest } = canonical(sesPath, headers, hash(body))
  const scope = [date, config.region, 'ses', 'aws4_request']
  const key = scope.reduce<Buffer>(
    (prev, part) => mac(prev, part),
    Buffer.from('AWS4' + config.secret)
  )
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    timestamp,
    scope.join('/'),
    digest
  ].join('\n')
  const signature = mac(key, stringToSign).toString('hex')
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${config.keyId}/${scope.join('/')}, SignedHeaders=${signed}, Signature=${signature}`
  return headers
}
