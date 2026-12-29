// Run after migrating and building against an empty, disposable local
// pesto_bootstrap_test DB. No real OAuth or email credentials are needed.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import next from 'next'
import pg from 'pg'
import en from '../messages/en.json' with { type: 'json' }
import zh from '../messages/zh-CN.json' with { type: 'json' }

const url = new URL(process.env.PG_URL)
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname))
assert.equal(url.pathname, '/pesto_bootstrap_test')
assert.equal(url.search, '')
const db = new pg.Pool({ connectionString: url.href })
const migration = await readFile(
  new URL(
    '../prisma/postgresql/migrations/20261229140000_bootstrap_admin/migration.sql',
    import.meta.url
  ),
  'utf8'
)

// Keep upgrade fixtures in an independent schema, including the trigger.
async function checkUpgrades() {
  const schema = 'upgrade_' + randomUUID().replaceAll('-', '')
  const client = await db.connect()
  try {
    await client.query('CREATE SCHEMA ' + schema)
    await client.query('SET search_path TO ' + schema)
    await client.query('CREATE TABLE users (LIKE public.users INCLUDING ALL)')
    await client.query(`INSERT INTO users
      (id, email, created_at, updated_at, is_suspend, deleted_at, role)
      VALUES
      ('deleted','d', '2001-01-01',now(),false,now(),100),
      ('suspended','s','2001-01-01',now(),true,NULL,100),
      ('b','b','2002-01-01',now(),false,NULL,1),
      ('a','a','2002-01-01',now(),false,NULL,1),
      ('later','l','2003-01-01',now(),false,NULL,1)`)
    const admins = async () =>
      (
        await client.query(
          'SELECT id FROM users WHERE role=100 AND NOT is_suspend AND deleted_at IS NULL'
        )
      ).rows
    await client.query(migration)
    await client.query(migration)
    assert.deepEqual(await admins(), [{ id: 'a' }])
    await client.query(
      "UPDATE users SET role=CASE WHEN id='later' THEN 100 ELSE 1 END"
    )
    await client.query(migration)
    assert.deepEqual(await admins(), [{ id: 'later' }])
    await client.query('UPDATE users SET is_suspend=true, role=1')
    await client.query(migration)
    assert.deepEqual(await admins(), [])
    await client.query(
      "INSERT INTO users (id,email,updated_at,role) VALUES ('new','n',now(),100)"
    )
    assert.deepEqual(await admins(), [])
    await client.query('UPDATE users SET deleted_at=now()')
    await client.query(
      "INSERT INTO users (id,email,updated_at) VALUES ('reset','r',now())"
    )
    assert.deepEqual(await admins(), [{ id: 'reset' }])
    console.log(
      'Upgrade, replay, existing admin, suspension and soft deletion passed'
    )
  } finally {
    await client.query('ROLLBACK')
    await client.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    client.release(true)
  }
}

