import type { CapsuleView, ComputerWait, CapsuleAction, ComputerPermission } from '../computer'
import type { ProviderId } from '../providers'

/**
 * Часть контракта (contract.ts) про Computer Use (ADR 0057, 0079, 0130): капсула внизу экрана
 * спрашивает, что показать, и жмёт паузу и остановку; окно коннекторов просит разрешения macOS;
 * окно стрелки ИИ узнаёт о нажатиях руки; окно IDE - что пора показать чат, где шла работа.
 */
export type ComputerInvokeContract = {
  /** Что показывает капсула сейчас; компьютер свободен - null. */
  'computer:capsule': { request: void; response: CapsuleView | null }
  /** Пауза, продолжение или остановка; ответ - капсула после него. */
  'computer:control': { request: { action: CapsuleAction }; response: CapsuleView | null }
  /**
   * Попросить разрешение macOS: система ставит IDE в список и открывается его настройка. Не
   * macOS - false.
   */
  'computer:allow': { request: { permission: ComputerPermission }; response: boolean }
}

export type ComputerEventContract = {
  /** Капсула поменялась - только самой капсуле, окну IDE это не нужно. */
  'computer:capsuleChanged': CapsuleView | null
  /** Вызов Computer Use ждёт человека или дождался (ADR 0322) - окну IDE, строке вызова в чате. */
  'computer:waits': ComputerWait | null
  /** ИИ просит экран, и его есть кому услышать (ADR 0322) - окну IDE, звуку вопроса. */
  'computer:asked': null
  /** Рука ИИ нажала кнопку мыши; номер нажатия - круг от острия. Только окну стрелки ИИ. */
  'computer:pointerPressed': number
  /**
   * Работа на компьютере кончилась, и IDE вернула человека к чату (ADR 0130): проект и вкладку
   * уже выбрал главный процесс, окну - открыть панель провайдера.
   */
  'computer:returned': { provider: ProviderId }
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const COMPUTER_CHANNELS = {
  'computer:capsule': true,
  'computer:control': true,
  'computer:allow': true,
} satisfies Record<keyof ComputerInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const COMPUTER_EVENTS = {
  'computer:capsuleChanged': true,
  'computer:waits': true,
  'computer:asked': true,
  'computer:pointerPressed': true,
  'computer:returned': true,
} satisfies Record<keyof ComputerEventContract, true>
