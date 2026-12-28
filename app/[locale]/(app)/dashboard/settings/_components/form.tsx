'use client'

import { modifyProfileAction } from '@/actions/user'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { getFieldError } from '@/libs/validation/messages'
import { UserProfileFormSchema } from '@/libs/validation/user'
import { Input, Textarea } from '@chakra-ui/react'
import { useForm } from '@tanstack/react-form'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'

export type ProfileFormProps = {
  defaultValues: {
    name: string
    email: string
    website?: string
    bio?: string
  }
}

export function ProfileForm({ defaultValues }: ProfileFormProps) {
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
              label="Nickname"
              helperText="This is how your name will be displayed in the account."
              invalid={!!errorText}
              errorText={errorText}
            >
              <Input
                type="text"
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )
        }}
      </form.Field>

      <Field
        label="Email address"
        helperText="We'll never share your email with anyone else."
      >
        <Input type="email" disabled value={defaultValues.email} />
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
              label="Website"
              helperText="Your personal website, blog, or portfolio."
              invalid={!!errorText}
              errorText={errorText}
            >
              <Input
                name={field.name}
                type="text"
                placeholder="https://"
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
              label="Bio"
              helperText="Tell us a little bit about yourself."
              invalid={!!errorText}
              errorText={errorText}
            >
              <Textarea
                name={field.name}
                placeholder="Bio..."
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )
        }}
      </form.Field>

      <div className="flex justify-start">
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => {
            const loading = isSubmitting || isPending
            return (
              <Button
                colorScheme="blue"
                type="submit"
                disabled={loading}
                loadingText="Saving"
                loading={loading}
              >
                Save
              </Button>
            )
          }}
        </form.Subscribe>
      </div>
    </form>
  )
}
