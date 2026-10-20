import type { RefObject } from 'react'

import type { Conversation } from '@shared/claude'
import type { Project } from '@shared/workspace'

import type { FitStep } from '../composer-fit.utils'
import type { ChipRegistry } from '../field-chips'
import type { ImproveNote } from '../improve.types'
import type { SuggestRow } from '../suggestions.types'

export type ComposerProps = {
  project: Project
  /** null - у проекта ещё нет разговора: первое сообщение его создаст. */
  conversation: Conversation | null
  /** Ключ черновика: разговор или, пока его нет, путь проекта. */
  draftKey: string
}

export type SuggestListProps = {
  /** id списка - на него ссылается поле (aria-controls, aria-activedescendant). */
  id: string
  rows: readonly SuggestRow[]
  highlight: number
  /** Список файлов по «@» - другая подпись для скринридера. */
  isFiles: boolean
  onPick: (row: SuggestRow) => void
  onHover: (index: number) => void
}

export type ContextBarProps = {
  conversation: Conversation | null
  /** Settings → Indicators: полоса и подпись «ctx 48%» прячутся по отдельности. */
  showBar: boolean
  showLabel: boolean
}

export type FieldChipsProps = {
  registry: ChipRegistry
  fieldRef: RefObject<HTMLDivElement | null>
}

export type GhostHintProps = {
  /** Синтаксис аргумента серым - там, где встанет следующий символ. */
  hint: string
  fieldRef: RefObject<HTMLDivElement | null>
  boxRef: RefObject<HTMLDivElement | null>
}

export type ImproveNoteProps = {
  note: ImproveNote | null
  canRestore: boolean
  onRestore: () => void
}

/** Кнопки ряда под полем, которые что-то делают с сообщением: звёздочка, скрепка, «/». */
export type WritingToolsProps = {
  canImprove: boolean
  isImproving: boolean
  /** В поле стоит нетронутый вариант: следующее нажатие - ещё раз от своих слов. */
  isRetry: boolean
  isShell: boolean
  canSlash: boolean
  onImprove: () => void
  onAttach: () => void
  /**
   * «/», лупа и ступеньки - только у поля разговора: поле главного потока прогона их не
   * передаёт (командам и поиску там не к кому идти) - и кнопок нет, как в ACC.
   */
  onSlash?: (() => void) | undefined
  /** Лупа - окно поиска по разговорам над панелью. */
  onSearch?: (() => void) | undefined
  /** Ступеньки - хаб сценариев вкладкой панели. */
  onScenarios?: (() => void) | undefined
  /** Что ряд отдал на узкой панели: «/», лупа, звёздочка (composer-fit.utils.ts). */
  dropped?: ReadonlySet<FitStep> | undefined
}

/** Подпись кнопки, которая на узкой панели сужается до первой буквы. */
export type FitLabelProps = { text: string }

/** Кнопки хода справа: Stop, «не отвечает», Queue и Send (Run у «!»). */
export type SendButtonsProps = {
  conversation: Conversation | null
  canSend: boolean
  isShell: boolean
  /** В поле вопрос сбоку (/btw): Send - «Ask aside», Queue нет. */
  isAside: boolean
  /** Клавиша отправки сейчас ставит в очередь (сообщение вынимали поправить). */
  keyQueues: boolean
  onSend: () => void
  onQueue: () => void
}

export type CompactSelectorsProps = {
  conversation: Conversation
}
