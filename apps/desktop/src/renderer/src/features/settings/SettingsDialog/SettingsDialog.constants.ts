import type { ComponentType } from 'react'
import {
  Bot,
  Palette,
  Volume2,
  AudioLines,
  CircleUser,
  CalendarDays,
  SquareKanban,
  CircleArrowUp,
  MessageSquare,
  GitCommitHorizontal,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import type { SettingsSection } from '../settings.types'
import { AccountPane } from '../AccountPane/AccountPane'
import { AppearancePane } from './parts/AppearancePane'
import { CalendarPane } from './parts/CalendarPane'
import { ChatPane } from './parts/ChatPane'
import { GitPane } from './parts/GitPane'
import { ServiceAiPane } from './parts/ServiceAiPane'
import { SoundsPane } from './parts/SoundsPane'
import { TrackerPane } from './parts/TrackerPane'
import { UpdatesPane } from './parts/UpdatesPane'
import { VoicePane } from './parts/VoicePane'

/**
 * Значок и вид каждого раздела: таблица по всем разделам - раздел из списка (settings.constants.ts)
 * без строки здесь не соберётся. Порядок меню - у списка.
 */
export const SECTIONS: Record<SettingsSection, { icon: LucideIcon; Pane: ComponentType }> = {
  account: { icon: CircleUser, Pane: AccountPane },
  appearance: { icon: Palette, Pane: AppearancePane },
  chat: { icon: MessageSquare, Pane: ChatPane },
  sounds: { icon: Volume2, Pane: SoundsPane },
  ai: { icon: Bot, Pane: ServiceAiPane },
  voice: { icon: AudioLines, Pane: VoicePane },
  git: { icon: GitCommitHorizontal, Pane: GitPane },
  tracker: { icon: SquareKanban, Pane: TrackerPane },
  calendar: { icon: CalendarDays, Pane: CalendarPane },
  updates: { icon: CircleArrowUp, Pane: UpdatesPane },
}
