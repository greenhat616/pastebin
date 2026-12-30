import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockEnv, cleanup, retry, snapshot } = vi.hoisted(() => ({
  mockEnv: { CRON_TASK_TOKEN: undefined as string | undefined },
  cleanup: vi.fn(),
  retry: vi.fn(),
  snapshot: vi.fn()
}))
vi.mock('server-only', () => ({}))
vi.mock('@/env.mjs', () => ({ env: mockEnv }))
vi.mock('@/libs/services/tasks/cleanup-expired', () => ({
  cleanupExpired: cleanup
}))
vi.mock('@/libs/services/tasks/refresh', () => ({ retryRefreshes: retry }))
vi.mock('@/libs/services/tasks/snapshot', () => ({ recordSnapshot: snapshot }))

import { GET, POST } from '@/app/api/task/route'
import { generateEdgeOneConfig } from '@/scripts/generate-edgeone-config.mjs'

describe('/api/task route handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockEnv.CRON_TASK_TOKEN = 'super-secret-cron-token'
    cleanup.mockResolvedValue({ status: 'finish' })
    retry.mockResolvedValue({ pending: 0 })
    snapshot.mockResolvedValue(undefined)
  })

  describe('GET /api/task', () => {
    it('returns 200 and runs cleanup when Authorization Bearer token is valid', async () => {
      const req = new NextRequest('http://localhost:3000/api/task', {
        method: 'GET',
        headers: { Authorization: 'Bearer super-secret-cron-token' }
      })
      const res = await GET(req)

      expect(res.status).toBe(200)
      expect(cleanup).toHaveBeenCalledWith()
      expect(retry).toHaveBeenCalledWith()
      expect(snapshot).toHaveBeenCalledWith()
      expect(await res.text()).not.toContain(mockEnv.CRON_TASK_TOKEN)
    })

    it('returns 401 when Authorization Bearer token is wrong', async () => {
      const req = new NextRequest('http://localhost:3000/api/task', {
        method: 'GET',
        headers: { Authorization: 'Bearer wrong-token' }
      })
      const res = await GET(req)

      expect(res.status).toBe(401)
      expect(cleanup).not.toHaveBeenCalled()
    })

    it('returns 401 when Authorization header is missing', async () => {
      const req = new NextRequest('http://localhost:3000/api/task', {
        method: 'GET'
      })
      const res = await GET(req)

      expect(res.status).toBe(401)
      expect(cleanup).not.toHaveBeenCalled()
    })
  })

  describe('POST /api/task', () => {
    it('returns 200 when JSON body has valid cron_secret', async () => {
      const req = new NextRequest('http://localhost:3000/api/task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cron_secret: 'super-secret-cron-token' })
      })
      const res = await POST(req)

      expect(res.status).toBe(200)
      expect(cleanup).toHaveBeenCalledWith()
      expect(retry).toHaveBeenCalledWith()
      expect(snapshot).toHaveBeenCalledWith()
      expect(await res.text()).not.toContain(mockEnv.CRON_TASK_TOKEN)
    })

    it('returns 200 when Authorization Bearer header is valid', async () => {
      const req = new NextRequest('http://localhost:3000/api/task', {
        method: 'POST',
        headers: { Authorization: 'Bearer super-secret-cron-token' }
      })
      const res = await POST(req)

      expect(res.status).toBe(200)
      expect(cleanup).toHaveBeenCalledTimes(1)
    })

    it('returns 401 when JSON body has wrong cron_secret', async () => {
      const req = new NextRequest('http://localhost:3000/api/task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cron_secret: 'wrong-secret' })
      })
      const res = await POST(req)

      expect(res.status).toBe(401)
      expect(cleanup).not.toHaveBeenCalled()
    })

    it('returns 401 when JSON body is malformed', async () => {
      const req = new NextRequest('http://localhost:3000/api/task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not-valid-json'
      })
      const res = await POST(req)

      expect(res.status).toBe(401)
      expect(cleanup).not.toHaveBeenCalled()
    })

    it('returns 401 when cron_secret is not a string or body is empty', async () => {
      const nonStringReq = new NextRequest('http://localhost:3000/api/task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cron_secret: 12345 })
      })
      const nonStringRes = await POST(nonStringReq)
      expect(nonStringRes.status).toBe(401)

      const emptyReq = new NextRequest('http://localhost:3000/api/task', {
        method: 'POST'
      })
      const emptyRes = await POST(emptyReq)
      expect(emptyRes.status).toBe(401)
      expect(cleanup).not.toHaveBeenCalled()
    })
  })
})

