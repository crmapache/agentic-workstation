import { randomUUID } from 'node:crypto'

import { artifactLink } from '@shared/artifact-link'
import type { InboxItem } from '@shared/inbox'
import type { ProviderId } from '@shared/providers'

import type { ClaudeService } from '../claude/claude-service'
import { action, blankItem } from '../inbox/inbox-items'
import type { ScenarioProvider } from '../providers/scenario-provider'
import { workModels } from '../providers/service-work'
import type { ServiceAiService } from '../service-ai/service-ai-service'
import type { GuestWords } from './artifact-site'
import type { ArtifactWriterHost } from './artifact-writer'

const WORDS_KEY = 'artifact-words:'

/** Одно уведомление на страницу: новые слова гостей встают на место прежнего. Чьё оно - значком проекта. */
export const guestWordsItem = (
  { id, title, message, count }: GuestWords,
  projectPath: string | null,
): InboxItem =>
  blankItem({
    id: randomUUID(),
    kind: 'message',
    tone: 'info',
    title: `${message.by} commented on “${title}”`,
    // Слова гостя - чужой текст: без разметки, чтобы ссылка из него не стала кнопкой.
    body: [
      `> ${message.text
        .replace(/\s+/g, ' ')
        .slice(0, 300)
        .replace(/([\\`*_[\]<>])/g, '\\$1')}`,
      ...(count > 1 ? [`And ${count - 1} more.`] : []),
    ].join('\n\n'),
    source: 'Artifacts',
    projectPath: projectPath ?? '',
    key: `${WORDS_KEY}${id}`,
    actions: [action('open', { value: artifactLink(id), primary: true }), action('dismiss')],
  })

/**
 * Уведомления о словах, которые человек уже прочёл на самой странице - здесь или на другом компьютере, - и о
 * страницах, которых больше нет.
 */
export const readWordsItems = (items: readonly InboxItem[], fresh: ReadonlySet<string>): string[] =>
  items
    .filter((item) => item.doneAt === 0 && item.key?.startsWith(WORDS_KEY))
    .filter((item) => !fresh.has(item.key?.slice(WORDS_KEY.length) ?? ''))
    .map((item) => item.id)

/** Кто пишет страницу по просьбе из раздела: провайдер из Settings → AI и его модель автора. */
export const pageAuthor = (setup: {
  claude: ClaudeService
  serviceAi: ServiceAiService
  runners: ReadonlyMap<ProviderId, ScenarioProvider>
}): ArtifactWriterHost['ask'] => {
  const models = workModels(setup.claude)

  return (ask) => {
    const { provider, model } = setup.serviceAi.value
    const runner = setup.runners.get(provider)

    return runner
      ? runner.askOnce({ ...ask, model: models[provider].author(model) })
      : Promise.resolve({
          error: `${provider} does not write pages outside its chat.`,
          missing: true,
        })
  }
}
