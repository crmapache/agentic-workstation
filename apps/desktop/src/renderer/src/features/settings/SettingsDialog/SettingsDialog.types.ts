import type { ReactNode } from 'react'

import type { CalendarSettings } from '@shared/calendar-settings'
import type { AiChoice } from '@shared/ide-prefs'
import type { ProviderInfo } from '@shared/providers'
import type { SoundEvent } from '@shared/sounds'
import type { VoiceSettings } from '@shared/voice'

import type { ChoiceOption } from '@agentic-workstation/ui/ChoiceField.types'

import type { VoicePreview } from '../settings.types'
import type { ZoneChoice } from '../../../lib/time-zone-options.types'
import type { UpdateNews } from '../../../state/updates.types'

export type SettingRowProps = {
  label: string
  /** Строка под подписью: что настройка делает, коротко. */
  description?: string | undefined
  /** Показания линией под подписью и управлением: расход ключа. */
  readings?: ReactNode
  /** Настройка выключена: подпись приглушена, управление остаётся живым (оно и включает). */
  dimmed?: boolean | undefined
  /** Управление занимает всю ширину строки после подписи: длинное поле ввода, а не ползунок. */
  wide?: boolean | undefined
  /** Управление справа: ползунок, проба, переключатель. */
  children: ReactNode
}

/** Строка проекта в разделе Attachments (ADR 0302). */
export type GuardRowProps = { projectPath: string; isGuarded: boolean }

export type SoundRowProps = {
  event: SoundEvent
  isOn: boolean
  /** Проценты; у выключенного - запомненная громкость, ползунок живой и включает. */
  volume: number
  onToggle: (event: SoundEvent) => void
  onVolume: (event: SoundEvent, volume: number) => void
  /** Сыграть повод сейчас - по одному имени не понять, что услышишь. */
  onPreview: (event: SoundEvent) => void
}

export type PickRowProps = {
  label: string
  description: string
  value: string
  options: readonly ChoiceOption[]
  onPick: (value: string) => void
}

export type PickButtonProps = {
  /** Что выбирают: имя меню для скринридера. */
  label: string
  value: string
  options: readonly ChoiceOption[]
  onPick: (value: string) => void
}

/** Цепочка «кто делает работу»: title - какую, primary - подпись основного («Writes the message»). */
export type AiChainCardProps = {
  title: string
  primary: string
  chain: readonly AiChoice[]
  onChange: (chain: AiChoice[]) => void
}

export type AiChoiceRowProps = {
  label: string
  /** Строка под подписью: когда спрашивают это звено. */
  hint: string
  choice: AiChoice
  providers: readonly ProviderInfo[]
  onChange: (choice: AiChoice) => void
  /** Убрать из цепочки; у основного нет - кому-то работу делать надо. */
  onRemove?: (() => void) | undefined
}

/** Карточка раздела Voice: настройки целиком и запись новых (окно отдаёт их главному процессу). */
export type VoiceCardProps = {
  settings: VoiceSettings
  onChange: (next: VoiceSettings) => void
}

export type VoicePreviewButtonProps = {
  /** Проба этого языка: готовится, звучит или её нет. */
  phase: VoicePreview['phase'] | null
  onToggle: () => void
}

export type WorkTimeRowsProps = {
  settings: CalendarSettings
  onChange: (patch: Partial<CalendarSettings>) => void
}

/** Пояса панели Time zones: карточка со списком и выбор в ней. */
export type TimeZonesCardProps = {
  zones: readonly string[]
  onChange: (zones: string[]) => void
}

export type TimeZoneMenuProps = {
  /** Отмеченные пояса; пустая строка - вариант first. */
  selected: readonly string[]
  /** Вариант «без пояса» первой строкой, пока ничего не набрано. */
  first?: ZoneChoice | undefined
  multiple?: boolean | undefined
  isFull?: boolean | undefined
  onPick: (zone: string) => void
}

export type ReminderRowProps = {
  /** Место в списке: подпись поля для скринридера. */
  index: number
  /** За сколько минут до звонка. */
  minutes: number
  onChange: (minutes: number) => void
  onRemove: () => void
}

/** Строка новой версии в Settings → Updates: найдена, качается, ставится или не встала. */
export type UpdateOfferRowProps = {
  status: UpdateNews
}
