import type { CSSProperties } from 'react'
export function tokenStyle(
  lightColor?: string,
  darkColor?: string,
  fontStyle?: number
): CSSProperties | undefined {
  if (!lightColor && !darkColor && !fontStyle) return undefined
  const css: CSSProperties & {
    '--shiki-light'?: string
    '--shiki-dark'?: string
  } = {}
  if (lightColor) css['--shiki-light'] = lightColor
  if (darkColor) css['--shiki-dark'] = darkColor
  if (fontStyle) {
    if (fontStyle & 1) css.fontStyle = 'italic'
    if (fontStyle & 2) css.fontWeight = 'bold'
    if (fontStyle & 4) css.textDecoration = 'underline'
  }
  return css
}
