// After pnpm build, use an isolated local pesto_metadata_test database with
// the application schema and pg_stat_statements enabled. Run without other traffic.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { JSDOM } from 'jsdom'
import next from 'next'
import pg from 'pg'

process.env.NODE_ENV = 'production'
process.env.ADMIN_CONSOLE_ENABLED = 'true'
const url = new URL(process.env.PG_URL)
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname))
assert.equal(url.pathname, '/pesto_metadata_test')
assert.equal(url.search, '')
const db = new pg.Client({ connectionString: url.href })
const app = next({ dev: false, hostname: '127.0.0.1' })
const server = createServer(app.getRequestHandler())
const id = randomUUID()
const marker = 'metadata-' + id
const path = '/v/' + id
const file = {
  type: 1,
  syntax: 'typescript',
  filename: '',
  content: 'const sample = 42'
}
const missing = [
  'Page Not Found · Pesto',
  'This page does not exist or is no longer available.'
]

async function reads() {
  const { rows } = await db.query(`SELECT coalesce(sum(calls),0) AS n
    FROM pg_stat_statements WHERE dbid = (SELECT oid FROM pg_database WHERE datname=current_database())
    -- The comments slot separately selects only the owner ID.
    AND query LIKE 'SELECT %"pastes"."content"%FROM "public"."pastes" WHERE %'`)
  return Number(rows[0].n)
}

async function check(
  route,
  expected,
  { locale = 'en', bot = false, publicCard = false } = {}
) {
  const before = route === path ? await reads() : null
  const start = performance.now()
  const response = await fetch(
    'http://127.0.0.1:' + server.address().port + route,
    {
      headers: {
        'Accept-Language': locale,
        'User-Agent': bot ? 'Twitterbot/1.0' : 'Mozilla/5.0'
      }
    }
  )
  const html = await response.text()
  const elapsed = Math.round(performance.now() - start)
  const { document } = new JSDOM(html).window
  const value = (selector) =>
    document.querySelector(selector)?.getAttribute('content')
  const title = document.title
  const description = value('meta[name=description]')
  const count = before === null ? null : (await reads()) - before
  console.log(
    route,
    locale,
    bot ? 'crawler' : 'browser',
    response.status,
    title,
    count === null ? '' : count + ' content read(s)',
    elapsed + 'ms'
  )
  assert.equal(document.querySelectorAll('title').length, 1)
  if (bot) assert.ok(document.head.querySelector('title'))
  assert.equal(title, expected[0])
  if (expected[1]) assert.equal(description, expected[1])
  if (!publicCard) assert.match(value('meta[name=robots]') ?? '', /noindex/)
  for (const [name, expectedValue] of [
    ['title', title],
    ['description', description]
  ]) {
    for (const selector of [
      'property="og:' + name + '"',
      'name="twitter:' + name + '"'
    ]) {
      assert.equal(
        value('meta[' + selector + ']'),
        publicCard ? expectedValue : undefined
      )
    }
  }
  if (before !== null) {
    assert.equal(count, 1, 'Paste reads per request')
    assert.doesNotMatch(
      response.headers.get('cache-control') ?? '',
      /\bpublic\b|s-maxage=[1-9]/
    )
    if (expected[0] !== marker + ' · Pesto') assert.ok(!html.includes(marker))
  }
}

