import 'server-only'
import { createHash } from 'node:crypto'
import { env } from '@/env.mjs'
import { PasteType } from '@/enums/paste'
import {
  Prisma,
  type Paste,
  type PasteRevision
} from '@/generated/prisma/client'
import { appTable, pasteTable } from '@/libs/prisma/client'
import { visiblePasteWhere } from '@/libs/prisma/visibility'
import type { Content } from '@/libs/validation/paste'
import { pgInline, type BlobEnvelope, type StorageProvider } from './envelope'

type Tx = Prisma.TransactionClient
export const headFields = {
  id: true,
  currentVersion: true,
  syntax: true,
  content: true,
  type: true,
  filenames: true,
  backend: true,
  codec: true,
  dictId: true,
  rawBytes: true,
  sha256: true,
  payload: true
} as const
type Head = Pick<Paste, keyof typeof headFields>
type Revision = Pick<PasteRevision, 'version' | 'content' | 'fileCount'>
type FileFilter =
  { ordinal: number } | { filename: string } | { fileId: string }
type Metadata = Pick<
  PasteRevision,
  | 'pasteId'
  | 'version'
  | 'shortHash'
  | 'title'
  | 'description'
  | 'message'
  | 'syntax'
  | 'authorId'
>
type Source = { version: number; fid: string }
type PreparedRevision = {
  head: Pick<
    Prisma.PasteUncheckedCreateInput,
    | 'filenames'
    | 'content'
    | 'backend'
    | 'codec'
    | 'dictId'
    | 'rawBytes'
    | 'sha256'
    | 'payload'
  >
  append(tx: Tx, metadata: Metadata): Promise<void>
}

// Reads start with an authorized row. Never expose a lookup by bare digest.
// Prepare compression before acquiring writer locks, then append atomically.
export interface PasteContentStore {
  normal(file: Content): Promise<PreparedRevision['head']>
  prepare(files: Content[], stored?: Content[]): Promise<PreparedRevision>
  head(tx: Tx, row: Head, filter?: FileFilter): Promise<Content[]>
  revisions(tx: Tx, pasteId: string, rows: Revision[]): Promise<Content[][]>
  anchors(
    tx: Tx,
    pasteId: string,
    revision: number,
    requested: Source[]
  ): Promise<(Source & { body: string })[]>
}

const clearInline = {
  backend: null,
  codec: null,
  dictId: null,
  rawBytes: null,
  sha256: null,
  payload: null
}
function legacy(files: Content[]) {
  return { ...clearInline, content: files }
}

