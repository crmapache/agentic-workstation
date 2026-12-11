import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { useMutation, useIsMutating } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { type ActionNotice, useActionNoticeStore } from '../../state/action-notice.store'
import { QUERY_KEYS } from '../../state/query-keys'
import { commitPushNotice } from './commit-push.utils'
import { useGitRefresh } from './git.queries'

/**
 * Commit and push проекта: запуск, после - перечитать ветку, статусы и счёт строк. В угол окна
 * идёт только неудача (ADR 0179); новое нажатие убирает прошлую неудачу кнопки, чтобы после
 * удачного повтора там не висело устаревшее «не вышло». Чужой итог (дерево файлов, меню ветки)
 * не трогает. Идёт - видят все, кто зовёт хук (ключ мутации на проект); второе нажатие, пока
 * идёт первое, ничего не начинает.
 */
export const useCommitPush = (projectId: string) => {
  const { t } = useTranslation()
  const show = useActionNoticeStore((state) => state.show)
  const dismissIf = useActionNoticeStore((state) => state.dismissIf)
  const shown = useRef<ActionNotice | null>(null)
  const refresh = useGitRefresh(projectId)
  const mutationKey = QUERY_KEYS.gitCommitPush(projectId)
  const isRunning = useIsMutating({ mutationKey }) > 0
  const commit = useMutation({
    mutationKey,
    mutationFn: () => invoke('git:commitAndPush', { projectId }),
    onSettled: refresh,
  })

  const report = (notice: ActionNotice | null) => {
    shown.current = notice

    if (notice) show(notice)
  }

  const run = async () => {
    if (isRunning) return

    dismissIf(shown.current)

    try {
      report(commitPushNotice(await commit.mutateAsync(), t))
    } catch (error) {
      report({ tone: 'danger', title: t('git.commitPush.failed.commit'), details: String(error) })
    }
  }

  return { run, isRunning }
}
