import { pageMetadata } from '@/libs/metadata'
export function generateMetadata() {
  return pageMetadata('about')
}

export default function About() {
  return (
    <div>
      <h1>About</h1>
    </div>
  )
}
