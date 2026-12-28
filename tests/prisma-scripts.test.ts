import {
  buildPrismaArgs,
  detectRuntime,
  discoverDrivers,
  loadLayeredEnv,
  parseCliArgs,
  parseDotEnv,
  resolvePrismaInvocation,
  resolveRuntimeMode,
  resolveTargetDrivers,
  runCli
} from '@pastebin/prisma-scripts'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const tempDirs: string[] = []

function makeTempProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pastebin-prisma-scripts-'))
  tempDirs.push(dir)
  return dir
}

describe('@pastebin/prisma-scripts multi-runtime CLI wrapper', () => {
  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  describe('layered .env loading & parsing', () => {
    it('parses quotes, exports, comments, and query-string URLs cleanly', () => {
      const parsed = parseDotEnv(`
        # comment line
        PG_URL="postgresql://user:pass@host:5432/db?sslmode=require&pgbouncer=true"
        export DB_ADAPTER=postgresql # inline comment
        QUOTED_SINGLE='hello # not a comment'
        MULTILINE="line1\\nline2"
      `)
      expect(parsed).toEqual({
        PG_URL:
          'postgresql://user:pass@host:5432/db?sslmode=require&pgbouncer=true',
        DB_ADAPTER: 'postgresql',
        QUOTED_SINGLE: 'hello # not a comment',
        MULTILINE: 'line1\nline2'
      })
    })

    it('loads Next.js layered .env priority without leaking production files into development', () => {
      const dir = makeTempProject()
      fs.writeFileSync(
        path.join(dir, '.env'),
        'BASE_ONLY=base\nSHARED=base\nLOCAL_WIN=base\n'
      )
      fs.writeFileSync(
        path.join(dir, '.env.development'),
        'SHARED=dev\nDEV_ONLY=1\n'
      )
      fs.writeFileSync(path.join(dir, '.env.local'), 'LOCAL_WIN=local\n')
      fs.writeFileSync(
        path.join(dir, '.env.development.local'),
        'SHARED=dev-local\n'
      )
      fs.writeFileSync(
        path.join(dir, '.env.production.local'),
        'PROD_SECRET=must-not-load\n'
      )

      const targetEnv: Record<string, string | undefined> = {
        PREEXISTING: 'from-shell',
        BASE_ONLY: 'override-from-shell'
      }
      const { mode, loadedFiles } = loadLayeredEnv({
        rootDir: dir,
        mode: 'development',
        targetEnv
      })

      expect(mode).toBe('development')
      expect(targetEnv.BASE_ONLY).toBe('override-from-shell')
      expect(targetEnv.SHARED).toBe('dev-local')
      expect(targetEnv.LOCAL_WIN).toBe('local')
      expect(targetEnv.DEV_ONLY).toBe('1')
      expect(targetEnv.PROD_SECRET).toBeUndefined()
      expect(loadedFiles.some((f) => f.endsWith('.env.production.local'))).toBe(
        false
      )
    })

    it('skips .env.local in test mode and validates runtime mode names', () => {
      const dir = makeTempProject()
      fs.writeFileSync(path.join(dir, '.env.local'), 'SKIP_ME=1\n')
      fs.writeFileSync(path.join(dir, '.env.test'), 'TEST_VAL=ok\n')

      const targetEnv: Record<string, string | undefined> = {}
      loadLayeredEnv({ rootDir: dir, mode: 'test', targetEnv })
      expect(targetEnv.TEST_VAL).toBe('ok')
      expect(targetEnv.SKIP_ME).toBeUndefined()

      expect(resolveRuntimeMode('prod')).toBe('production')
      expect(resolveRuntimeMode('dev')).toBe('development')
      expect(() => resolveRuntimeMode('staging')).toThrow(
        /Invalid runtime mode/
      )
    })
  })

  describe('driver discovery & target resolution', () => {
    it('discovers only prisma adapters containing schema.prisma and resolves defaults/errors', () => {
      const dir = makeTempProject()
      fs.mkdirSync(path.join(dir, 'prisma', 'postgresql'), { recursive: true })
      fs.writeFileSync(
        path.join(dir, 'prisma', 'postgresql', 'schema.prisma'),
        ''
      )
      fs.mkdirSync(path.join(dir, 'prisma', 'mysql'), { recursive: true })
      fs.writeFileSync(path.join(dir, 'prisma', 'mysql', 'schema.prisma'), '')
      fs.mkdirSync(path.join(dir, 'prisma', 'notes'), { recursive: true })

      const drivers = discoverDrivers(dir)
      expect(drivers).toEqual(['mysql', 'postgresql'])

      expect(resolveTargetDrivers({ drivers, env: {} })).toEqual(['postgresql'])
      expect(
        resolveTargetDrivers({ drivers, env: { DB_ADAPTER: 'mysql' } })
      ).toEqual(['mysql'])
      expect(
        resolveTargetDrivers({
          drivers,
          adapter: 'postgresql',
          env: { DB_ADAPTER: 'mysql' }
        })
      ).toEqual(['postgresql'])
      expect(resolveTargetDrivers({ drivers, all: true })).toEqual([
        'mysql',
        'postgresql'
      ])
      expect(() =>
        resolveTargetDrivers({ drivers, adapter: 'sqlite' })
      ).toThrow(/Unsupported DB_ADAPTER "sqlite"/)
    })
  })

  describe('CLI argument parsing, passthrough, and multi-runtime execution', () => {
    it('parses wrapper flags while forwarding Prisma-specific flags verbatim', () => {
      const parsed = parseCliArgs([
        'migrate',
        'dev',
        '--env',
        'development',
        '--adapter',
        'postgresql',
        '--name',
        'add_indexes',
        '--create-only'
      ])
      expect(parsed).toEqual({
        command: 'migrate',
        subcommand: 'dev',
        envMode: 'development',
        adapter: 'postgresql',
        all: false,
        dryRun: false,
        cwd: undefined,
        help: false,
        passthroughArgs: ['--name', 'add_indexes', '--create-only']
      })

      expect(buildPrismaArgs(parsed)).toEqual([
        'migrate',
        'dev',
        '--name',
        'add_indexes',
        '--create-only'
      ])
      expect(
        buildPrismaArgs(parseCliArgs(['push', '--accept-data-loss']))
      ).toEqual(['db', 'push', '--accept-data-loss'])
      expect(buildPrismaArgs(parseCliArgs(['generate']))).toEqual(['generate'])
      expect(buildPrismaArgs(parseCliArgs(['validate']))).toEqual(['validate'])
      expect(buildPrismaArgs(parseCliArgs(['studio']))).toEqual(['studio'])
      expect(() => buildPrismaArgs(parseCliArgs(['migrate']))).toThrow(
        /Invalid migrate subcommand/
      )
    })

    it('resolves shell-free Prisma JS invocation and supports dry-run and spawn execution', async () => {
      expect(detectRuntime()).toBe('node')

      const dir = makeTempProject()
      fs.mkdirSync(path.join(dir, 'prisma', 'postgresql'), { recursive: true })
      fs.writeFileSync(
        path.join(dir, 'prisma', 'postgresql', 'schema.prisma'),
        ''
      )
      fs.mkdirSync(path.join(dir, 'node_modules', 'prisma', 'build'), {
        recursive: true
      })
      const fakePrismaEntry = path.join(
        dir,
        'node_modules',
        'prisma',
        'build',
        'index.js'
      )
      fs.writeFileSync(fakePrismaEntry, '')

      const invocation = resolvePrismaInvocation(dir, ['migrate', 'deploy'])
      expect(invocation.shell).toBe(false)
      expect(invocation.args).toEqual([fakePrismaEntry, 'migrate', 'deploy'])

      const dryOut: string[] = []
      const dryCode = await runCli(
        ['migrate', 'deploy', '--env', 'production', '--dry-run', '--cwd', dir],
        {
          stdout: (line) => dryOut.push(line),
          stderr: () => {},
          env: {}
        }
      )
      expect(dryCode).toBe(0)
      expect(dryOut.join('\n')).toContain('[dry-run]')
      expect(dryOut.join('\n')).toContain(
        'DB_ADAPTER=postgresql prisma migrate deploy'
      )

      const mockSpawn = vi.fn(() => {
        const child = new EventEmitter()
        queueMicrotask(() => child.emit('exit', 0, null))
        return child as never
      })
      const execCode = await runCli(
        ['migrate', 'deploy', '--env', 'production', '--cwd', dir],
        {
          stdout: () => {},
          stderr: () => {},
          env: {},
          spawnImpl: mockSpawn
        }
      )
      expect(execCode).toBe(0)
      expect(mockSpawn).toHaveBeenCalledTimes(1)
      const [, spawnArgs, spawnOpts] = mockSpawn.mock.calls[0] as unknown as [
        string,
        string[],
        { env: Record<string, string> }
      ]
      expect(spawnArgs).toEqual([fakePrismaEntry, 'migrate', 'deploy'])
      expect(spawnOpts.env.NODE_ENV).toBe('production')
      expect(spawnOpts.env.DB_ADAPTER).toBe('postgresql')
    })

    it('returns non-zero exit code on unknown command or failing Prisma process', async () => {
      const errOut: string[] = []
      const badCode = await runCli(['bogus'], {
        stdout: () => {},
        stderr: (line) => errOut.push(line)
      })
      expect(badCode).toBe(1)
      expect(errOut.join('\n')).toContain('Unknown command')

      const helpOut: string[] = []
      expect(
        await runCli(['--help'], {
          stdout: (line) => helpOut.push(line),
          stderr: () => {}
        })
      ).toBe(0)
      expect(helpOut.join('\n')).toContain('pastebin-prisma')
    })
  })
})
