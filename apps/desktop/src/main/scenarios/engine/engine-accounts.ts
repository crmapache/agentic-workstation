import type { RunMove } from '@shared/scenario-runs'

import type { CliMessage } from '../../claude/cli/cli-messages'
import { numberField, recordField, stringField } from '../../claude/cli/cli-messages'
import type { Relief, Refusal, EngineCore } from './engine-core'
import { UNFIT_MS, SWAP_GRACE_MS } from './engine-core'
import { halt, carryOnFromPause } from './engine-pause'
import { openCard, raiseHead } from './engine-sessions'
import { retryAt, RESET_SLACK_MS } from './limit-relief'
import { noteStamp } from './run-mail'
import type { ScenarioSession } from './scenario-session'

/**
 * Аккаунт прогона - всегда аккаунт в работе у панели провайдера, как у вкладок (ADR 0174): сам
 * прогон на другой не уходит. Человек выбрал другой - прогон переезжает сразу: идущий ход
 * обрывается, голова и карточка поднимаются заново поверх своих транскриптов на новом аккаунте
 * (CLI читает вход только при старте) и продолжают, как только ходы закроются (не дольше восьми
 * секунд). Лимит кончился - прогон стоит до сброса и в свой срок продолжает сам, на аккаунте,
 * который выбран тогда. Аккаунт не смог (модель не по силам, вход истёк) - прогон не падает, а ждёт
 * час, другого аккаунта или того же, выбранного заново.
 */

/** Окна, которые лимит называет, в которых отказ - это не лимит. */
const ALLOWED = new Set(['allowed', 'allowed_warning'])

const noteMove = (e: EngineCore, move: RunMove) => {
  e.run = {
    ...e.run,
    notes: [
      ...e.run.notes,
      {
        at: noteStamp(e.run.notes, Date.now()),
        stepKey: e.step?.key ?? '',
        text: '',
        who: 'panel',
        deliveredAt: 0,
        relayed: '',
        move,
      },
    ],
  }
}

/** Заметка таймлайна: прогон переезжает на аккаунт, который выбрал человек. */
const noteChoice = (e: EngineCore, to: string) =>
  noteMove(e, {
    reason: 'choice',
    from: e.host.accounts.label(e.accountId),
    to: e.host.accounts.label(to),
    waits: false,
    window: '',
    until: 0,
  })

/** Заменить процессы прямо сейчас: голову - поверх её разговора, карточку - тоже, если он есть. */
const swap = (e: EngineCore) => {
  const pending = e.pendingSwap

  if (!pending) return

  if (e.swapTimer) clearTimeout(e.swapTimer)

  e.swapTimer = null
  e.pendingSwap = null

  // Новому аккаунту модели прогона могут быть не по силам: это покажет первый ход на нём.
  if (!e.host.accounts.same(pending.to, e.accountId)) {
    e.movedHere = true
    e.provenModels.clear()
  }

  e.accountId = pending.to
  raiseHead(e, e.unfenced)

  const step = e.step
  const card = e.cardOf(step)

  if (e.card && step && card) {
    e.closeCard()

    const resume =
      step.conversationId && e.host.onDisk(step.conversationId) ? step.conversationId : ''

    e.cardStartsOver = !resume
    e.card = openCard(e, step, card, resume)

    // Вопросы умирают с процессом: продолжив, карточка спросит снова.
    if (e.resumeTo === 'question' || e.resumeTo === 'blocked') {
      e.questions = []
      e.deciding = ''
      e.run = { ...e.run, question: null }
      e.resumeTo = 'card'
    }
  }

  if (pending.thenResume) carryOnFromPause(e)

  e.changed()
}

/** Заменить, если ходы закрылись; карточку на вопросе не ждут - её ход сам не закроется. */
export const trySwap = (e: EngineCore): void => {
  if (!e.pendingSwap) return

  const onQuestion = ['question', 'blocked'].includes(e.resumeTo)
  const cardBusy = Boolean(e.card?.isTurnOpen) && !onQuestion

  if (!e.head?.isTurnOpen && !cardBusy) swap(e)
}

