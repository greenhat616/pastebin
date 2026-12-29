import { compileMiddleware } from '@edgeone/opennextjs-pages/dist/build/functions/middleware/middleware.js'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// OpenNext recreates public pnpm links after copying standalone. Check the
// actual traced files so the project's node_modules cannot hide a missing entry.
for (const specifier of [
  'pg',
  '@prisma/adapter-pg',
  '@prisma/client/runtime/query_compiler_fast_bg.postgresql.mjs',
  '@prisma/client/runtime/query_compiler_fast_bg.postgresql.wasm-base64.mjs'
]) {
  const installed = fileURLToPath(import.meta.resolve(specifier))
  const traced = resolve('.next/standalone', relative(process.cwd(), installed))
  await import(pathToFileURL(traced).href)
}

function directoryBytes(directory) {
  // Count files once, without following pnpm symlinks.
  let bytes = 0
  for (const entry of readdirSync(directory, {
    recursive: true,
    withFileTypes: true
  })) {
    if (entry.isFile())
      bytes += statSync(join(entry.parentPath, entry.name)).size
  }
  return bytes
}

function checkSize(label, bytes, limitMiB) {
  process.stdout.write(`${label}: ${bytes} bytes (budget ${limitMiB} MiB)\n`)
  if (bytes > limitMiB * 1024 ** 2)
    throw new Error(`${label} exceeds ${limitMiB} MiB`)
}

// Rspack's proxy.js alone omits external dependencies. Run the same rebundle
// as OpenNext's post-build hook, reserving 1 MiB for the CLI wrapper and config.
const middleware = await compileMiddleware({ distDir: '.next' })
if (!middleware) throw new Error('Missing Next.js proxy')
checkSize('EdgeOne middleware', Buffer.byteLength(middleware.code), 4)
// A small database driver can fit the byte budget but still require Node APIs.
if (/node_modules\/(?:pg|@prisma\/[^/]+)\//.test(middleware.code)) {
  throw new Error('EdgeOne middleware must not bundle pg or Prisma')
}
checkSize('Next.js standalone', directoryBytes('.next/standalone'), 128)

// Also check the complete packages when running after `edgeone makers build`.
for (const [directory, limit] of [
  ['.edgeone/edge-functions', 5],
  ['.edgeone/cloud-functions/ssr-node', 128]
]) {
  if (existsSync(directory))
    checkSize(directory, directoryBytes(directory), limit)
}
