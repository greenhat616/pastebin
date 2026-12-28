import type { spawn } from 'node:child_process'

export type RuntimeMode = 'development' | 'production' | 'test'

export interface ParsedCliArgs {
  command?: string
  subcommand?: string
  envMode?: string
  adapter?: string
  all: boolean
  dryRun: boolean
  cwd?: string
  help: boolean
  passthroughArgs: string[]
}

export interface RunCliIo {
  stdout?: (line: string) => void
  stderr?: (line: string) => void
  env?: Record<string, string | undefined>
  spawnImpl?: typeof spawn
}

export const HELP_TEXT: string

export function resolveRuntimeMode(input?: string): RuntimeMode
export function parseDotEnv(content: string): Record<string, string>
export function getEnvFileCandidates(
  rootDir: string,
  mode: RuntimeMode
): string[]
export function loadLayeredEnv(options: {
  rootDir: string
  mode?: string
  targetEnv?: Record<string, string | undefined>
}): { mode: RuntimeMode; loadedFiles: string[] }

export function findProjectRoot(startDir?: string): string
export function discoverDrivers(rootDir: string): string[]
export function resolveTargetDrivers(options: {
  drivers: string[]
  adapter?: string
  env?: Record<string, string | undefined>
  all?: boolean
  defaultAdapter?: string
}): string[]

export function detectRuntime(): 'node' | 'bun' | 'deno'
export function resolvePrismaInvocation(
  rootDir: string,
  prismaArgs: string[]
): { command: string; args: string[]; shell: boolean }
export function spawnPrisma(options: {
  rootDir: string
  prismaArgs: string[]
  env: NodeJS.ProcessEnv
  spawnImpl?: typeof spawn
}): Promise<number>

export function parseCliArgs(argv: string[]): ParsedCliArgs
export function buildPrismaArgs(parsed: {
  command?: string
  subcommand?: string
  passthroughArgs: string[]
}): string[]
export function runCli(argv: string[], io?: RunCliIo): Promise<number>
