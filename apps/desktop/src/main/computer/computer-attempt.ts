import { ComputerError } from './computer-error'
import { LOOK_AGAIN } from './computer-seen'

const MISMATCH_NEXT = 'Look at this screenshot before you click again.'

/**
 * Сделать действие. Проверка не пустила нажатие или набор (ADR 0119, 0173) - это ответ модели, а не
 * сбой: она видит, что там на самом деле, свежим снимком. Остальные ошибки идут дальше.
 */
export const attempt = async (
  work: () => Promise<string>,
): Promise<{ said: string; isRefusal: boolean }> => {
  try {
    return { said: await work(), isRefusal: false }
  } catch (error) {
    if (!(error instanceof ComputerError)) throw error
    if (error.code !== 'mismatch' && error.code !== 'moved') throw error

    const next = error.code === 'mismatch' ? MISMATCH_NEXT : LOOK_AGAIN

    return { said: `${error.message} ${next}`, isRefusal: true }
  }
}
