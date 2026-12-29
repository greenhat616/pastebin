import { relative, resolve } from 'node:path'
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
