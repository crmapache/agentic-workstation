import { useRef, useState, useEffect } from 'react'

import type { SecretUse, SecretTarget } from '@shared/secrets'

import type { VaultNotice } from '../vault.types'
import { invoke } from '../../../lib/ipc'
import { useActiveProject } from '../../../state/workspace.queries'
import type { Revealed, SecretValues } from './EntryDetails.types'
import { msUntil } from './EntryDetails.utils'

/**
 * Секреты записи по нажатию человека: «глаз» открывает значение, и оно открыто, пока человек не
 * спрячет его тем же «глазом» или не закроет запись; код 2FA на конце срока сменяется новым сам.
 * Копию пишет главный процесс с пометкой «скрытое». Открытое живёт только в состоянии этого окна -
 * ни в кэше, ни в сторе - и пропадает с ним.
 */
export const useSecretValues = (
  entryId: string,
  onNotice: (notice: VaultNotice) => void,
): SecretValues => {
  const project = useActiveProject()
  const [shown, setShown] = useState<SecretValues['shown']>({})
  const timers = useRef(new Map<SecretTarget, number>())
  // Что человек открыл и ещё не спрятал: ответ, пришедший после «спрятать», не открывает заново.
  const wanted = useRef(new Set<SecretTarget>())
  const isMounted = useRef(true)

  useEffect(() => {
    const pending = timers.current

    isMounted.current = true

    return () => {
      isMounted.current = false

      for (const timer of pending.values()) window.clearTimeout(timer)

      pending.clear()
    }
  }, [])

  const forgetTimer = (target: SecretTarget) => {
    const timer = timers.current.get(target)

    if (timer !== undefined) window.clearTimeout(timer)

    timers.current.delete(target)
  }

  const hide = (target: SecretTarget) => {
    wanted.current.delete(target)
    forgetTimer(target)
    setShown((previous) => {
      const { [target]: _gone, ...rest } = previous

      return rest
    })
  }

  const show = (target: SecretTarget, revealed: Revealed) => {
    forgetTimer(target)
    setShown((previous) => ({ ...previous, [target]: revealed }))
  }

  const reveal = async (target: SecretTarget) => {
    if (!project) return

    try {
      const outcome = await invoke('secrets:reveal', { projectId: project.id, id: entryId, target })

      // Окно закрыли или значение спрятали, пока главный процесс отвечал: оно никуда не ложится.
      if (!isMounted.current || !wanted.current.has(target)) return
      if (!outcome.ok) {
        hide(target)
        onNotice({ kind: 'failed', code: outcome.code })

        return
      }

      show(target, { value: outcome.value, validUntil: outcome.validUntil })

      // Код 2FA истёк - строка берёт следующий и остаётся открытой: человек её не прятал.
      if (outcome.validUntil !== null) {
        timers.current.set(
          target,
          window.setTimeout(() => void reveal(target), msUntil(outcome.validUntil)),
        )
      }
    } catch (error) {
      console.warn('[vault] значение не открылось:', error)
      hide(target)
      onNotice({ kind: 'failed', code: 'notFound' })
    }
  }

  const toggle = (target: SecretTarget) => {
    if (shown[target]) {
      hide(target)

      return
    }

    wanted.current.add(target)
    void reveal(target)
  }

  const copy = async (target: SecretTarget) => {
    if (!project) return false

    try {
      const outcome = await invoke('secrets:copy', { projectId: project.id, id: entryId, target })

      onNotice(
        outcome.ok
          ? { kind: 'copied', clearsAt: outcome.clearsAt }
          : { kind: 'failed', code: outcome.code },
      )

      return outcome.ok
    } catch (error) {
      console.warn('[vault] значение не скопировалось:', error)
      onNotice({ kind: 'failed', code: 'notFound' })

      return false
    }
  }

  return { shown, toggle, copy }
}

/**
 * Журнал записи «Recent use»: читается при каждом раскрытии - ИИ мог подставить её минуту
 * назад. Значений в нём нет, только кто, что и куда; null - ещё читается.
 */
export const useEntryUses = (entryId: string) => {
  const project = useActiveProject()
  const [isOpen, setIsOpen] = useState(false)
  const [uses, setUses] = useState<SecretUse[] | null>(null)
  const [isFailed, setIsFailed] = useState(false)

  const toggle = async () => {
    if (isOpen) {
      setIsOpen(false)

      return
    }

    setIsOpen(true)
    setUses(null)
    setIsFailed(false)

    if (!project) return

    try {
      setUses(await invoke('secrets:uses', { projectId: project.id, id: entryId }))
    } catch (error) {
      console.warn('[vault] журнал записи не пришёл:', error)
      setIsFailed(true)
    }
  }

  return { isOpen, uses, isFailed, toggle: () => void toggle() }
}
