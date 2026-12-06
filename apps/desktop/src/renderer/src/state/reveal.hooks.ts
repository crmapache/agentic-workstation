import { useTranslation } from 'react-i18next'

import { invoke } from '../lib/ipc'
import { isOutsidePath } from '../lib/path.utils'
import { IS_MAC } from '../lib/platform'
import { useActionNoticeStore } from './action-notice.store'

/**
 * Показать файл или папку в Finder (на Windows - в Проводнике) с выделенным: одно действие у
 * меню дерева, вкладки редактора и списка изменений (ADR 0164). Путь от корня проекта
 * ('' - сама папка проекта) - каналом files:reveal; файл вне проекта (вкладка, открытая
 * ссылкой из ленты) - fs:openOutside, который проверяет такие пути. Итога в углу нет - Finder
 * откроется сам; нечего показать - словами.
 */
export const useRevealInFolder = (projectId: string) => {
  const { t } = useTranslation()
  const show = useActionNoticeStore((state) => state.show)

  return (path: string) => {
    const shown = isOutsidePath(path)
      ? invoke('fs:openOutside', { projectId, path, reveal: true })
      : invoke('files:reveal', { projectId, path }).then((outcome) => outcome.ok)

    shown.then(
      (ok) => {
        if (!ok) show({ tone: 'danger', title: t('reveal.missing') })
      },
      (error: unknown) => {
        console.warn('[reveal] не показалось:', error)
        show({ tone: 'danger', title: t(IS_MAC ? 'reveal.failed' : 'reveal.failedWindows') })
      },
    )
  }
}
