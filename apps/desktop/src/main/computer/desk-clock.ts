import type { DeskClock } from './computer-desk.types'

/** Настоящие таймеры стола; в тестах - свои. */
export const LIVE_CLOCK: DeskClock = {
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
}
