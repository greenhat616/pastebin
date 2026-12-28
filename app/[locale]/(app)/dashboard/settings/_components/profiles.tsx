'use client'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { providers } from '@/libs/auth/providers'
import type { SafePasskeyDTO, SafeUserProfileDTO } from '@/libs/dal/user'
import { Card, Heading, useDisclosure } from '@chakra-ui/react'
import { SSOButton } from './button'
import { ProfileForm } from './form'
import { ChangePasswordModal, ManagePasskeysModal } from './modal'

export type SafeUserProfile = SafeUserProfileDTO

type ProfilesProps = {
  user: SafeUserProfile
  ssos: ((typeof providers)[0] & {
    connected: boolean
    linkedAccountId?: string
  })[]
  passkeysPromise: Promise<SafePasskeyDTO[]>
}

export default function Profiles({
  user,
  ssos,
  passkeysPromise
}: ProfilesProps) {
  const {
    open: isManagePasskeysModalOpen,
    onClose: onManagePasskeysModalClose,
    onOpen: onManagePasskeysModalOpen
  } = useDisclosure()
  const {
    open: isChangePasswordModalOpen,
    onClose: onChangePasswordModalClose,
    onOpen: onChangePasswordModalOpen
  } = useDisclosure()

  return (
    <>
      <ManagePasskeysModal
        key={
          isManagePasskeysModalOpen
            ? 'manage-passkey-open'
            : 'manage-passkey-close'
        }
        isOpen={isManagePasskeysModalOpen}
        onClose={onManagePasskeysModalClose}
        userEmail={user.email}
        passkeysPromise={passkeysPromise}
      />
      <ChangePasswordModal
        key={
          isChangePasswordModalOpen
            ? 'change-password-open'
            : 'change-password-close'
        }
        isOpen={isChangePasswordModalOpen}
        onClose={onChangePasswordModalClose}
        userEmail={user.email}
      />
      <Card.Root variant="outline" rounded="16px">
        <Card.Header>
          <Heading size="md">Profiles</Heading>
        </Card.Header>
        <Card.Body pt="0">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
            <ProfileForm
              defaultValues={{
                name: user.name || '',
                email: user.email,
                website: user.website || undefined,
                bio: user.bio || undefined
              }}
            />
            <div className="grid content-start gap-4">
              <div className="flex items-center justify-center mt-0 md:-mt-10">
                <Avatar
                  size="xl"
                  name={user.name || ''}
                  src={user.avatarUrl}
                  draggable={false}
                />
              </div>
              <div className="flex flex-col gap-3">
                <Button onClick={onChangePasswordModalOpen}>
                  Change Password
                </Button>
                <Button onClick={onManagePasskeysModalOpen}>
                  Manage Passkeys
                </Button>
              </div>
              <h4 className="mt-2 font-medium text-xl">SSO</h4>
              <div className="flex flex-col gap-3">
                {ssos.map((sso) => (
                  <SSOButton key={sso.id} sso={sso} userEmail={user.email} />
                ))}
              </div>
            </div>
          </div>
        </Card.Body>
      </Card.Root>
    </>
  )
}
