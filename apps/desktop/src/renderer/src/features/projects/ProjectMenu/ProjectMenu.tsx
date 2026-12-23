import { useTranslation } from 'react-i18next'

import { Avatar } from '@agentic-workstation/ui/Avatar'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { MenuSection } from '@agentic-workstation/ui/MenuSection'
import { MenuSeparator } from '@agentic-workstation/ui/MenuSeparator'

import { PROJECT_ACTIONS } from '../project-actions.constants'
import { useProjectActionRunner } from '../project-actions.hooks'
import { useProjectsStore } from '../projects.store'
import { displayPath } from '../../../lib/path.utils'
import { useAppInfo } from '../../../state/app-info.queries'
import { projectAvatar } from '../../../state/project-avatar.utils'
import { useSettingsSync } from '../../../state/settings-sync.queries'
import { useWorkspace, useWorkspaceActions } from '../../../state/workspace.queries'

/**
 * Меню проекта, как в WebStorm: создать, открыть, клонировать; открытые проекты (с
 * путём, текущий подсвечен), недавние - закрытые раньше - и те, что есть на других компьютерах
 * аккаунта, а здесь ещё нет (ADR 0280): нажатие клонирует.
 */
export const ProjectMenu = () => {
  const { t } = useTranslation()
  const { data: workspace } = useWorkspace()
  const { data: appInfo } = useAppInfo()
  const { openRecentProject, activateProject } = useWorkspaceActions()
  const runAction = useProjectActionRunner()
  const projects = workspace?.projects ?? []
  const recentProjects = workspace?.recentProjects ?? []
  const openClone = useProjectsStore((state) => state.openClone)
  const { elsewhere } = useSettingsSync()

  return (
    <Menu label={t('projects.menuLabel')} autoFocus>
      {PROJECT_ACTIONS.map(({ id, icon, labelKey }) => (
        <MenuItem key={id} icon={icon} label={t(labelKey)} onSelect={() => runAction(id)} />
      ))}

      {projects.length > 0 && <MenuSeparator />}
      {projects.length > 0 && (
        <MenuSection title={t('projects.openProjects')}>
          {projects.map((project) => (
            <MenuItem
              key={project.id}
              leading={<Avatar {...projectAvatar(project)} />}
              label={project.name}
              description={displayPath(project.rootPath, appInfo?.homeDir)}
              current={project.id === workspace?.activeProjectId}
              onSelect={() => activateProject(project.id)}
            />
          ))}
        </MenuSection>
      )}

      {recentProjects.length > 0 && <MenuSeparator />}
      {recentProjects.length > 0 && (
        <MenuSection title={t('projects.recentProjects')}>
          {recentProjects.map((project) => (
            <MenuItem
              key={project.rootPath}
              leading={<Avatar {...projectAvatar(project)} />}
              label={project.name}
              description={displayPath(project.rootPath, appInfo?.homeDir)}
              onSelect={() => openRecentProject(project.rootPath)}
            />
          ))}
        </MenuSection>
      )}

      {elsewhere.length > 0 && <MenuSeparator />}
      {elsewhere.length > 0 && (
        <MenuSection title={t('projects.elsewhere')}>
          {elsewhere.map((project) => (
            <MenuItem
              key={project.key}
              leading={<Avatar {...projectAvatar({ name: project.name })} />}
              label={project.name}
              description={project.key}
              hint={t('projects.cloneIt')}
              onSelect={() => openClone(project)}
            />
          ))}
        </MenuSection>
      )}
    </Menu>
  )
}
