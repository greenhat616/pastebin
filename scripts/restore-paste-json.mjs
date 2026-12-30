// Node 24 maintenance command for a pre-compact application rollback.
// Stop compact writers first. Never remove manifests or blobs here.
import { Client } from 'pg'
import { resolvePgConnectionConfig } from '../libs/prisma/connection.ts'
import { pgInline } from '../libs/storage/envelope.ts'

const apply = process.argv.includes('--apply')
if (apply && process.env.PASTE_STORAGE_LEGACY_WRITES !== 'true') {
  throw new Error('Enable legacy writes on all instances before restoring JSON')
}
const { poolConfig, schema } = resolvePgConnectionConfig(
  process.env.PG_DIRECT_URL || process.env.PG_URL,
  { strict: true, pgSslModeEnv: process.env.PGSSLMODE }
)
const db = new Client(poolConfig)

async function snapshot(row) {
  if (row.inline_payload) {
    const content = await pgInline.decode({
      backend: row.inline_backend,
      codec: row.inline_codec,
      dictId: row.inline_dict_id,
      rawBytes: row.inline_raw_bytes,
      sha256: row.inline_sha256,
      payload: row.inline_payload
    })
    return [{ filename: '', type: row.type, syntax: row.syntax, content }]
  }
  if (row.current_version !== undefined) {
    const {
      rows: [latest]
    } = await db.query(
      'SELECT content FROM paste_revisions WHERE paste_id=$1 AND version=$2',
      [row.id, row.current_version]
    )
    if (!Array.isArray(latest?.content) || !latest.content.length)
      throw new Error('Missing current revision')
    return latest.content
  }
  const { rows } = await db.query(
    `SELECT f.ordinal, f.file_id, f.filename, f.syntax, f.type, b.backend,
       b.codec, b.dict_id AS "dictId", b.raw_bytes AS "rawBytes", b.sha256, b.payload
     FROM paste_revision_files f JOIN content_blobs b USING (paste_id, sha256)
     WHERE f.paste_id=$1 AND f.version=$2 ORDER BY f.ordinal`,
    [row.paste_id, row.version]
  )
  if (!rows.length || rows.length !== row.file_count)
    throw new Error('Incomplete revision')
  const files = []
  for (const file of rows) {
    if (file.ordinal !== files.length) throw new Error('Invalid file order')
    files.push({
      ...(file.file_id !== null && { id: file.file_id }),
      filename: file.filename,
      syntax: file.syntax,
      type: file.type,
      content: await pgInline.decode(file)
    })
  }
  return files
}

async function restore(table) {
  let cursor = null
  while (true) {
    await db.query('BEGIN')
    try {
      const {
        rows: [row]
      } = await db.query(
        `SELECT * FROM ${table} WHERE content IS NULL AND ($1::text IS NULL OR id > $1)
         ORDER BY id LIMIT 1 FOR UPDATE`,
        [cursor]
      )
      if (!row) {
        await db.query('COMMIT')
        return
      }
      const content = await snapshot(row)
      const clear =
        table === 'pastes'
          ? ', inline_backend=NULL, inline_codec=NULL, inline_dict_id=NULL, inline_raw_bytes=NULL, inline_sha256=NULL, inline_payload=NULL'
          : ''
      await db.query(
        `UPDATE ${table} SET content=$2::jsonb${clear} WHERE id=$1`,
        [row.id, JSON.stringify(content)]
      )
      await db.query('COMMIT')
      cursor = row.id
    } catch (error) {
      await db.query('ROLLBACK')
      throw error
    }
  }
}

await db.connect()
try {
  await db.query(
    `SET search_path TO pg_catalog, "${schema.replaceAll('"', '""')}"`
  )
  await db.query("SET lock_timeout = '3s'")
  const tables = ['paste_revisions', 'pastes']
  if (apply) for (const table of tables) await restore(table)
  for (const table of tables) {
    const {
      rows: [row]
    } = await db.query(
      `SELECT count(*) AS remaining FROM ${table} WHERE content IS NULL`
    )
    process.stdout.write(`${table}: ${row.remaining} compact rows remaining\n`)
    if (apply && row.remaining !== '0') process.exitCode = 1
  }
} finally {
  await db.end()
}
