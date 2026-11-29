import type {
  MarkPoint,
  WalkthroughPen,
  WalkthroughMarksView,
  WalkthroughPanelView,
} from '../walkthrough'

/**
 * Часть контракта (contract.ts) про показ Walkthrough (ADR 0134, 0135, 0140): окно меток поверх
 * экрана спрашивает, что рисовать, когда открылось, получает каждую перемену и отдаёт пометки
 * человека; пульт звонка выключает микрофон, кладёт трубку, а в показе берёт и откладывает
 * инструмент и стирает пометки. Звонок начинает канал голоса (voice:start), показ - модель в нём.
 */
export type WalkthroughInvokeContract = {
  /** Что окно меток рисует сейчас: страница только открылась. */
  'walkthrough:view': { request: void; response: WalkthroughMarksView }
  /** Что показывает пульт: страница только открылась. */
  'walkthrough:panel': { request: void; response: WalkthroughPanelView }
  /** Выключить (true) или включить микрофон звонка с пульта. */
  'walkthrough:mute': { request: { on: boolean }; response: WalkthroughPanelView }
  /** Положить трубку с пульта. */
  'walkthrough:hangUp': { request: void; response: WalkthroughPanelView }
  /** Взять инструмент (тот же ещё раз или null - отложить). */
  'walkthrough:pick': { request: { pen: WalkthroughPen | null }; response: WalkthroughPanelView }
  /** Стереть пометки человека. */
  'walkthrough:erase': { request: void; response: WalkthroughPanelView }
  /** Человек нарисовал пометку: точки окна меток. */
  'walkthrough:stroke': { request: { pen: WalkthroughPen; points: MarkPoint[] }; response: void }
}

export type WalkthroughEventContract = {
  /** Метки поменялись - только окну меток. */
  'walkthrough:marks': WalkthroughMarksView
  /** Звонок, инструмент в руке или пометки поменялись - только пульту. */
  'walkthrough:panelChanged': WalkthroughPanelView
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const WALKTHROUGH_CHANNELS = {
  'walkthrough:view': true,
  'walkthrough:panel': true,
  'walkthrough:mute': true,
  'walkthrough:hangUp': true,
  'walkthrough:pick': true,
  'walkthrough:erase': true,
  'walkthrough:stroke': true,
} satisfies Record<keyof WalkthroughInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const WALKTHROUGH_EVENTS = {
  'walkthrough:marks': true,
  'walkthrough:panelChanged': true,
} satisfies Record<keyof WalkthroughEventContract, true>
