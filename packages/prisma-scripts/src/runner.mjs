import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export function detectRuntime() {
  if (typeof globalThis.Bun !== 'undefined') return 'bun'
  if (typeof globalThis.Deno !== 'undefined') return 'deno'
  return 'node'
}

/**
 * Resolve the Prisma CLI entry point cleanly across Node, Bun, Deno, Windows, and Unix.
 * Prefers invoking Prisma's JS entry directly with the current runtime executable to
 * avoid shell escaping issues and Node DEP0190 warnings on Windows.
 */
export function resolvePrismaInvocation(rootDir, prismaArgs) {
  const prismaJsEntry = path.join(
    rootDir,
    'node_modules',
    'prisma',
    'build',
    'index.js'
  )
  if (fs.existsSync(prismaJsEntry)) {
    const runtime = detectRuntime()
    if (runtime === 'deno') {
      return {
        command: process.execPath,
        args: ['run', '-A', prismaJsEntry, ...prismaArgs],
        shell: false
      }
    }
    return {
      command: process.execPath,
      args: [prismaJsEntry, ...prismaArgs],
      shell: false
    }
  }

  const binName = process.platform === 'win32' ? 'prisma.cmd' : 'prisma'
  const localBin = path.join(rootDir, 'node_modules', '.bin', binName)
  if (fs.existsSync(localBin)) {
    return {
      command: localBin,
      args: prismaArgs,
      shell: process.platform === 'win32'
    }
  }

  return {
    command: binName,
    args: prismaArgs,
    shell: process.platform === 'win32'
  }
}

export function spawnPrisma({ rootDir, prismaArgs, env, spawnImpl = spawn }) {
  const invocation = resolvePrismaInvocation(rootDir, prismaArgs)
  return new Promise((resolve, reject) => {
    const child = spawnImpl(invocation.command, invocation.args, {
      cwd: rootDir,
      env,
      stdio: 'inherit',
      shell: invocation.shell
    })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      if (signal) {
        reject(new Error(`Prisma exited with signal ${signal}`))
        return
      }
      resolve(code ?? 1)
    })
  })
}
