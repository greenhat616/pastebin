import { revalidateTag } from 'next/cache'
export function commentsTag(id: string) {
  return 'paste-comments-' + id
}
export function invalidatePasteCommentsCache(id: string) {
  revalidateTag(commentsTag(id), { expire: 0 })
}
