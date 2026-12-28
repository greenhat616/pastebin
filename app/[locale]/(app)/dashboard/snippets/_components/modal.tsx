import { CreateNormalSnippet } from '@/components/form'
import {
  DialogBody,
  DialogCloseTrigger,
  DialogContent,
  DialogHeader,
  DialogRoot,
  DialogTitle
} from '@/components/ui/dialog'
import 'client-only'

type ModalProps = {
  open: boolean
  onClose: () => void
}

export interface CreateSnippetModalProps extends ModalProps {
  nickname?: string
  onSuccess?: (pasteID: string) => void
}

export function CreateSnippetModal({
  onClose,
  open: isOpen,
  nickname,
  onSuccess
}: CreateSnippetModalProps) {
  return (
    <DialogRoot
      onOpenChange={(e) => {
        if (!e.open) onClose()
      }}
      open={isOpen}
      placement="center"
      motionPreset="slide-in-bottom"
    >
      <DialogContent
        bg="bg.panel"
        borderWidth="1px"
        borderColor="border"
        rounded="xl"
        shadow="xl"
        maxWidth={{
          sm: '90%',
          md: '66.6%',
          lg: '50%'
        }}
      >
        <DialogHeader>
          <DialogTitle>Create snippet</DialogTitle>
        </DialogHeader>
        <DialogCloseTrigger />
        <DialogBody>
          <CreateNormalSnippet
            variant="plain"
            defaultNickname={nickname}
            onSuccess={onSuccess}
          />
        </DialogBody>
      </DialogContent>
    </DialogRoot>
  )
}
