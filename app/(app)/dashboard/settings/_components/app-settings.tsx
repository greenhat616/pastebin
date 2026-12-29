'use client'

import { setLocaleAction } from '@/actions/locale'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { useRouter } from '@/libs/navigation'
import { NativeSelect, SimpleGrid } from '@chakra-ui/react'
import { useLocale, useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import type { WeatherAccount } from '@/libs/weather/preferences'
import dynamic from 'next/dynamic'
import { useState, useRef } from 'react'

const WeatherFields = dynamic(() => import('./weather-fields'))

export default function AppSettings({ weather }: { weather?: WeatherAccount }) {
  const weatherSave = useRef<(() => Promise<void>) | null>(null)
  const [saving, setSaving] = useState(false)
  const error = useTranslations('errors')
  const t = useTranslations('dashboard.settings.apps')
  const locale = useLocale()
  const router = useRouter()
  const { theme, setTheme } = useTheme()

  const [selectedLocale, setSelectedLocale] = useState(locale)
  const [selectedTheme, setSelectedTheme] = useState(theme || 'system')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (weather) {
      if (!weatherSave.current || saving) return
      setSaving(true)
      try {
        await weatherSave.current()
      } catch {
        toaster.create({ title: error('internal_error'), type: 'error' })
        return
      } finally {
        setSaving(false)
      }
    }
    setTheme(selectedTheme)
    if (selectedLocale !== locale) {
      await setLocaleAction(selectedLocale)
      router.refresh()
    }
    toaster.create({
      title: t('saved'),
      type: 'success',
      duration: 3000
    })
  }

  return (
    <form onSubmit={handleSubmit}>
      <SimpleGrid columns={{ base: 1, md: 2 }} gap="5">
        <Field label={t('language.label')} helperText={t('language.helper')}>
          <NativeSelect.Root size="md" w="full">
            <NativeSelect.Field
              name="language"
              value={selectedLocale}
              onChange={(e) => setSelectedLocale(e.target.value)}
              bg="bg.canvas"
              borderColor="border"
              rounded="lg"
            >
              <option value="zh-CN">简体中文 (zh-CN)</option>
              <option value="en">English (en)</option>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field>

        <Field label={t('theme.label')} helperText={t('theme.helper')}>
          <NativeSelect.Root size="md" w="full">
            <NativeSelect.Field
              name="theme"
              value={selectedTheme}
              onChange={(e) => setSelectedTheme(e.target.value)}
              bg="bg.canvas"
              borderColor="border"
              rounded="lg"
            >
              <option value="system">{t('theme.options.system')}</option>
              <option value="light">{t('theme.options.light')}</option>
              <option value="dark">{t('theme.options.dark')}</option>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field>
      </SimpleGrid>

      {weather && (
        <WeatherFields
          account={weather}
          saveRef={weatherSave}
          disabled={saving}
        />
      )}
      <Button
        loading={saving}
        type="submit"
        colorPalette="teal"
        variant="solid"
        rounded="lg"
        px="5"
        mt="5"
      >
        {t('save')}
      </Button>
    </form>
  )
}
