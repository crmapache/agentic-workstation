import { app } from 'electron'

import type { ClaudeStatsInvokeContract } from '@shared/ipc/claude-stats.contract'

import type { ClaudeService } from '../claude/claude-service'
import type { WorkspaceService } from '../workspace/workspace-service'
import { StatsImages } from '../claude/stats/stats-images'
import type { InvokeHandlers } from './handle'
import { assertString } from './validate'
import { projectRootOf } from './workspace-handlers'

/** Имя картинки из окна: короткая строка, сам файл назовёт главный процесс. */
const MAX_IMAGE_NAME = 120

/**
 * Каналы статистики панели: вкладка, рука на клавиатуре, картинка в Загрузки, спасибо.
 * Проект - только открытый, по id вкладки проекта; логика - в main/claude/stats.
 */
export const createClaudeStatsHandlers = (
  workspace: WorkspaceService,
  claude: ClaudeService,
): Pick<InvokeHandlers, keyof ClaudeStatsInvokeContract> => {
  const images = new StatsImages(() => app.getPath('downloads'))
  const { collector } = claude.stats

  return {
    'claudeStats:get': ({ projectId }) =>
      claude.stats.view(projectId === null ? null : projectRootOf(workspace, projectId)),
    'claudeStats:activity': ({ projectId, conversationId }) => {
      if (conversationId !== null) assertString(conversationId, 'conversationId')

      collector.activity(projectRootOf(workspace, projectId), conversationId)
    },
    'claudeStats:saveImage': ({ name, data }) => {
      assertString(name, 'name')
      assertString(data, 'data')

      return images.save(name.slice(0, MAX_IMAGE_NAME), data)
    },
    'claudeStats:revealImage': () => images.reveal(),
    'claudeStats:noteThanks': ({ projectId, way }) => {
      assertString(way, 'way')

      // Неизвестный способ сборщик не запишет: книга не держит слов, которых никто не решал.
      collector.thanks(projectRootOf(workspace, projectId), way)
    },
  }
}
