import type { WorkModels } from '../service-work'
import type { ClaudeService } from '../../claude/claude-service'

/** Дешёвая модель проверок: суждение «событие или шум» умному не нужно. */
const CHECK_MODEL = 'haiku'

/** Пол модели автора: на Haiku текст прогона выходит пересказом просьбы, а не инструкцией. */
const authorModel = (model: string) => (!model || /haiku/i.test(model) ? 'sonnet' : model)

/**
 * Модели служебных работ на Claude Code: выбранная в Settings → AI или своя у работы - проверки
 * на Haiku, автор заданий на модели новой вкладки, не ниже Sonnet.
 */
export const claudeWorkModels = (claude: ClaudeService): WorkModels => ({
  check: (chosen) => chosen || CHECK_MODEL,
  author: (chosen) =>
    authorModel(chosen || (claude.panel.newTabPrefs(claude.settings.prefs).newTabModel ?? '')),
})