/** Сменить процессы, как закроются ходы; упрямый процесс снимается через восемь секунд. */
const beginSwap = (e: EngineCore, to: string, thenResume: boolean) => {
  if (e.swapTimer) clearTimeout(e.swapTimer)

  e.pendingSwap = { to, thenResume }
  e.changed()
  e.swapTimer = setTimeout(() => swap(e), SWAP_GRACE_MS)
  trySwap(e)
}

/** Отказ аккаунту в силе: свой у прогона или общий с вкладками (тот - всегда лимит); null - нет. */
const refusalOf = (e: EngineCore, id: string, now: number): Refusal | null => {
  const own = e.refusals.get(id)
  const mine = own && own.until > now ? own : null
  const shared = e.host.accounts.refusedUntil(id, now)

  return shared !== null && shared > (mine?.until ?? 0) ? { until: shared, reason: 'limit' } : mine
}

/** Ждать сброса на выбранном аккаунте; в срок прогон пробует снова сам. */
const restOnLimit = (e: EngineCore, here: string, refusal: Refusal, relief: Relief) => {
  const at = retryAt(refusal.until, Date.now())
  const { reason } = refusal
  const account = e.host.accounts.label(here)
  // Окно названо отказом этого аккаунта; у выбранного после отказа - не известно.
  const named = e.host.accounts.same(here, relief.account) && reason === relief.reason
  const window = named ? relief.window : ''

  if (e.restTimer) clearTimeout(e.restTimer)

  e.resting = { ...relief, account: here, reason }
  e.run = { ...e.run, limit: { account, window, until: at, reason } }
  noteMove(e, { reason, from: account, to: '', waits: true, window, until: at })
  e.changed()
  e.restTimer = setTimeout(
    () => {
      e.restTimer = null

      const resting = e.resting

      // Прогон пошёл или встал на паузу человека - ждать больше нечего.
      if (!resting || e.phase !== 'paused') return

      e.resting = null
      e.run = { ...e.run, limit: null }
      goOn(e, resting, true)
    },
    Math.max(0, at - Date.now()) + RESET_SLACK_MS,
  )
}

/**
 * Идти дальше на аккаунте, выбранном сейчас: ему отказано - ждать сброса; это другой аккаунт,
 * процессы уже меняются или их надо поднять заново (restart) - сменить их; иначе продолжить с
 * паузы. Прогон на паузе человека не ждёт сброса: попробует, когда тот продолжит.
 */
const goOn = (e: EngineCore, relief: Relief, restart: boolean): void => {
  if (e.phase === 'over') return

  const { same, current } = e.host.accounts
  const here = current()
  const refusal = refusalOf(e, here, Date.now())
  const moves = !same(here, e.accountId) || e.pendingSwap !== null

  // Человек выбрал не тот аккаунт, которого прогон ждал: в таймлайне - его выбор.
  if (!same(here, relief.account)) noteChoice(e, here)

  if (refusal && relief.thenResume) {
    // Ждать - уже на выбранном: на покинутом аккаунте прогон не работает и вопроса не держит.
    if (moves) beginSwap(e, here, false)

    return restOnLimit(e, here, refusal, relief)
  }

  if (moves || restart) return beginSwap(e, here, relief.thenResume)
  if (relief.thenResume) carryOnFromPause(e)

  e.changed()
}

/** Решить, ждать или идти, - вне потока процесса, который отказал. */
const relieve = (e: EngineCore) => {
  const relief = e.pendingRelief

  if (!relief || e.phase === 'over') return

  e.pendingRelief = null
  goOn(e, relief, false)
}

/** Аккаунт отказал прогону: пауза до того, как ход закроется, и ожидание сброса. */
export const ranIntoLimit = (e: EngineCore, reason: 'limit' | 'unfit'): void => {
  if (e.phase === 'over' || e.settlingAccount()) return

  const now = Date.now()
  // Не раньше минуты: сброс из старой строки лимита мог уже пройти, а отказ - нет.
  const until = reason === 'unfit' ? now + UNFIT_MS : retryAt(e.lastStop?.resetsAt ?? null, now)

  if (reason === 'limit') e.host.accounts.noteRefused(e.accountId, until)
  // Своя копия - только того, чего общая память не помнит: её отказ снимут и вкладки, ответив.
  if (reason === 'unfit' || e.host.accounts.refusedUntil(e.accountId, now) === null) {
    e.refusals.set(e.accountId, { until, reason })
  }

  const paused = e.phase === 'paused'

  if (!paused) halt(e)

  e.pendingRelief = {
    account: e.accountId,
    window: e.lastStop?.window ?? '',
    reason,
    thenResume: !paused,
  }
  e.changed()
  setTimeout(() => relieve(e), 0)
}

