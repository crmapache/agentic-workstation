import { useState } from 'react'
import type { KeyboardEvent } from 'react'

import type { AddConnectorError, AddConnectorOutcome } from '@shared/connectors'

import type { OnAdded } from './connectors.types'

/** Форма добавления коннектора: поля, правка, ошибка, «идёт», отправка и Enter в поле. */
export type ConnectorAddForm<F> = {
  fields: F
  set: <K extends keyof F>(key: K) => (value: F[K]) => void
  /** Несколько полей разом - имя своего типа, «несколько раз», подпись. */
  patch: (change: Partial<F>) => void
  error: AddConnectorError | null
  isBusy: boolean
  submit: () => Promise<void>
  /** Enter в поле добавляет коннектор. */
  handleKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
}

/**
 * Одна форма добавления на три места - обычный коннектор, ещё одно подключение своего типа и
 * коннектор от ИИ: любая правка поля гасит прошлую ошибку, отказ главного процесса исключением -
 * «failed», удалось - onAdded с id нового. Раньше каждая писала это сама, и у формы ИИ ошибка не
 * гасла, пока человек вводил ключ. add - своё действие формы.
 */
export const useConnectorAddForm = <F extends object>(
  initial: F | (() => F),
  add: (fields: F) => Promise<AddConnectorOutcome>,
  onAdded: OnAdded,
): ConnectorAddForm<F> => {
  const [fields, setFields] = useState<F>(initial)
  const [error, setError] = useState<AddConnectorError | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  const patch = (change: Partial<F>) => {
    setFields((previous) => ({ ...previous, ...change }))
    setError(null)
  }

  const set: ConnectorAddForm<F>['set'] = (key) => (value) => {
    setFields((previous) => ({ ...previous, [key]: value }))
    setError(null)
  }

  const submit = async () => {
    if (isBusy) return

    setIsBusy(true)

    try {
      const outcome = await add(fields)

      if (outcome.error) setError(outcome.error)
      else onAdded(outcome.id)
    } catch {
      // Главный процесс отказал исключением - поле не прошло проверку на границе.
      setError('failed')
    } finally {
      setIsBusy(false)
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return

    event.preventDefault()
    void submit()
  }

  return { fields, set, patch, error, isBusy, submit, handleKeyDown }
}
