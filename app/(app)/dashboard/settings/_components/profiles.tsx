'use client'

import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import type { SafePasskeyDTO, SafeUserProfileDTO } from '@/libs/dal/user'
import {
  Badge,
  Box,
  Card,
  Flex,
  Grid,
  Heading,
  Separator,
  Stack,
  Text,
  useDisclosure
} from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import {
  HiOutlineChevronRight,
  HiOutlineInformationCircle,
  HiOutlineKey,
  HiOutlineLockClosed
} from 'react-icons/hi2'
import { SSOButton, type SSO } from './button'
import { ProfileForm, type ProfileFormProps } from './form'
import { ChangePasswordModal, ManagePasskeysModal } from './modal'

export type SafeUserProfile = SafeUserProfileDTO

type ProfilesProps = Pick<ProfileFormProps, 'verification'> & {
  user: SafeUserProfile
  ssos: SSO[]
  passkeysPromise: Promise<SafePasskeyDTO[]>
}

export default function Profiles({
  user,
  verification,
  ssos,
  passkeysPromise
}: ProfilesProps) {
  const t = useTranslations('dashboard.settings')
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

  const linkedCount = ssos.filter((sso) => sso.connected).length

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
      <Card.Root
        variant="outline"
        bg="bg.panel"
        borderColor="border"
        rounded="xl"
        shadow="xs"
      >
        <Card.Header>
          <Heading size="md">{t('profiles.title')}</Heading>
          <Text fontSize="sm" color="fg.muted" mt="1">
            {t('profiles.description')}
          </Text>
        </Card.Header>
        <Card.Body pt="2">
          <Grid
            templateColumns={{
              base: '1fr',
              md: 'minmax(0, 1.2fr) minmax(276px, 0.85fr)'
            }}
            gap={{ base: 6, md: 8 }}
            alignItems="start"
          >
            <ProfileForm
              verification={verification}
              defaultValues={{
                name: user.name || '',
                email: user.email,
                website: user.website || undefined,
                bio: user.bio || undefined
              }}
            />

            <Box
              borderLeftWidth={{ base: 0, md: '1px' }}
              borderTopWidth={{ base: '1px', md: 0 }}
              borderColor="border"
              pl={{ base: 0, md: 7 }}
              pt={{ base: 6, md: 0 }}
            >
              <Flex direction="column" align="center" textAlign="center" pb="5">
                <Avatar
                  size="2xl"
                  colorPalette="teal"
                  variant="subtle"
                  name={user.name || user.email}
                  src={user.avatarUrl}
                  draggable={false}
                  ring="1px"
                  ringColor="border"
                  ringOffset="3px"
                  ringOffsetColor="bg.panel"
                />
                <Text fontSize="md" fontWeight="semibold" color="fg" mt="3">
                  {user.name || user.email}
                </Text>
                <Text fontSize="xs" fontFamily="mono" color="fg.muted" mt="0.5">
                  {user.email}
                </Text>
                <Flex
                  align="center"
                  gap="1.5"
                  mt="2"
                  px="2.5"
                  py="0.5"
                  rounded="full"
                  bg="bg.subtle"
                  borderWidth="1px"
                  borderColor="border"
                  fontSize="xs"
                  color="fg.muted"
                >
                  <HiOutlineInformationCircle
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden
                  />
                  <span>{t('profiles.gravatar_hint')}</span>
                </Flex>
              </Flex>

              <Stack gap="2.5">
                <Button
                  type="button"
                  variant="outline"
                  colorPalette="gray"
                  w="full"
                  h="10"
                  px="3.5"
                  rounded="lg"
                  justifyContent="space-between"
                  fontWeight="medium"
                  borderColor="border"
                  _hover={{ bg: 'bg.subtle', borderColor: 'border.emphasized' }}
                  onClick={onChangePasswordModalOpen}
                >
                  <Flex align="center" gap="2.5">
                    <HiOutlineLockClosed className="h-4 w-4" aria-hidden />
                    <span>{t('security.change_password')}</span>
                  </Flex>
                  <HiOutlineChevronRight
                    className="h-4 w-4 opacity-60"
                    aria-hidden
                  />
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  colorPalette="gray"
                  w="full"
                  h="10"
                  px="3.5"
                  rounded="lg"
                  justifyContent="space-between"
                  fontWeight="medium"
                  borderColor="border"
                  _hover={{ bg: 'bg.subtle', borderColor: 'border.emphasized' }}
                  onClick={onManagePasskeysModalOpen}
                >
                  <Flex align="center" gap="2.5">
                    <HiOutlineKey className="h-4 w-4" aria-hidden />
                    <span>{t('security.manage_passkeys')}</span>
                  </Flex>
                  <HiOutlineChevronRight
                    className="h-4 w-4 opacity-60"
                    aria-hidden
                  />
                </Button>
              </Stack>

              {ssos.length > 0 && (
                <>
                  <Separator my="5" borderColor="border" />

                  <Flex align="center" justify="space-between" mb="2.5">
                    <Heading as="h3" size="sm" fontWeight="semibold">
                      {t('sso.title')}
                    </Heading>
                    <Badge
                      variant="subtle"
                      colorPalette={linkedCount > 0 ? 'teal' : 'gray'}
                      rounded="md"
                      px="2"
                      py="0.5"
                    >
                      {t('sso.linked_count', { count: linkedCount })}
                    </Badge>
                  </Flex>

                  <Stack gap="2.5">
                    {ssos.map((sso) => (
                      <SSOButton
                        key={sso.id}
                        sso={sso}
                        userEmail={user.email}
                      />
                    ))}
                  </Stack>
                </>
              )}
            </Box>
          </Grid>
        </Card.Body>
      </Card.Root>
    </>
  )
}
