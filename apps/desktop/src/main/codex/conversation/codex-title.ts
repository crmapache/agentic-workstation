import { join } from 'node:path'

import type { ModelInfo, EffortLevel } from '@shared/conversation'
import { SECOND_MS } from '@shared/time-units'

import type { CodexCatalog } from '../catalog/codex-catalog'
import { lightestModel } from '../catalog/model-lineup'
import { TITLE_SCHEMA } from '../../providers/scenario-titles'
import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import type { TabTitles } from '../../agents/tabs/model-title'
import { ownTitle } from '../../agents/tabs/tab-names'
import { askCodexOnce } from '../../providers/codex/codex-ask'
import type { CodexRunFacts } from '../../providers/codex/codex-run-process'
import { codexOf } from './codex-conversation'

/** Имя - пара секунд ответа лёгкой модели; дольше ждать нечего: спросит следующее сообщение. */
const TITLE_MS = 45 * SECOND_MS

/** Пустая папка разового вопроса в данных IDE: без правил и файлов чужого проекта. */
const TITLES_DIR = 'tab-titles'

/** Сколько знаков каждого сообщения уходит модели: начала хватает, чтобы назвать разговор. */
const SAMPLE_CHARS = 600

/** Самые лёгкие уровни усилия по порядку: имя не требует рассуждений. */
const LIGHT_EFFORTS: readonly EffortLevel[] = ['minimal', 'low']

/**
 * Вопрос об имени вкладки - тем же видом, каким Claude Code называет свои разговоры: несколько
 * слов о сути, с заглавной только первое слово, на языке человека.
 */
export const titleQuestion = (prompts: readonly string[]): string =>
  [
    'Give this coding conversation a short title for its tab: 2 to 6 words about what the person',
    'wants, in the language they write in. Capitalize only the first word and proper names. No',
    'quotes, no trailing period, no words like "conversation" or "chat". Reply with JSON only:',
    '{"title": "..."}',
    '',
    'The person wrote:',
    ...prompts.map((prompt) => `- ${Array.from(prompt).slice(0, SAMPLE_CHARS).join('')}`),
  ].join('\n')

/** Имя из ответа модели - одной строкой по мерке имени вкладки; не ответила - null. */
export const titleOf = (output: unknown): string | null => {
  const title =
    typeof output === 'object' && output !== null ? (output as { title?: unknown }).title : null

  if (typeof title !== 'string') return null

  // Модель всё же обернула имя в кавычки или поставила точку - снимаются: на вкладке они лишние.
  return ownTitle(
    title
      .trim()
      .replace(/^["'«“]+|["'»”]+$/g, '')
      .replace(/\.$/, ''),
  )
}

/**
 * Модель и усилие вопроса: самая лёгкая модель линейки и её самый лёгкий уровень. Каталога нет -
 * модель Codex по умолчанию с её уровнем.
 */
export const titleChoice = (models: readonly ModelInfo[]): { model: string; effort: string } => {
  const model = lightestModel(models)
  const effort = LIGHT_EFFORTS.find((level) => model?.efforts?.includes(level) ?? level === 'low')

  return { model: model?.value ?? '', effort: model ? (effort ?? '') : '' }
}

/**
 * Имя потока у Codex: живой сессией, а без неё - процессом каталога (`thread/name/set`). Им же
 * панель пишет имя от человека; потока ещё нет - писать некуда.
 */
export const saveThreadName = async (
  catalog: Pick<CodexCatalog, 'rename'>,
  runtime: ConversationRuntime,
  title: string,
): Promise<void> => {
  const threadId = runtime.meta.sessionId
  const live = codexOf(runtime).live

  if (!threadId) return
  if (live) await live.server.request('thread/name/set', { threadId, name: title })
  else await catalog.rename(threadId, title)
}

/** Что именам вкладок нужно от панели Codex (codex-service.ts). */
export type CodexTitleSource = {
  readonly forRuns: CodexRunFacts
  readonly journals: CodexCatalog
  readonly place: { dataDir: string }
}

/**
 * Имена вкладок Codex (ADR 0249): сам Codex разговор не называет (`thread/name/updated` приходит
 * только на имя, данное руками), и вкладка носила начало первого сообщения. Имя даёт разовый
 * вопрос лёгкой модели на аккаунте в работе, вставшее имя пишется в поток - его видит и история.
 * source читается в момент вопроса: аккаунт и каталог к тому времени могли смениться.
 */
export const codexTitles = (source: CodexTitleSource): TabTitles => ({
  ask: async (prompts, projectPath) => {
    const facts = source.forRuns
    const answer = await askCodexOnce(facts, facts.accounts.own, {
      prompt: titleQuestion(prompts),
      schema: TITLE_SCHEMA,
      ...titleChoice(facts.models()),
      cwd: join(source.place.dataDir, TITLES_DIR),
      projectPath,
      timeoutMs: TITLE_MS,
    })

    if ('error' in answer) {
      console.warn(`[codex] имя вкладки: ${answer.error}`)

      return null
    }

    return titleOf(answer.output)
  },
  keep: (runtime, title) => saveThreadName(source.journals, runtime, title),
})