async function checkRace() {
  // Start a registration and keep the insert open. The other contenders
  // must wait for its rollback, then exactly one may take the first role.
  const client = await db.connect()
  const insert =
    'INSERT INTO users (id,email,updated_at,role) VALUES ($1,$1,now(),100) RETURNING role'
  const ids = Array.from({ length: 8 }, () => randomUUID())
  try {
    await client.query('BEGIN')
    assert.equal((await client.query(insert, [randomUUID()])).rows[0].role, 100)
    const pending = Promise.all(ids.map((id) => db.query(insert, [id])))
    try {
      for (let i = 0; i < 100; i++) {
        const waiting = await client.query(
          "SELECT FROM pg_locks WHERE locktype='advisory' AND NOT granted AND objid='public.users'::regclass AND database=(SELECT oid FROM pg_database WHERE datname=current_database())"
        )
        if (waiting.rowCount === ids.length) break
        if (i === 99)
          assert.fail('registrations did not wait on the bootstrap lock')
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
    } finally {
      await client.query('ROLLBACK')
    }
    const roles = (await pending)
      .map((r) => r.rows[0].role)
      .sort((a, b) => a - b)
    assert.deepEqual(roles, [1, 1, 1, 1, 1, 1, 1, 100])
    console.log('Rollback and eight concurrent inserts passed')
  } finally {
    client.release(true)
    await db.query('DELETE FROM users WHERE id=ANY($1)', [ids])
  }
}

async function checkSite() {
  const marker = randomUUID()
  const emails = Array.from(
    { length: 2 },
    (_, i) => marker + i + '@example.com'
  )
  process.env.NODE_ENV = 'production'
  process.env.CRON_TASK_TOKEN = process.env.CRON_SECRET = randomUUID()
  const app = next({ dev: false, hostname: '127.0.0.1' })
  const server = createServer(app.getRequestHandler())
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    process.env.BETTER_AUTH_URL = origin
    await app.prepare()
    const visit = (path) =>
      fetch(origin + path, {
        redirect: 'manual',
        signal: AbortSignal.timeout(15000)
      })
    // Cookie-only routing happens before the sign-in layout checks setup.
    const dashboard = await visit('/dashboard')
    assert.equal(dashboard.status, 307)
    const signin = new URL(dashboard.headers.get('location'), origin)
    assert.equal(signin.pathname, '/auth/signin')
    assert.equal(signin.searchParams.get('callbackUrl'), '/dashboard')
    for (const path of [
      '/',
      '/about',
      signin.pathname + signin.search,
      '/auth/error',
      '/auth/password/reset',
      '/auth/password/reset/test-token'
    ]) {
      const res = await visit(path)
      if (res.status === 307) {
        assert.equal(
          new URL(res.headers.get('location'), origin).pathname,
          '/auth/signup',
          path
        )
      } else {
        // Next emits a refresh tag when the root shell has already streamed.
        assert.equal(res.status, 200, path)
        assert.match(
          await res.text(),
          /<meta [^>]*http-equiv="refresh"[^>]*content="\d+;url=\/auth\/signup"/i,
          path
        )
      }
    }
    const signup = async (locale) =>
      (
        await fetch(origin + '/auth/signup', {
          headers: {
            'Accept-Language': locale,
            Cookie: 'better-auth.session_token=stale'
          }
        })
      ).text()
    assert.ok((await signup('zh-CN')).includes(zh.auth.signup.firstAdmin))
    assert.ok((await signup('en')).includes(en.auth.signup.firstAdmin))
    const responses = await Promise.all(
      emails.map((email) =>
        fetch(origin + '/api/auth/sign-up/email', {
          method: 'POST',
          headers: { origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Bootstrap',
            email,
            password: randomUUID()
          })
        })
      )
    )
    for (const res of responses) assert.equal(res.status, 200)
    const roles = async () =>
      (await db.query('SELECT role FROM users ORDER BY role')).rows.map(
        (row) => row.role
      )
    assert.deepEqual(await roles(), [1, 100])
    assert.ok(!(await signup('en')).includes(en.auth.signup.firstAdmin))
    await db.query('UPDATE users SET role=1 WHERE email=ANY($1)', [emails])
    const home = await fetch(origin + '/')
    assert.equal(new URL(home.url).pathname, '/')
    assert.ok(
      !(await home.text()).includes('NEXT_REDIRECT;replace;/auth/signup')
    )
    for (const method of ['GET', 'POST']) {
      const res = await fetch(origin + '/api/task', {
        method,
        headers: { Authorization: 'Bearer ' + process.env.CRON_TASK_TOKEN }
      })
      assert.equal(res.status, 200)
      assert.deepEqual(await roles(), [1, 1])
    }
    console.log(
      'Setup redirects, both locales, two concurrent signups and cron after demotion passed'
    )
  } finally {
    server.close()
    await app.close()
    await db.query('DELETE FROM users WHERE email=ANY($1)', [emails])
  }
}

try {
  for (const table of ['users', 'pastes']) {
    assert.equal(
      (await db.query('SELECT FROM ' + table + ' LIMIT 1')).rowCount,
      0,
      'Requires an empty test DB'
    )
  }
  await checkUpgrades()
  await checkRace()
  await checkSite()
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await db.end()
}
