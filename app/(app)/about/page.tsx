import { resolveBlogUrl } from '@/libs/about'
import { pageMetadata } from '@/libs/metadata'
import { AboutView } from './_components/AboutView'

export function generateMetadata() {
  return pageMetadata('about')
}

export default function About() {
  return <AboutView blogUrl={resolveBlogUrl()} />
}
