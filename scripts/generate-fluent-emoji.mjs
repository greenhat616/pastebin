// Regenerate from @iconify-json/fluent-emoji@1.2.7 without installing it in the app:
// node scripts/generate-fluent-emoji.mjs <path-to-package>/icons.json
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fluentEmojiPresets } from '../components/fluent-emoji-presets.ts'

const { icons, width, height } = JSON.parse(
  await readFile(process.argv[2], 'utf8')
)
const output = new URL('../public/fluent-emoji/', import.meta.url)
await mkdir(output, { recursive: true })

for (const slug of fluentEmojiPresets) {
  const icon = icons[slug]
  const viewBox = `0 0 ${icon.width ?? width} ${icon.height ?? height}`
  // Scope both definitions and forward references, including <use href="#…">.
  const ids = new Map()
  const body = icon.body.replace(
    /(\bid="|\bhref="#|url\(#)([^")]+)/g,
    (_, prefix, id) => {
      if (!ids.has(id)) ids.set(id, `${slug}-${ids.size}`)
      return prefix + ids.get(id)
    }
  )
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>\n`
  await writeFile(new URL(`${slug}.svg`, output), svg)
}