export function postgresStore(provider: StorageProvider): PasteContentStore {
  async function load(
    tx: Tx,
    pasteId: string,
    versions: number[],
    filter?: FileFilter
  ) {
    const results = new Map<number, Content[]>()
    if (!versions.length) return results
    const entries = await tx.pasteRevisionFile.findMany({
      where: {
        pasteId,
        version: { in: versions },
        revision: { paste: visiblePasteWhere() },
        ...filter
      },
      orderBy: [{ version: 'desc' }, { ordinal: 'asc' }],
      include: { blob: true }
    })
    const decoded = new Map<string, string>()
    for (const { version, fileId, filename, syntax, type, blob } of entries) {
      const key = Buffer.from(blob.sha256).toString('hex')
      let content = decoded.get(key)
      if (content === undefined) {
        content = await provider.decode(blob)
        decoded.set(key, content)
      }
      const files = results.get(version) ?? []
      files.push({
        ...(fileId !== null && { id: fileId }),
        filename,
        syntax,
        type,
        content
      })
      results.set(version, files)
    }
    return results
  }

  return {
    async normal(file) {
      if (env.PASTE_STORAGE_LEGACY_WRITES === 'true') return legacy([file])
      return {
        content: Prisma.DbNull,
        filenames: [file.filename],
        ...(await provider.encode(file.content))
      }
    },
    async prepare(files, stored = []) {
      if (!files.length) throw new Error('Empty snapshot')
      const useLegacy = env.PASTE_STORAGE_LEGACY_WRITES === 'true'
      const unique = new Map<string, BlobEnvelope>()
      const entries: Omit<
        Prisma.PasteRevisionFileCreateManyInput,
        'pasteId' | 'version'
      >[] = []
      if (!useLegacy) {
        // The caller only supplies decoded compact files from this paste.
        // Reuse their addresses without recompressing or sending their bytes.
        // The composite FK still enforces scope when the transaction commits.
        const known = new Set(stored.map((file) => file.content))
        for (const [ordinal, file] of files.entries()) {
          let sha256 = unique.get(file.content)?.sha256
          if (!sha256 && known.has(file.content)) {
            sha256 = createHash('sha256').update(file.content, 'utf8').digest()
          }
          if (!sha256) {
            const blob = await provider.encode(file.content)
            unique.set(file.content, blob)
            sha256 = blob.sha256
          }
          entries.push({
            ordinal,
            fileId: file.id ?? null,
            filename: file.filename ?? '',
            syntax: file.syntax,
            type: file.type ?? PasteType.Normal,
            sha256
          })
        }
      }
      return {
        head: useLegacy
          ? legacy(files)
          : {
              ...clearInline,
              content: Prisma.DbNull,
              filenames: files.map((file) => file.filename ?? '')
            },
        async append(tx, metadata) {
          const { pasteId, version } = metadata
          await tx.pasteRevision.create({
            data: {
              ...metadata,
              fileCount: files.length,
              content: useLegacy ? files : Prisma.DbNull
            },
            select: { id: true }
          })
          if (useLegacy) return
          if (unique.size)
            await tx.contentBlob.createMany({
              data: Array.from(unique.values(), (blob) => ({
                pasteId,
                ...blob
              })),
              skipDuplicates: true
            })
          await tx.pasteRevisionFile.createMany({
            data: entries.map((entry) => ({ pasteId, version, ...entry }))
          })
        }
      }
    },
    async head(tx, row, filter) {
      if (Array.isArray(row.content)) return row.content as Content[]
      if (row.content !== null) return []
      if (row.type === PasteType.Normal) {
        const { backend, codec, rawBytes, sha256, payload, dictId } = row
        if (!backend || !codec || rawBytes === null || !sha256 || !payload)
          return []
        const content = await provider.decode({
          backend,
          codec,
          dictId,
          rawBytes,
          sha256,
          payload
        })
        return [
          { type: PasteType.Normal, syntax: row.syntax, filename: '', content }
        ]
      }
      const result = await load(tx, row.id, [row.currentVersion], filter)
      const files = result.get(row.currentVersion) ?? []
      if (!filter && files.length !== row.filenames.length) return []
      return files
    },
    async revisions(tx, pasteId, rows) {
      const versions = rows
        .filter((row) => row.content === null)
        .map((row) => row.version)
      const snapshots = await load(tx, pasteId, versions)
      return rows.map((row) => {
        if (Array.isArray(row.content)) return row.content as Content[]
        const files = snapshots.get(row.version)
        if (!files || files.length !== row.fileCount)
          throw new Error('Missing revision files')
        return files
      })
    },
    async anchors(tx, pasteId, revision, requested) {
      // One bounded projection covers legacy and compact snapshots. For the
      // latter only matching file payloads cross the database connection.
      const rows = await tx.$queryRaw<
        (Source & BlobEnvelope & { body: string | null })[]
      >`
        WITH selected AS MATERIALIZED (
          SELECT r.version, r.content, array_agg(wanted.fid) AS ids
          FROM jsonb_to_recordset(${JSON.stringify(requested)}::jsonb) AS wanted(version int, fid text)
          JOIN ${appTable('paste_revisions')} r
            ON r.paste_id = ${pasteId} AND r.version = wanted.version
          JOIN ${pasteTable()} p ON p.id = r.paste_id
          WHERE p.deleted_at IS NULL AND (p.expired_at IS NULL OR p.expired_at > ${new Date()})
            AND p.current_version = ${revision}
          GROUP BY r.id
        )
        SELECT s.version, f.file_id AS fid, NULL::text AS body, b.backend,b.codec,
          b.dict_id AS "dictId",b.raw_bytes AS "rawBytes",b.sha256,b.payload
        FROM selected s JOIN ${appTable('paste_revision_files')} f
          ON f.paste_id=${pasteId} AND f.version=s.version AND f.file_id=ANY(s.ids)
        JOIN ${appTable('content_blobs')} b ON b.paste_id=f.paste_id AND b.sha256=f.sha256
        WHERE s.content IS NULL
        UNION ALL
        SELECT version,file->>'id',file->>'content',NULL,NULL,NULL,NULL,NULL,NULL
        FROM selected CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(content) = 'array' THEN content ELSE '[]'::jsonb END
        ) AS f(file)
        WHERE file->>'id'=ANY(ids) AND file->>'content' IS NOT NULL`
      const result = []
      for (const row of rows)
        result.push({
          version: row.version,
          fid: row.fid,
          body: row.body ?? (await provider.decode(row))
        })
      return result
    }
  }
}

export const pasteContentStore = postgresStore(pgInline)
