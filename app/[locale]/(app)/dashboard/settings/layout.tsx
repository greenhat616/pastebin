import React from 'react'
import Header from '../_components/header'
import Shell from '../_components/shell'

type SettingsLayoutProps = {
  children: React.ReactNode
}

export default async function SettingsLayout(props: SettingsLayoutProps) {
  return (
    <Shell>
      <Header heading="Settings" text="Manage account and website settings." />
      {props.children}
    </Shell>
  )
}
