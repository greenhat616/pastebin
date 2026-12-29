import { revalidateTag } from 'next/cache'

export function pasteCacheTag(id: string) {
  return 'paste-' + id
}

export function invalidatePasteCache(id: string) {
  revalidateTag(pasteCacheTag(id), { expire: 0 })
}