async function checkConsole(origin) {
  const email = id + '-reader@example.com'
  const signup = await fetch(origin + '/api/auth/sign-up/email', {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Test reader', password: randomUUID() })
  })
  assert.equal(signup.status, 200)
  const cookie = signup.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ')
  assert.ok(cookie)
  const get = async (path, locale = 'en', signedIn = true) => {
    const res = await fetch(origin + path, {
      redirect: 'manual',
      headers: {
        'Accept-Language': locale,
        ...(signedIn && { cookie })
      }
    })
    assert.equal(res.headers.get('x-robots-tag'), 'noindex')
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
    const cache = res.headers.get('cache-control') ?? ''
    for (const directive of [
      'private',
      'no-store',
      'max-age=0',
      'must-revalidate'
    ])
      assert.ok(cache.includes(directive), path + ' ' + cache)
    return { status: res.status, html: await res.text() }
  }
  assert.equal((await get('/admin', 'en', false)).status, 307)
  assert.equal((await get('/api/admin/missing')).status, 404)
  const deny = async () => {
    const { status, html } = await get('/admin/users')
    assert.ok(
      status === 404 ||
        html.includes('NEXT_HTTP_ERROR_FALLBACK;404') ||
        html.includes('NEXT_REDIRECT')
    )
    assert.ok(!html.includes('data-admin-section'))
  }
  await deny()
  const setRole = (role, suspend = false) =>
    db.query('UPDATE users SET role=$1,is_suspend=$2 WHERE email=$3', [
      role,
      suspend,
      email
    ])
  await setRole(777)
  await deny()
  await setRole(100)
  const publicBody = 'notice-' + id
  await db.query(
    'INSERT INTO announcements(title,content,starts_at,updated_at) VALUES ($1,$2,now(),now())',
    ['announcement-' + id, publicBody]
  )
  assert.ok(
    (await (await fetch(origin + '/about')).text()).includes(publicBody)
  )
  for (const [route, en, zh] of [
    ['', 'Admin Overview', '管理总览'],
    ['/users', 'User Management', '用户管理'],
    ['/pastes', 'Snippet Management', '片段管理'],
    ['/comments', 'Comment Management', '评论管理'],
    ['/announcements', 'Announcements', '站点公告'],
    ['/system', 'System', '系统'],
    ['/system/mail', 'System', '系统'],
    ['/system/display', 'System', '系统'],
    ['/system/captcha', 'System', '系统']
  ]) {
    for (const [lang, title] of [
      ['en', en],
      ['zh-CN', zh]
    ]) {
      const { html, status } = await get('/admin' + route, lang)
      assert.equal(status, 200)
      const doc = new JSDOM(html).window.document
      assert.equal(doc.title, title + ' · Pesto')
      assert.match(
        doc.querySelector('meta[name=robots]')?.content ?? '',
        /noindex/
      )
      assert.ok(doc.querySelector('[data-admin-section]'), route)
      assert.ok(!html.includes(id + '@example.invalid'))
      assert.ok(!html.includes(publicBody))
    }
  }
  await setRole(1)
  await deny()
  await setRole(100, true)
  await deny()
  console.log(
    'Admin pages, both locales, headers, guest, member, unknown role, demotion and suspension passed'
  )
}

await db.connect()
try {
  // Prisma stores DateTime as UTC in timestamp columns without a time zone.
  await db.query("SET TIME ZONE 'UTC'")
  // The ordinary site is only available after first-run registration.
  await db.query(
    `INSERT INTO users (id, email, updated_at) VALUES ($1, $2, now())`,
    [id, id + '@example.invalid']
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  process.env.BETTER_AUTH_URL = origin
  await app.prepare()
  await checkConsole(origin)
  await check('/', ['New Snippet · Pesto'], { publicCard: true })
  await check('/about', ['关于 · Pesto'], {
    locale: 'zh-CN',
    publicCard: true,
    bot: true
  })
  await check('/dashboard', ['Sign In · Pesto'])
  // Gist's auth guard redirects inside Suspense after the initial HTML.
  await check('/gist', ['Gist Workspace · Pesto'], { bot: true })
  await check('/auth/error', ['Authentication Failed · Pesto'])
  await check('/auth/signin', ['Sign In · Pesto'])
  await check('/auth/signup', ['注册 · Pesto'], { locale: 'zh-CN' })
  await check('/auth/password/reset', ['Forgot Password · Pesto'])
  await check('/auth/password/reset?token=', ['Forgot Password · Pesto'])
  await check('/auth/password/reset?token=a&token=b', [
    'Forgot Password · Pesto'
  ])
  await check('/auth/password/reset?token=demo', ['Reset Password · Pesto'])
  await check('/auth/password/reset/demo', ['重置密码 · Pesto'], {
    locale: 'zh-CN'
  })
  await check('/missing-page', missing, { bot: true })

  await db.query(
    `INSERT INTO pastes (id,title,description,poster,content,updated_at)
    VALUES ($1,$2,$3,'test',$4,now())`,
    [id, marker, marker + ' description', JSON.stringify([file])]
  )
  const active = [marker + ' · Pesto', marker + ' description']
  await check(path, active)
  await check(path, active, { bot: true })
  // Mutate the database directly, deliberately bypassing tag invalidation.
  await db.query('UPDATE pastes SET expired_at=now() WHERE id=$1', [id])
  await check(path, missing)
  await db.query(
    'UPDATE pastes SET expired_at=NULL, deleted_at=now() WHERE id=$1',
    [id]
  )
  await check(path, missing, { bot: true })
  await check(path, ['找不到页面 · Pesto', '此页面不存在或已不可用。'], {
    locale: 'zh-CN'
  })
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await db.query('DELETE FROM announcements WHERE title=$1', [
    'announcement-' + id
  ])
  await db.query('DELETE FROM users WHERE email=$1', [
    id + '-reader@example.com'
  ])
  await db.query('DELETE FROM pastes WHERE id=$1 AND title=$2', [id, marker])
  await db.query('DELETE FROM users WHERE id=$1 AND email=$2', [
    id,
    id + '@example.invalid'
  ])
  await db.end()
  server.close()
  await app.close()
}
