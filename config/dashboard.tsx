import { DashboardConfig } from '@/types'
import {
  HiOutlineChatBubbleOvalLeftEllipsis,
  HiOutlineCog6Tooth,
  HiOutlineDocumentText,
  HiOutlineHome
} from 'react-icons/hi2'

export const dashboardConfig = {
  sidebarNavItems: [
    {
      key: 'overview',
      title: 'Overview',
      href: '/dashboard',
      icon: <HiOutlineHome size={18} />
    },
    {
      key: 'snippets',
      title: 'Snippets',
      href: '/dashboard/snippets',
      icon: <HiOutlineDocumentText size={18} />
    },
    {
      key: 'notifications',
      title: 'Notifications',
      href: '/dashboard/notifications',
      icon: <HiOutlineChatBubbleOvalLeftEllipsis size={18} />
    },
    {
      key: 'settings',
      title: 'Settings',
      href: '/dashboard/settings',
      icon: <HiOutlineCog6Tooth size={18} />
    }
  ]
} satisfies DashboardConfig
