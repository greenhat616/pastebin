import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  discoverDrivers,
  findProjectRoot,
  resolveTargetDrivers
} from './drivers.mjs'
import { loadLayeredEnv } from './env.mjs'
import { fmt } from './format.mjs'
import { detectRuntime, spawnPrisma } from './runner.mjs'

const SUPPORTED_COMMANDS = new Set([
  'generate',
  'migrate',
  'push',
  'pull',
  'studio',
  'validate'
])

const SUPPORTED_MIGRATE_ACTIONS = new Set([
  'deploy',
  'dev',
  'status',
  'reset',
  'resolve',
  'diff'
])

export const HELP_TEXT = `Usage: pastebin-prisma <command> [subcommand] [options] [-- prisma-args...]

Commands:
  generate                  Generate Prisma Client
  migrate <action>          Run Prisma migrate (deploy | dev | status | reset | resolve | diff)
  push                      Push schema state to database (prisma db push)
  pull                      Pull schema from database (prisma db pull)
  studio                    Open Prisma Studio
  validate                  Validate Prisma schema

Options:
  -e, --env <mode>          Runtime env mode: development | production | test
  -a, --adapter <name>      Database adapter name (overrides DB_ADAPTER)
  -A, --all                 Run against all discovered Prisma adapters
      --dry-run             Print resolved config and commands without executing
      --cwd <dir>           Project root directory override
  -h, --help                Show this help message
`

/**
 * Parse CLI arguments using node:util parseArgs while preserving any unknown
 * Prisma-specific flags/positionals for passthrough.
 */
export function parseCliArgs(argv) {
  const { tokens } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    tokens: true,
    options: {
      env: { type: 'string', short: 'e' },
      adapter: { type: 'string', short: 'a' },
      all: { type: 'boolean', short: 'A' },
      'dry-run': { type: 'boolean' },
      cwd: { type: 'string' },
      help: { type: 'boolean', short: 'h' }
    }
  })

  const parsed = {
    command: undefined,
    subcommand: undefined,
    envMode: undefined,
    adapter: undefined,
    all: false,
    dryRun: false,
    cwd: undefined,
    help: false,
    passthroughArgs: []
  }

  let passthroughRest = false

  for (const token of tokens) {
    if (passthroughRest) {
      if (token.kind === 'positional') {
        parsed.passthroughArgs.push(token.value)
      } else if (token.kind === 'option') {
        parsed.passthroughArgs.push(token.rawName)
        if (token.value !== undefined) {
          parsed.passthroughArgs.push(String(token.value))
        }
      }
      continue
    }

    if (token.kind === 'option-terminator') {
      passthroughRest = true
      continue
    }

    if (token.kind === 'option') {
      switch (token.name) {
        case 'env':
          parsed.envMode =
            typeof token.value === 'string' ? token.value : undefined
          break
        case 'adapter':
          parsed.adapter =
            typeof token.value === 'string' ? token.value : undefined
          break
        case 'all':
          parsed.all = true
          break
        case 'dry-run':
          parsed.dryRun = true
          break
        case 'cwd':
          parsed.cwd = typeof token.value === 'string' ? token.value : undefined
          break
        case 'help':
          parsed.help = true
          break
        default:
          parsed.passthroughArgs.push(token.rawName)
          if (typeof token.value === 'string') {
            parsed.passthroughArgs.push(token.value)
          }
          break
      }
      continue
    }

    if (token.kind === 'positional') {
      if (!parsed.command) {
        parsed.command = token.value
      } else if (parsed.command === 'migrate' && !parsed.subcommand) {
        parsed.subcommand = token.value
      } else {
        parsed.passthroughArgs.push(token.value)
      }
    }
  }

  return parsed
}

/**
 * Build exact Prisma CLI arguments for a parsed wrapper command.
 */
