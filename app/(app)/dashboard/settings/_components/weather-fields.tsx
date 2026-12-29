'use client'
import { Field } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { cities } from '@/libs/weather/cities'
import type { WeatherAccount } from '@/libs/weather/preferences'
import { NativeSelect, SimpleGrid, Stack } from '@chakra-ui/react'
import { useLocale, useTranslations } from 'next-intl'
import { useImperativeHandle, useState, type Ref } from 'react'
import {
  persist,
  useWeather,
  type Choice
} from '../../_components/weather-preferences'

export default function WeatherFields({
  account,
  saveRef,
  disabled
}: {
  account: WeatherAccount
  saveRef: Ref<() => Promise<void>>
  disabled: boolean
}) {
  const t = useTranslations('dashboard.weather')
  const locale = useLocale()
  const current = useWeather(account)
  const [draft, setDraft] = useState<Choice | null>(null)
  const value = draft ?? current
  useImperativeHandle(saveRef, () => async () => {
    if (draft) {
      await persist(account.userId, draft)
      setDraft(null)
    }
  })
  if (!value) return null
  return (
    <Stack gap="4" mt="5" pt="5" borderTopWidth="1px">
      <Switch
        colorPalette="teal"
        disabled={disabled}
        checked={value.enabled}
        onCheckedChange={({ checked }) =>
          setDraft({ ...value, enabled: checked })
        }
      >
        {t('label')}
      </Switch>
      <SimpleGrid columns={{ base: 1, md: 2 }} gap="5">
        <Field label={t('region')}>
          <NativeSelect.Root disabled={!value.enabled || disabled}>
            <NativeSelect.Field
              bg="bg.canvas"
              rounded="lg"
              value={value.cityId ?? ''}
              onChange={(e) =>
                setDraft({ ...value, cityId: e.target.value || null })
              }
            >
              <option value="">{t('auto')}</option>
              <optgroup label={t('manual')}>
                {cities.map((city) => (
                  <option key={city.id} value={city.id}>
                    {locale === 'en' ? city.en : city.zh}
                  </option>
                ))}
              </optgroup>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field>
        <Field label={t('scope')}>
          <NativeSelect.Root disabled={disabled}>
            <NativeSelect.Field
              bg="bg.canvas"
              rounded="lg"
              value={value.device ? 'device' : 'account'}
              onChange={(e) =>
                setDraft({ ...value, device: e.target.value === 'device' })
              }
            >
              <option value="account">{t('account')}</option>
              <option value="device">{t('device')}</option>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field>
      </SimpleGrid>
    </Stack>
  )
}
