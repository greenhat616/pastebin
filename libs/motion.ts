export const MOTION_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34
}

export const MOTION_EASE = [0.22, 1, 0.36, 1] as const

export const MOTION_MICRO = {
  duration: 0.12,
  ease: [0.2, 0, 0, 1] as const
}

export const MOTION_ENTER = {
  duration: 0.22,
  ease: MOTION_EASE
}

export const MOTION_EXIT = {
  duration: 0.15,
  ease: [0.4, 0, 1, 1] as const
}

export function getStaggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), 6) * 0.04
}
