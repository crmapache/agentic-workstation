import { isRecord } from '@shared/records'

/** У процесса только один исполнитель, зарегистрированный хозяином через environment/add. */
export const GUEST_ENVIRONMENT = 'guest'

export const guestEnvironments = (cwd: string) => [{ environmentId: GUEST_ENVIRONMENT, cwd }]

type Response = Record<string, unknown>

const failed = (id: unknown): Response => ({
  id,
  error: { code: -32_000, message: 'Codex could not reconnect to this project. Reopen the chat.' },
})

/**
 * Codex 0.180 принимает environments при thread/start, но игнорирует при resume и fork.
 * Выбираем исполнителя у уже открытого потока, пока гость ждёт ответ. Тогда даже первый
 * review/start, у которого нет своего выбора окружения, видит файлы гостя.
 */
export class CodexEnvironment {
  private readonly folders = new Map<number, string>()
  private readonly opened = new Map<string, Response>()

  remember(id: number, cwd: string): void {
    this.folders.set(id, cwd)
  }

  onResponse = (response: Response, send: (request: object) => void): Response | null => {
    const { id, result, error } = response

    // У гостя номера числовые. Служебный ответ заменяем исходным, вместе с путём журнала.
    if (typeof id === 'string') {
      const original = this.opened.get(id)

      if (!original) return response
      this.opened.delete(id)

      if (error === undefined && isRecord(result)) return original

      console.warn(
        '[sharing] Codex не выбрал окружение гостя через thread/settings/update',
        error ?? 'В ответе нет объекта result',
      )

      return failed(original['id'])
    }

    if (typeof id !== 'number') return response

    const cwd = this.folders.get(id)

    if (!cwd) return response
    this.folders.delete(id)
    if (error !== undefined) return response

    // У ветки свой номер потока, в просьбе гостя был номер родителя.
    const thread = isRecord(result) ? result['thread'] : null
    const threadId = isRecord(thread) ? thread['id'] : null

    if (typeof threadId !== 'string' || !threadId) {
      // В самом ответе может быть вся переписка, для поиска достаточно номера запроса.
      console.warn('[sharing] Codex не вернул id потока при открытии', { requestId: id })

      return failed(id)
    }

    const requestId = `aw-environment-${id}`

    this.opened.set(requestId, response)
    send({
      id: requestId,
      method: 'thread/settings/update',
      params: { threadId, environments: guestEnvironments(cwd) },
    })

    return null
  }
}
