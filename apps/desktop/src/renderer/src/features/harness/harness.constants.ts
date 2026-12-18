import type { LucideIcon } from 'lucide-react'
import {
  Bot,
  Plug,
  Brain,
  Puzzle,
  FileText,
  Sparkles,
  ScrollText,
  ShieldCheck,
  SquareSlash,
} from 'lucide-react'

import type { HarnessKind } from '@shared/harness'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

import { HookIcon } from './HookIcon/HookIcon'

/** Иконка вида: скилл узнаётся с одного взгляда, а не по подписи. Хук - с рамкой по рисунку. */
export const KIND_ICONS: Record<HarnessKind, LucideIcon> = {
  instructions: FileText,
  rule: ScrollText,
  memory: Brain,
  skill: Sparkles,
  command: SquareSlash,
  agent: Bot,
  hook: HookIcon,
  mcp: Plug,
  plugin: Puzzle,
  permissions: ShieldCheck,
}

/** Тон плашки вида: то, что модель берёт сама, - главным тоном, то, что срабатывает само, - вниманием. */
export const KIND_TONES: Record<HarnessKind, BadgeTone> = {
  instructions: 'info',
  rule: 'info',
  memory: 'neutral',
  skill: 'accent',
  command: 'accent',
  agent: 'success',
  hook: 'warning',
  mcp: 'success',
  plugin: 'neutral',
  permissions: 'neutral',
}

/** Знаков на тысячу токенов в подписи веса: «≈ 12.4k». */
export const TOKENS_THOUSAND = 1000

/** Ключ в localStorage: какие уровни и группы харнесса раскрыты (ADR 0235). */
export const HARNESS_FOLD_STORAGE_KEY = 'agentic-workstation.harness.fold.v1'
