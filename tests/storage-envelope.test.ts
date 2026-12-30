import { describe, expect, it } from 'vitest'
import { pgInline } from '@/libs/storage/envelope'

describe('PostgreSQL paste envelopes', () => {
  it('preserves UTF-8, BOM and line endings and only compresses when smaller', async () => {
    for (const text of [
      'a'.repeat(127),
      '\uFEFF頭\r\n😄\n'.repeat(1000),
      '中'.repeat(65535)
    ]) {
      const blob = await pgInline.encode(text)
      expect(blob.rawBytes).toBe(Buffer.byteLength(text))
      expect(blob.codec).toBe(text.length < 128 ? 'identity' : 'gzip')
      expect(blob.sha256).toHaveLength(32)
      expect(await pgInline.decode(blob)).toBe(text)
    }
    const uncompressible = Array.from({ length: 128 }, (_, i) =>
      String.fromCharCode(i + 1)
    ).join('')
    expect((await pgInline.encode(uncompressible)).codec).toBe('identity')
  })
  it('rejects lossy inputs, corrupt metadata, excess output and corrupt payloads', async () => {
    for (const text of ['\0', '\ud800', '中'.repeat(65536)])
      await expect(pgInline.encode(text)).rejects.toThrow()
    const blob = await pgInline.encode('abc'.repeat(8000))
    for (const invalid of [
      { dictId: 'unknown' },
      { backend: 'unknown' },
      { codec: 'unknown' },
      { rawBytes: 1000 },
      { rawBytes: 500000 },
      { sha256: new Uint8Array(32) },
      { payload: blob.payload.slice(0, -1) }
    ]) {
      await expect(pgInline.decode({ ...blob, ...invalid })).rejects.toThrow()
    }
  })
})
