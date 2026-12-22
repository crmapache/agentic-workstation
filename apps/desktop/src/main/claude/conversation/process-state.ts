import type { CliMessage } from '../cli/cli-messages'

/**
 * Что знает о себе один процесс `claude -p` (ADR 0083). Живёт и умирает с ним: у каждой сессии
 * свой (ClaudeSession.state), поэтому новый процесс начинает с чистого без ручного сброса, а
 * новый признак процесса сбросить не забудут. Признаки разговора (последнее сообщение для отката,
 * имя от модели) - в ClaudeConversation.
 */
export class ProcessState {
  /**
   * Процесс только поднят: его первый пустой `result` (после --resume), не привязанный к нашему
   * сообщению, - не ход (turn-command.ts). Снимает settle.
   */
  private fresh: boolean
  /**
   * uuid нашего сообщения, которым начался идущий ход: по отметкам CLI о нём видно, кончился
   * ли ход (turn-command.ts). null - ход начал сам CLI.
   */
  turnCommand: string | null = null
  /** Имя от человека, которое уже получил этот процесс (tabs/tab-rename.ts). */
  namedAs: string | null = null
  /**
   * Ход отрезан откатом: CLI про него молчит, а то, что всё же пришло (поздний `result`,
   * хвост ответа), - лишнее. Снимается следующим сообщением человека и init основного хода.
   */
  discardStray = false
  /** init хода, который CLI начал сам, придержанный до следующей строки (wake-gate.ts). */
  heldWake: CliMessage | null = null
  /**
   * Окно контекста, с которым IDE подняла процесс (ADR 0267): null - не просила, undefined -
   * процесса ещё не было.
   */
  askedWindow: number | null | undefined = undefined
  /** Окно самой модели по итогу последнего хода: больше него CLI окна не даст. 0 - не говорил. */
  modelWindow = 0

  constructor(fresh: boolean) {
    this.fresh = fresh
  }

  get freshProcess(): boolean {
    return this.fresh
  }

  /**
   * Процесс больше не «только поднят»: CLI взял сообщение (отметка started, ответ модели),
   * рукопожатие или ход кончились итогом. Пустой итог дальше - ответ на сообщение. Снимается
   * только явно, в этих местах: любая новая строка «CLI взял сообщение» должна звать settle,
   * а общее правило «любая строка» приняло бы рукопожатие после --resume за конец хода.
   */
  settle(): void {
    this.fresh = false
  }
}
