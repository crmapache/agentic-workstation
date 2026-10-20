import type { SearchHit, PaintedTerm, SearchCounts, AiSearchFailure } from '@shared/claude-search'

import type { SearchDesk } from '../../claude/search/search-desk'
import type { CommandScope } from './phone-commands'
import { ownConversation } from './phone-commands'

type Payload = Record<string, unknown>

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Сколько находок и сколько текста каждой едет на телефон (LIMIT_REMOTE, TEXT_REMOTE в ACC). */
export const PHONE_HITS = 30

export const PHONE_HIT_TEXT = 1_200

/** Запрос с телефона: поле поиска, а не вставленный лог; описание для модели - чуть длиннее. */
const MAX_QUERY_CHARS = 2_000
const MAX_ASK_CHARS = 4_000
const MAX_ID_CHARS = 100

const NO_COUNTS: SearchCounts = { chat: 0, project: 0, conversations: 0 }

/** Почему не вышел поиск модели - словами, которые телефон показывает как есть. */
const AI_FAILURES: Record<AiSearchFailure, string> = {
  'cli-not-found': 'Claude Code was not found on this machine.',
  outdated: 'This Claude Code is too old to search conversations.',
  corpus: 'The conversations could not be prepared for the search.',
  timeout: 'The search took too long.',
  failed: 'The search failed.',
  answer: 'The model’s answer could not be read.',
}

/** Находка для телефона - видом ACC: имя «своё» отличается от догадки, текст короче. */
const phoneHit = (hit: SearchHit) => ({
  conversationId: hit.conversationId,
  uuid: hit.uuid,
  speaker: hit.speaker,
  at: hit.at,
  title: hit.title,
  named: hit.titleSource !== 'heuristic',
  titleSource: hit.titleSource,
  messages: hit.messages,
  length: hit.length,
  snippet: hit.snippet,
  spans: hit.spans,
  text: hit.text.slice(0, PHONE_HIT_TEXT),
  truncated: hit.truncated || hit.text.length > PHONE_HIT_TEXT,
  ...(hit.reason && { reason: hit.reason }),
})

const searchResultsMessage = (
  id: string,
  found: {
    hits: readonly SearchHit[]
    terms: readonly PaintedTerm[]
    counts?: SearchCounts
    total?: number
    error?: string
  },
): string =>
  JSON.stringify({
    type: 'searchResults',
    id,
    hits: found.hits.slice(0, PHONE_HITS).map(phoneHit),
    terms: found.terms,
    counts: found.counts ?? NO_COUNTS,
    total: found.total ?? found.hits.length,
    ...(found.error && { error: found.error }),
  })

/** Первая строка слов CLI, не длиннее строки на экране; пусто - общее слово. */
const failureText = (reason: AiSearchFailure, detail: string): string => {
  const line = detail
    .split('\n')
    .map((part) => part.trim())
    .find(Boolean)

  if (!line) return AI_FAILURES[reason]

  return line.length > 160 ? `${line.slice(0, 160)}…` : line
}

/**
 * Поиск по разговорам проекта с телефона (SearchDesk в ACC): набранный запрос - в индекс,
 * описанный - модели, и его отмена. Ответ - спросившему: что ищут, касается его одного.
 * Прогон модели зовётся номером телефона под адресом устройства, чтобы чужой номер не
 * отменил чужой прогон - ни окна, ни другого телефона.
 */
export const runSearchCommand = async (
  scope: CommandScope,
  desk: SearchDesk,
  payload: Payload,
): Promise<void> => {
  const id = text(payload['id']).slice(0, MAX_ID_CHARS)
  const runId = `phone:${scope.deviceId}:${id}`

  if (!id) return

  if (payload['type'] === 'searchCancel') return desk.cancel(runId)

  if (payload['type'] === 'searchAi') {
    const outcome = await desk.ask(
      scope.projectPath,
      runId,
      text(payload['query']).slice(0, MAX_ASK_CHARS),
      (step) =>
        scope.answer(
          JSON.stringify({ type: 'searchProgress', id, kind: step.kind, subject: step.subject }),
        ),
    )

    // Отменённый - никому не новость: телефон уже ничего не ждёт.
    if (outcome.status === 'found')
      scope.answer(searchResultsMessage(id, { ...outcome, terms: [] }))
    if (outcome.status === 'failed') {
      scope.answer(
        searchResultsMessage(id, {
          hits: [],
          terms: [],
          error: failureText(outcome.reason, outcome.detail),
        }),
      )
    }

    return
  }

  // Разговор вкладки - по имени транскрипта: индекс знает разговоры по нему.
  const conversationId = ownConversation(scope, payload['sessionId'])
  const answer = await desk.find(scope.projectPath, {
    sessionId: conversationId ? scope.claude.runtime(conversationId).meta.sessionId : null,
    scope: payload['scope'] === 'chat' ? 'chat' : 'project',
    query: text(payload['query']).slice(0, MAX_QUERY_CHARS),
    matchCase: payload['matchCase'] === true,
    wholeWords: payload['wholeWords'] === true,
  })

  scope.answer(
    searchResultsMessage(id, {
      ...answer,
      ...(answer.failed && { error: 'The search failed.' }),
    }),
  )
}
