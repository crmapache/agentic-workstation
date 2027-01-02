import type { CapsuleView, CapsuleActivity } from '@shared/computer'
import type { ProviderId } from '@shared/providers'

import type { FileRules } from './file-guard'

/** Шаг вызова для строки капсулы: слова модели о нём или само действие. */
export type DeskStep = Exclude<CapsuleActivity, { kind: 'said' }>

/** Капсула глазами стола: звонок и «чья работа» к ней добавляет ComputerRuntime (ADR 0150, 0253). */
export type DeskView = Omit<CapsuleView, 'call' | 'owner'>

/** Чья работа на экране (ADR 0253): провайдер (null - процесс не назвался) и папка проекта. */
export type DeskOwner = { provider: ProviderId | null; projectPath: string }

/**
 * Чей вызов: ключ разговора (его процесса без разговора), подпись разговора для отказа «занято»
 * (проект), чья это работа (провайдер и проект - капсуле) и шаг для её строки.
 */
export type DeskCall = {
  key: string
  label: string
  owner: DeskOwner
  step: DeskStep
  signal: AbortSignal | undefined
  /**
   * Сообщение людям - только через send: обычные клик по «Send» и Return в поле с набранным
   * отказывают. Так у поручения без человека в чате (ADR 0247, guardsSends); иначе правило держит
   * пояснение.
   */
  guardsSends?: boolean | undefined
  /** Проект прикладывает только проверенные файлы (ADR 0302); нет - файлы выбирает сама модель. */
  files?: FileRules | undefined
  /**
   * Только взгляд на экран (снимок, его область): мышь и клавиатуру он не трогает и экран у человека
   * не берёт (ADR 0253) - капсула и стрелка встают с первым действием, а не пока модель решает.
   */
  looks?: boolean | undefined
}

/** Что модель начала делать между вызовами: следующий шаг на экране или работу мимо него. */
export type DeskTurn = { isOnScreen: boolean; startedAt: number }

/**
 * Работа от имени разговора: сигнал обрыва и сколько вызов простоял на паузе человека - за это
 * время экран мог поменяться, и модели стоит это знать. isJustAllowed - экран дали только что (ADR
 * 0320): нажатия человека после снимка - его ответ, а не работа, которую надо переждать.
 */
export type DeskWork<T> = (
  signal: AbortSignal,
  pausedMs: number,
  isJustAllowed: boolean,
) => Promise<T>

/** Таймеры стола: живые - у IDE, свои - в тестах. */
export type DeskClock = {
  setTimeout: (run: () => void, ms: number) => unknown
  clearTimeout: (timer: unknown) => void
}

/**
 * Кто работает на компьютере. hasActed - он действовал, а не только смотрел; isLocking - другой
 * разговор ждёт его: действовал и ещё не сказал, что кончил (done).
 */
export type DeskHolder = Pick<DeskCall, 'key' | 'label' | 'owner'> & {
  guardsSends: boolean
  hasActed: boolean
  isLocking: boolean
}
