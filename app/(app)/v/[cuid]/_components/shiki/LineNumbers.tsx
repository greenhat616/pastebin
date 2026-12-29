import { Box } from '@chakra-ui/react'
import styles from '../CodePreview.module.css'

export default function LineNumbers({ lines }: { lines: number }) {
  return (
    <Box aria-hidden className={styles['line-numbers-container']}>
      {Array.from({ length: lines }, (_, i) => i + 1).join('\n')}
    </Box>
  )
}
