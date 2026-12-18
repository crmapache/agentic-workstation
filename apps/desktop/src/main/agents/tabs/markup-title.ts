import type { Conversation } from '@shared/conversation'
import { hasMarkup } from '@shared/message-markup'

import { draftTitle } from '../conversation/conversation.utils'
import type { HistoryName } from '../panel/new-tab'

/** Вкладка, которой можно сменить имя: читается и меняется её полями. */
type Named = {
  meta: Conversation
  update: (change: Pick<Conversation, 'title' | 'titleSource'>) => void
}

/**
 * Имя, записанное тегом вложения, - заново по журналу (ADR 0234): до него вкладка с карточкой
 * трекера звалась «<tracker-card link=…», а Codex своего имени не даёт, и тег стоял навсегда.
 * Такое имя - всегда начало сообщения, даже с рангом модели: Codex и Kimi отдавали его из
 * журнала как имя. В журнале первое сообщение целиком, драйвер называет его словами человека.
 * Журнал промолчал или дал то же - имя без тега, что от него осталось, догадкой; пусто -
 * заглушка, и вкладку назовёт следующее сообщение. Имя от человека и имя, сменённое за время
 * вопроса, не трогаются.
 */
export const renameMarkupTitle = async (
  runtime: Named,
  journalName: (projectPath: string, sessionId: string) => Promise<HistoryName | undefined>,
): Promise<void> => {
  const { title, titleSource, projectPath, sessionId } = runtime.meta

  if (titleSource === 'user' || !hasMarkup(title) || !sessionId) return

  const name = await journalName(projectPath, sessionId).catch(() => undefined)

  if (runtime.meta.title !== title || runtime.meta.titleSource !== titleSource) return
  if (name && !hasMarkup(name.title)) {
    runtime.update({ title: name.title, titleSource: name.source })

    return
  }

  const left = draftTitle(title)

  runtime.update(
    left ? { title: left, titleSource: 'heuristic' } : { title: '', titleSource: 'default' },
  )
}
