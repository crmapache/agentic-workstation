import type { LiveScreenFeed } from '@agentic-workstation/ui/LiveScreen.types'

export type LiveStageProps = {
  feed: LiveScreenFeed
  /** Что на картинке - скринридеру. */
  label: string
  /** Картинка стоит: ИИ отошёл или на паузе. */
  dimmed?: boolean | undefined
  open: boolean
  onClose: () => void
}