describe('generateEdgeOneConfig', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pesto-edgeone-test-'))
  })

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true })
    vi.restoreAllMocks()
  })

  it('skips generating edgeone.json when no token is configured', () => {
    const result = generateEdgeOneConfig({ env: {}, cwd: tempDir })

    expect(result).toEqual({ written: false, reason: 'missing-token' })
    expect(fs.existsSync(path.join(tempDir, 'edgeone.json'))).toBe(false)
  })

  it('skips generating edgeone.json when VERCEL=1 is set', () => {
    const result = generateEdgeOneConfig({
      env: { VERCEL: '1', CRON_TASK_TOKEN: 'secret-token' },
      cwd: tempDir
    })

    expect(result).toEqual({ written: false, reason: 'vercel' })
    expect(fs.existsSync(path.join(tempDir, 'edgeone.json'))).toBe(false)
  })

  it('skips generating edgeone.json when VERCEL=true is set', () => {
    const result = generateEdgeOneConfig({
      env: { VERCEL: 'true', CRON_TASK_TOKEN: 'secret-token' },
      cwd: tempDir
    })

    expect(result).toEqual({ written: false, reason: 'vercel' })
    expect(fs.existsSync(path.join(tempDir, 'edgeone.json'))).toBe(false)
  })

  it('writes valid edgeone.json when CRON_TASK_TOKEN is set without logging the secret', () => {
    const stdoutSpy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true)

    const secret = 'eo-cron-secret-value-123'
    const result = generateEdgeOneConfig({
      env: { CRON_TASK_TOKEN: `  ${secret}  ` },
      cwd: tempDir
    })

    const expectedPath = path.join(tempDir, 'edgeone.json')
    expect(result).toEqual({ written: true, filePath: expectedPath })
    expect(fs.existsSync(expectedPath)).toBe(true)

    const parsed = JSON.parse(fs.readFileSync(expectedPath, 'utf8'))
    expect(parsed).toEqual({
      schedules: [
        {
          name: 'cleanup-expired-pastes',
          cron: '5 0 * * *',
          path: '/api/task',
          method: 'POST',
          payload: {
            cron_secret: secret
          },
          timezone: 'Asia/Shanghai'
        }
      ]
    })

    const loggedOutput = stdoutSpy.mock.calls
      .map(([chunk]) => String(chunk))
      .join('')
    expect(loggedOutput).toContain('cleanup-expired-pastes')
    expect(loggedOutput).not.toContain(secret)
  })

  it('supports overriding the EdgeOne cron expression via EDGEONE_CRON_SCHEDULE', () => {
    const result = generateEdgeOneConfig({
      env: {
        CRON_TASK_TOKEN: 'secret-token',
        EDGEONE_CRON_SCHEDULE: '  */30  *  *  *  *  '
      },
      cwd: tempDir
    })

    expect(result.written).toBe(true)
    const parsed = JSON.parse(
      fs.readFileSync(path.join(tempDir, 'edgeone.json'), 'utf8')
    )
    expect(parsed.schedules[0].cron).toBe('*/30 * * * *')
  })

  it('throws when EDGEONE_CRON_SCHEDULE is not a 5-field cron expression', () => {
    expect(() =>
      generateEdgeOneConfig({
        env: {
          CRON_TASK_TOKEN: 'secret-token',
          EDGEONE_CRON_SCHEDULE: '0 * * *'
        },
        cwd: tempDir
      })
    ).toThrow(/EDGEONE_CRON_SCHEDULE/)
  })
})
