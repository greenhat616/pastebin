import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip, gunzip } from 'node:zlib'

const compress = promisify(gzip)
const decompress = promisify(gunzip)
// 65,535 UTF-16 units at up to three UTF-8 bytes each. Never trust stored lengths.
const maxBytes = 65535 * 3

export type BlobEnvelope = {
  backend: string
  codec: string
  dictId: string | null
  rawBytes: number
  sha256: Uint8Array<ArrayBuffer>
  payload: Uint8Array<ArrayBuffer>
}

export interface StorageProvider {
  encode(text: string): Promise<BlobEnvelope>
  decode(blob: BlobEnvelope): Promise<string>
}

function digest(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest()
}

export const pgInline: StorageProvider = {
  async encode(text) {
    if (!text.isWellFormed() || text.includes('\0'))
      throw new Error('Invalid paste text')
    const raw = Buffer.from(text, 'utf8')
    if (raw.length > maxBytes) throw new Error('Paste file too large')
    const zipped = raw.length < 128 ? null : await compress(raw, { level: 3 })
    const useGzip = zipped && zipped.length < raw.length
    return {
      backend: 'pg-inline',
      codec: useGzip ? 'gzip' : 'identity',
      dictId: null,
      rawBytes: raw.length,
      sha256: digest(raw),
      payload: useGzip ? zipped : raw
    }
  },
  async decode(blob) {
    const { backend, codec, dictId, rawBytes, sha256, payload } = blob
    if (
      backend !== 'pg-inline' ||
      dictId !== null ||
      !Number.isSafeInteger(rawBytes) ||
      rawBytes < 0 ||
      rawBytes > maxBytes ||
      payload.length > rawBytes ||
      sha256.length !== 32 ||
      (codec !== 'gzip' && codec !== 'identity')
    )
      throw new Error('Invalid paste envelope')
    const raw =
      codec === 'identity'
        ? Buffer.from(payload)
        : await decompress(payload, { maxOutputLength: Math.max(1, rawBytes) })
    if (raw.length !== rawBytes || !digest(raw).equals(sha256))
      throw new Error('Paste integrity check failed')
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      raw
    )
  }
}