export function buildPrismaArgs({ command, subcommand, passthroughArgs }) {
  if (!command || !SUPPORTED_COMMANDS.has(command)) {
    throw new Error(
      `Unknown command "${command ?? ''}". Supported commands: ${Array.from(SUPPORTED_COMMANDS).join(', ')}.`
    )
  }

  switch (command) {
    case 'generate':
      return ['generate', ...passthroughArgs]
    case 'validate':
      return ['validate', ...passthroughArgs]
    case 'studio':
      return ['studio', ...passthroughArgs]
    case 'push':
      return ['db', 'push', ...passthroughArgs]
    case 'pull':
      return ['db', 'pull', ...passthroughArgs]
    case 'migrate':
      if (!subcommand || !SUPPORTED_MIGRATE_ACTIONS.has(subcommand)) {
        throw new Error(
          `Invalid migrate subcommand "${subcommand ?? ''}". Expected one of: ${Array.from(SUPPORTED_MIGRATE_ACTIONS).join(', ')}.`
        )
      }
      return ['migrate', subcommand, ...passthroughArgs]
    default:
      throw new Error(`Unsupported command "${command}".`)
  }
}

export async function runCli(argv, io = {}) {
  const stdout = io.stdout ?? ((line) => console.log(line))
  const stderr = io.stderr ?? ((line) => console.error(line))
  const baseEnv = io.env ?? process.env
  const spawnImpl = io.spawnImpl

  let parsed
  try {
    parsed = parseCliArgs(argv)
  } catch (error) {
    stderr(
      `${fmt.red('✗')} ${error instanceof Error ? error.message : String(error)}`
    )
    return 1
  }

  if (parsed.help || !parsed.command) {
    stdout(HELP_TEXT.trimEnd())
    return parsed.help ? 0 : 1
  }

  let prismaArgs
  try {
    prismaArgs = buildPrismaArgs(parsed)
  } catch (error) {
    stderr(
      `${fmt.red('✗')} ${error instanceof Error ? error.message : String(error)}`
    )
    stderr(
      `Run ${fmt.cyan('pastebin-prisma --help')} to see supported commands.`
    )
    return 1
  }

  const rootDir = findProjectRoot(parsed.cwd ?? process.cwd())
  const runtimeEnv = { ...baseEnv }
  let envResult
  try {
    envResult = loadLayeredEnv({
      rootDir,
      mode: parsed.envMode,
      targetEnv: runtimeEnv
    })
  } catch (error) {
    stderr(
      `${fmt.red('✗')} ${error instanceof Error ? error.message : String(error)}`
    )
    return 1
  }

  const drivers = discoverDrivers(rootDir)
  let targetDrivers
  try {
    targetDrivers = resolveTargetDrivers({
      drivers,
      adapter: parsed.adapter,
      env: runtimeEnv,
      all: parsed.all
    })
  } catch (error) {
    stderr(
      `${fmt.red('✗')} ${error instanceof Error ? error.message : String(error)}`
    )
    return 1
  }

  const loadedRelFiles = envResult.loadedFiles.map((f) =>
    path.relative(rootDir, f)
  )
  stdout(
    `${fmt.green('✓')} ${fmt.bold('pastebin-prisma')} (${detectRuntime()}) · env=${fmt.cyan(envResult.mode)} · drivers=${fmt.cyan(targetDrivers.join(', '))}`
  )
  if (loadedRelFiles.length > 0) {
    stdout(`${fmt.gray(`  env files: ${loadedRelFiles.join(', ')}`)}`)
  }

  for (const driver of targetDrivers) {
    const stepEnv = {
      ...runtimeEnv,
      NODE_ENV: envResult.mode,
      DB_ADAPTER: driver
    }
    const displayCmd = `DB_ADAPTER=${driver} prisma ${prismaArgs.join(' ')}`
    if (parsed.dryRun) {
      stdout(`${fmt.yellow('[dry-run]')} ${displayCmd}`)
      continue
    }

    stdout(`${fmt.gray(`  $ ${displayCmd}`)}`)
    const exitCode = await spawnPrisma({
      rootDir,
      prismaArgs,
      env: stepEnv,
      spawnImpl
    })
    if (exitCode !== 0) {
      stderr(
        `${fmt.red('✗')} Prisma command failed for driver "${driver}" with exit code ${exitCode}.`
      )
      return exitCode
    }
  }

  return 0
}
