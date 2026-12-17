import type { ParseKeys } from 'i18next'
import type { LucideIcon } from 'lucide-react'

import type { AvatarTone } from '@agentic-workstation/ui/Avatar.types'
import type { BadgeTone, BadgeVariant } from '@agentic-workstation/ui/Badge.types'
import type { FileIconKind } from '@agentic-workstation/ui/FileIcon.types'
import type { ProgressBarTone } from '@agentic-workstation/ui/ProgressBar.types'
import type { RingMeterTone } from '@agentic-workstation/ui/RingMeter.types'

export type SampleTabId = 'overview' | 'changes' | 'history'

/** Второй ряд вкладок в нижнем ряду шапки вида: какие проекты. */
export type SampleScopeId = 'all' | 'only'

/** Вид образца ряда календаря: день, неделя или месяц. */
export type SamplePeriodModeId = 'day' | 'week' | 'month'

export type AvatarSample = { tone: AvatarTone; initials: string }

export type BadgeSample = { tone: BadgeTone; labelKey: ParseKeys<'showcase'> }

export type IconBadgeSample = BadgeSample & { icon: LucideIcon; variant: BadgeVariant }

export type FileSample = { name: string; folder: string }

export type FileIconSample = { path: string; kind: FileIconKind; expanded?: boolean }

export type ProgressSample = { value: number; tone: ProgressBarTone }

export type RingSample = {
  key: string
  value: number
  pace: number | null
  tone: RingMeterTone
  burning: boolean
}

/** Проект в образце плашек-переключателей: имя - данные, как у настоящего проекта. */
export type ChipSample = AvatarSample & { name: string }

/** Образец вопроса «точно?» в витрине: необратимое, обратимое, пока идёт работа. */
export type ConfirmSample = 'danger' | 'primary' | 'busy'
