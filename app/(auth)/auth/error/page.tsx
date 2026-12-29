import { pageMetadata } from '@/libs/metadata'
import ErrorPreview from './_components/preview'

export function generateMetadata() {
  return pageMetadata('authError')
}

export default async function ErrorPage() {
  return <ErrorPreview />
}
