import 'server-only'
import { env } from '@/env.mjs'
import { IntlClientProvider } from '@/components/server-provider'
import Discussion from '@/components/comments/Discussion'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import { getPasteComments } from '@/libs/dal/comments'
import { getMessages } from 'next-intl/server'
import type {
  CommentProviderAdapter,
  CommentsSlotProps,
  CommentProviderId
} from './types'

function inactive(id: CommentProviderId): CommentProviderAdapter {
  return {
    id,
    displayName: id,
    capabilities: {
      supportsThreads: false,
      supportsMentions: false,
      supportsNotifications: false,
      supportsMarkdownWysiwyg: false,
      supportsFileAnchor: false,
      supportsLineComments: false,
      supportsResolveThread: false
    },
    resolvePublicConfig: () => null,
    renderSlot: () => null
  }
}
const providers: Record<CommentProviderId, CommentProviderAdapter> = {
  none: inactive('none'),
  artalk: inactive('artalk'),
  giscus: inactive('giscus'),
  custom: inactive('custom'),
  builtin: {
    id: 'builtin',
    displayName: 'Pesto',
    capabilities: {
      supportsThreads: true,
      supportsMentions: true,
      supportsNotifications: true,
      supportsMarkdownWysiwyg: true,
      supportsFileAnchor: true,
      supportsLineComments: true,
      supportsResolveThread: true
    },
    resolvePublicConfig: () => ({}),
    async renderSlot(props) {
      const viewer = await getCurrentActiveUser()
      const items = await getPasteComments(props.pasteId, viewer?.id)
      if (!items) return null
      const messages = await getMessages()
      return (
        <IntlClientProvider
          locale={props.locale}
          messages={{ comments: messages.comments, errors: messages.errors }}
        >
          <Discussion
            key={props.pasteId}
            pasteId={props.pasteId}
            revision={props.currentRevision}
            files={props.files.filter((f) => !!f.filename)}
            items={items}
            signedIn={!!viewer}
          />
        </IntlClientProvider>
      )
    }
  }
}
export function builtinEnabled() {
  return (env.COMMENTS_PROVIDER ?? 'builtin') === 'builtin'
}
export async function CommentsSlot(props: CommentsSlotProps) {
  const provider = providers[env.COMMENTS_PROVIDER ?? 'builtin']
  return provider?.renderSlot(props) ?? null
}
