import { useTranslation } from 'react-i18next'

import type { ProjectOwner } from './project-avatar.types'
import { projectOwner } from './project-avatar.utils'
import { useWorkspace } from './workspace.queries'

/**
 * Чей предмет по папке проекта - значок и имя для Toast, Modal и Card (ADR 0238): уведомление и
 * прогон задания сразу говорят, из какого они проекта. Пустая папка - ничьё.
 */
export const useProjectOwner = (rootPath: string): ProjectOwner | undefined => {
  const { t } = useTranslation()
  const { data } = useWorkspace()

  return projectOwner(rootPath, data?.projects ?? [], t('projects.home'))
}
