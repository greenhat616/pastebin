export type Search = Record<string, string | string[] | undefined>
type Key = { id: string | bigint; createdAt: Date }

function decodeCursor(scope: string, value: Search[string], numeric: boolean) {
  if (
    typeof value !== 'string' ||
    value.length > 512 ||
    !/^[\w-]+$/.test(value)
  )
    return
  const [key, time, id, ...extra] = Buffer.from(value, 'base64url')
    .toString()
    .split('|')
  if (key !== scope || extra.length || !time || !id) return
  const createdAt = new Date(time)
  if (
    !Number.isFinite(+createdAt) ||
    createdAt.toISOString() !== time ||
    createdAt.getUTCFullYear() < 1 ||
    createdAt.getUTCFullYear() > 9999
  )
    return
  if (
    numeric
      ? !/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n
      : !/^[\w-]{1,128}$/.test(id)
  )
    return
  return { createdAt, id }
}

export function listRequest<const T extends readonly string[]>(
  section: string,
  filters: T,
  params: Search
) {
  const filter: T[number] = filters.find((f) => f === params.filter) ?? 'all'
  const limit =
    typeof params.limit === 'string' && /^[1-9]\d{0,2}$/.test(params.limit)
      ? Math.min(100, Number(params.limit))
      : 25
  const scope = section + ':' + filter
  const numeric = section === 'comments' || section === 'announcements'
  const cursor = decodeCursor(scope, params.cursor, numeric)
  const asOf = new Date()
  function boundary<I extends string | bigint>(parse: (value: string) => I) {
    if (!cursor) return {}
    const { createdAt, id } = cursor
    return {
      OR: [
        { createdAt: { lt: createdAt } },
        { createdAt, id: { lt: parse(id) } }
      ]
    }
  }
  return {
    asOf,
    filter,
    filters,
    limit,
    boundary,
    hasCursor: !!cursor,
    query: {
      orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
      take: limit + 1
    },
    page<R extends Key>(rows: R[]) {
      const last = rows[limit - 1]
      const nextCursor =
        rows.length > limit
          ? Buffer.from(
              [scope, last.createdAt.toISOString(), last.id].join('|')
            ).toString('base64url')
          : null
      return {
        items: rows.slice(0, limit),
        filter,
        filters,
        limit,
        asOf,
        nextCursor,
        hasCursor: !!cursor
      }
    }
  }
}
