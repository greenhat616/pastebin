import { getTranslations } from 'next-intl/server'
import React from 'react'
import Header from '../_components/header'
import Shell from '../_components/shell'

type SettingsLayoutProps = {
  children: React.ReactNode
}

export default async function SettingsLayout(props: SettingsLayoutProps) {
  const t = await getTranslations('dashboard.settings')
  return (
    <Shell>
      <Header heading={t('heading')} text={t('subtitle')} />
      {props.children}
    </Shell>
  )
}