/** Строка процесса о лимите: окно и сброс заранее, отказ - словом CLI, только свой. */
export const noticeLimit = (e: EngineCore, session: ScenarioSession, message: CliMessage): void => {
  if (e.head !== session && e.card !== session) return

  if (message.type === 'rate_limit_event') {
    e.host.accounts.noteLimitEvent?.(e.accountId, message)

    const info = recordField(message, 'rate_limit_info')
    const resetsAt = numberField(info, 'resetsAt') * 1000
    const status = stringField(info, 'status').toLowerCase()

    if (status && !ALLOWED.has(status) && resetsAt > 0) {
      e.lastStop = { window: stringField(info, 'rateLimitType'), resetsAt }
    }
  }

  const own = !message['parent_tool_use_id']

  if (message.type === 'assistant' && own && message['error'] === 'rate_limit')
    ranIntoLimit(e, 'limit')
  // Вход истёк или из аккаунта вышли (вкладки ловят то же слово): ждать, а не судить ход ошибкой.
  if (message.type === 'assistant' && own && message['error'] === 'authentication_failed')
    ranIntoLimit(e, 'unfit')

  if (message.type === 'result' && message['is_error'] !== true) {
    e.provenModels.add(session.model)
    // Аккаунт ответил: его прежний отказ этому прогону больше не в силе.
    e.refusals.delete(session.accountId)
  }
}

/** Процесс на аккаунте, куда прогон переехал посреди работы, упал, не пройдя ни хода на своей модели. */
export const untried = (e: EngineCore, session: ScenarioSession): boolean =>
  e.movedHere && !e.provenModels.has(session.model)

/** Лимит больше не пережидается: прогон пошёл или встал на паузу человека. */
export const stopResting = (e: EngineCore): void => {
  if (e.restTimer) clearTimeout(e.restTimer)

  e.restTimer = null
  e.resting = null
  e.run = { ...e.run, limit: null }
}

/** Человек сменил аккаунт в работе: прогон идёт за ним сразу, как вкладки. */
export const follow = (e: EngineCore): void => {
  // Решение после отказа лимита ещё впереди - оно само возьмёт выбранный аккаунт.
  if (!e.started || e.phase === 'over' || e.pendingRelief) return

  const to = e.host.accounts.current()
  const { same } = e.host.accounts

  // Ждёт сброса: на только что выбранном аккаунте, может быть, ждать нечего.
  if (e.resting) {
    const relief = e.resting

    if (same(to, relief.account)) {
      // Тот же выбран заново (вошли снова): «не смог» проверить сразу, лимит - ждать сброса.
      if (relief.reason !== 'unfit') return

      e.refusals.delete(to)
    }

    stopResting(e)

    return goOn(e, relief, true)
  }

  const pending = e.pendingSwap

  if (same(to, pending?.to ?? e.accountId)) return

  // Процессы уже меняются: ход прерван, а продолжать ли - решит выбор нового аккаунта.
  const thenResume = pending ? pending.thenResume : e.phase !== 'paused'

  if (!pending && thenResume) halt(e)

  goOn(e, { account: pending?.to ?? e.accountId, window: '', reason: 'limit', thenResume }, false)
}

/**
 * Человек продолжил прогон: на аккаунте, выбранном сейчас, и сразу, даже если ждали сброса -
 * человек может знать больше часов.
 */
export const resumeNow = (e: EngineCore): void => {
  stopResting(e)

  const here = e.host.accounts.current()

  if (e.host.accounts.same(here, e.accountId)) return carryOnFromPause(e)

  noteChoice(e, here)
  beginSwap(e, here, true)
}
