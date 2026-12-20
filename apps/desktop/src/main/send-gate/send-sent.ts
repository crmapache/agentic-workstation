/**
 * Ушло ли сообщение (ADR 0255) - общее у Browser и Computer Use. Поле пустеет не в миг нажатия:
 * сайт сначала отправляет, потом очищает (поддержка AWS - 1-3 с). Спросить сразу - получить
 * «могло не уйти» про сообщение, которое ушло.
 */

/** Сколько ждать, пока поле отпустит сообщение, и как часто смотреть. */
const SENT_WAIT_MS = 6000
const SENT_POLL_MS = 200

/** Отпустило ли поле сообщение: ждём, пока holds не станет ложью; не дождались - false. */
export const waitSent = async (
  holds: () => boolean | Promise<boolean>,
  sleep: (ms: number) => Promise<void>,
): Promise<boolean> => {
  for (let waited = 0; waited <= SENT_WAIT_MS; waited += SENT_POLL_MS) {
    if (!(await holds())) return true

    await sleep(SENT_POLL_MS)
  }

  return false
}
