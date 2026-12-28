/**
 * Backwards-compatibility shim for legacy Vercel Install Command:
 * `pnpm i && pnpm db:gen:prod && pnpm cross-env NODE_ENV=production tsx ./scripts/prisma/migrate.ts deploy`
 *
 * Delegates directly to the multi-runtime `@pastebin/prisma-scripts` package.
 * Can be removed once Vercel project Install Command is updated to `pnpm db:migrate:deploy`.
 */
import('@pastebin/prisma-scripts')
  .then(({ runCli }) => runCli(['migrate', ...process.argv.slice(2)]))
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
