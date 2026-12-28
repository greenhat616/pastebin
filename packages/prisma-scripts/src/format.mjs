import * as nodeUtil from 'node:util'

const hasStyleText = typeof nodeUtil.styleText === 'function'

export function shouldUseColor(stream = process.stdout) {
  if (process.env.NO_COLOR !== undefined) return false
  if (process.env.FORCE_COLOR === '0') return false
  if (process.env.FORCE_COLOR) return true
  return Boolean(stream && 'isTTY' in stream && stream.isTTY)
}

export function colorize(format, text, stream = process.stdout) {
  if (!hasStyleText || !shouldUseColor(stream)) {
    return text
  }
  try {
    return nodeUtil.styleText(format, text)
  } catch {
    return text
  }
}

export const fmt = {
  green: (text) => colorize('green', text),
  cyan: (text) => colorize('cyan', text),
  yellow: (text) => colorize('yellow', text),
  red: (text) => colorize('red', text, process.stderr),
  gray: (text) => colorize('gray', text),
  bold: (text) => colorize('bold', text)
}
