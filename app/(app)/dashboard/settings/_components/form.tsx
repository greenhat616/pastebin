'use client'

import { modifyProfileAction } from '@/actions/user'
import { EmailVerification } from '@/components/email-verification'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { getFieldError } from '@/libs/validation/messages'
import { UserProfileFormSchema } from '@/libs/validation/user'
import { Badge, Box, Flex, Input, Text, Textarea } from '@chakra-ui/react'
import { useForm } from '@tanstack/react-form'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { HiOutlineLockClosed } from 'react-icons/hi2'

export type ProfileFormProps = {
  verification?: 'verified' | 'available' | 'unavailable'
  defaultValues: {
    name: string
    email: string
    website?: string
    bio?: string
  }
}

const MAX_BIO_LENGTH = 500

export function ProfileForm({ defaultValues, verification }: ProfileFormProps) {
  const t = useTranslations()

  const { executeAsync, isPending, result } = useAction(modifyProfileAction, {
    onSuccess: () => {
      toaster.create({
        title: t('components.profile_form.feedback.success'),
        type: 'success',
        duration: 5000
      })
    },
    onError: ({ error }) => {
      toaster.create({
        title: t('components.profile_form.feedback.failed'),
        description:
          error.serverError?.message ??
          t('components.profile_form.feedback.validation_failed'),
        type: 'error',
        duration: 5000
      })
    }
  })

  const form = useForm({
    defaultValues: {
      name: defaultValues.name,
      website: defaultValues.website ?? '',
      bio: defaultValues.bio ?? ''
    },
    validators: {
      onSubmit: UserProfileFormSchema
    },
    onSubmit: async ({ value }) => {
      await executeAsync({
        name: value.name,
        website: value.website,
        bio: value.bio
      })
    }
  })

  const serverFieldErrors = result.validationErrors?.fieldErrors

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <form.Field name="name">
        {(field) => {
          const errorText = getFieldError(
            field.state.meta.errors,
            serverFieldErrors?.name,
            t
          )
          return (
            <Field
              label={t('dashboard.settings.profiles.fields.nickname.label')}
              helperText={t(
                'dashboard.settings.profiles.fields.nickname.helper'
              )}
              invalid={!!errorText}
              errorText={errorText}
            >
              <Input
                type="text"
                name={field.name}
                h="10"
                bg="bg.canvas"
                borderColor="border"
                rounded="lg"
                placeholder={t(
                  'dashboard.settings.profiles.fields.nickname.placeholder'
                )}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )
        }}
      </form.Field>

      <Field
        label={
          <>
            {t('dashboard.settings.profiles.fields.email.label')}
            {verification && (
              <Badge
                colorPalette={verification === 'verified' ? 'teal' : 'orange'}
              >
                {t(
                  verification === 'verified'
                    ? 'dashboard.settings.verified'
                    : 'dashboard.settings.unverified'
                )}
              </Badge>
            )}
          </>
        }
        helperText={t(
          verification === 'unavailable'
            ? 'dashboard.settings.verifyFailed'
            : 'dashboard.settings.profiles.fields.email.helper'
        )}
      >
        <Flex w="full" align="center" gap="2" wrap="wrap">
          <Box position="relative" flex="1" minW="36">
            <Input
              type="email"
              disabled
              h="10"
              pr="9"
              fontFamily="mono"
              bg="bg.subtle"
              borderColor="border"
              rounded="lg"
              value={defaultValues.email}
            />
            <Flex
              position="absolute"
              right="3"
              top="50%"
              transform="translateY(-50%)"
              color="fg.muted"
              pointerEvents="none"
              aria-hidden="true"
            >
              <HiOutlineLockClosed className="h-4 w-4" />
            </Flex>
          </Box>
          {verification === 'available' && (
            <EmailVerification
              email={defaultValues.email}
              label={t('dashboard.settings.verifyEmail')}
            />
          )}
        </Flex>
      </Field>

      <form.Field name="website">
        {(field) => {
          const errorText = getFieldError(
            field.state.meta.errors,
            serverFieldErrors?.website,
            t
          )
          return (
            <Field
              label={t('dashboard.settings.profiles.fields.website.label')}
              helperText={t(
                'dashboard.settings.profiles.fields.website.helper'
              )}
              invalid={!!errorText}
              errorText={errorText}
            >
              <Input
                name={field.name}
                type="text"
                h="10"
                bg="bg.canvas"
                borderColor="border"
                rounded="lg"
                placeholder={t(
                  'dashboard.settings.profiles.fields.website.placeholder'
                )}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )
        }}
      </form.Field>

      <form.Field name="bio">
        {(field) => {
          const errorText = getFieldError(
            field.state.meta.errors,
            serverFieldErrors?.bio,
            t
          )
          return (
            <Field
              label={
                <Flex align="center" justify="space-between" w="full" gap="2">
                  <span>
                    {t('dashboard.settings.profiles.fields.bio.label')}
                  </span>
                  <Text
                    as="span"
                    fontSize="xs"
                    fontFamily="mono"
                    fontVariantNumeric="tabular-nums"
                    color="fg.muted"
                    fontWeight="normal"
                  >
                    {field.state.value.length} / {MAX_BIO_LENGTH}
                  </Text>
                </Flex>
              }
              helperText={t('dashboard.settings.profiles.fields.bio.helper')}
              invalid={!!errorText}
              errorText={errorText}
            >
              <Textarea
                name={field.name}
                bg="bg.canvas"
                borderColor="border"
                rounded="lg"
                minH="24"
                maxLength={MAX_BIO_LENGTH}
                placeholder={t(
                  'dashboard.settings.profiles.fields.bio.placeholder'
                )}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )
        }}
      </form.Field>

      <div className="flex justify-start pt-1">
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => {
            const loading = isSubmitting || isPending
            return (
              <Button
                colorPalette="teal"
                variant="solid"
                rounded="lg"
                px="5"
                type="submit"
                disabled={loading}
                loadingText={t('dashboard.settings.profiles.saving')}
                loading={loading}
              >
                {t('dashboard.settings.profiles.save')}
              </Button>
            )
          }}
        </form.Subscribe>
      </div>
    </form>
  )
}
