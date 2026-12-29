import { getPublicDisplay } from '@/libs/dal/settings'
import { pageMetadata } from '@/libs/metadata'
import { AboutView } from './_components/AboutView'

export function generateMetadata() {
  return pageMetadata('about')
}

export default async function About() {
  const { blogUrl } = await getPublicDisplay()
  return <AboutView blogUrl={blogUrl} />
}
