import React from 'react'

export type NavItem = {
  title: string
  href: string
  disabled?: boolean
}

export type MainNavItem = NavItem

export type SidebarNavItem = {
  key?: 'overview' | 'snippets' | 'notifications' | 'settings'
  title: string
  disabled?: boolean
  external?: boolean
  icon?: React.ReactElement
} & (
  | {
      href: string
      items?: never
    }
  | {
      href?: string
      items: NavLink[]
    }
)

export type DashboardConfig = {
  sidebarNavItems: SidebarNavItem[]
}
