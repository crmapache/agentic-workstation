import { join, basename } from 'node:path'

import type { ArtifactAsk, ArtifactWriting, ArtifactWritingFailure } from '@shared/artifacts'
import { MINUTE_MS } from '@shared/time-units'

import { skillText, blocksReference } from '@agentic-workstation/artifact-kit/guide/guide'

import { AiWritings } from '../agents/ai-writings'
import type { WritingResult } from '../agents/ai-writings'
import type { AskOnce, AskOnceResult } from '../providers/run-stream/ask-once'
import type { ArtifactService } from './artifact-service'

/** Модель читает проект и пишет страницу: столько же, сколько автор сценария. */
const WRITE_MS = 10 * MINUTE_MS
/** Сколько раз странице дают починиться: дальше модель ходит по кругу. */
const TRIES = 3

/**
 * Ответ - одна страница. Поля блоков схемой не описаны нарочно: их десятки видов, строгую схему
 * держат не все провайдеры, а проверка кита говорит о неверном поле точнее.
 */
const PAGE_SCHEMA = {
  type: 'object',
  properties: {
    page: { type: 'object', description: 'The page: title, lead, kind, lang, blocks.' },
  },
  required: ['page'],
}

const RULES = [
  'You write one page (an artifact) for the person. Your answer is a JSON object {"page": {...}} and nothing else.',
  'You have no artifact tools here: do not look for them. The IDE saves the page itself.',
  'The folder you are in is the project the page is about: read its files when the request needs facts from it. You can only read. Do not run anything.',
  'Files on the page (pictures) are only those that exist on disk, by full path.',
].join('\n')

export type ArtifactWriterHost = {
  service: ArtifactService
  /** Вопрос провайдеру из Settings → AI; модель подставляет сам. null - делать некому. */
  ask: ((ask: Omit<AskOnce, 'model'>) => Promise<AskOnceResult>) | null
  /** Папка для просьбы без проекта: пустая, чужого в ней нет. */
  dataDir: string
  onChange: (writings: ArtifactWriting[]) => void
  now: () => number
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const pageOf = (output: unknown): unknown =>
  isRecord(output) && isRecord(output['page']) ? output['page'] : output

const promptOf = (wish: string, last: { page: unknown; problems: string[] } | null) =>
  last
    ? `The page did not pass the check. Fix exactly these places and answer with the whole page again:\n${last.problems.map((line) => `- ${line}`).join('\n')}\n\nThe page:\n${JSON.stringify(last.page)}\n\nThe request it answers:\n${wish}`
    : `Make this page:\n${wish}`

/**
 * New artifact из раздела (ADR 0278, 0213): окно закрылось сразу, на полке стоит плитка «Writing...»,
 * готовая страница сохраняется сама. Пишет провайдер служебной работы, с чтением проекта и без
 * записи; отказ проверки он получает словами и чинит сам.
 */
export const artifactWriter = (host: ArtifactWriterHost) => {
  const asked = new Map<string, AbortController>()

  const write = async (
    ask: ArtifactAsk,
    signal: AbortSignal,
    alive: () => boolean,
  ): Promise<WritingResult<ArtifactWritingFailure>> => {
    if (!host.ask) return { failure: { error: 'noProvider', detail: '' } }
    let last: { page: unknown; problems: string[] } | null = null

    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      const answer = await host.ask({
        system: `${RULES}\n\n${skillText()}\n\n${blocksReference()}`,
        prompt: promptOf(ask.wish, last),
        schema: PAGE_SCHEMA,
        effort: 'medium',
        cwd: ask.projectPath ?? join(host.dataDir, 'artifact-writer'),
        readProject: true,
        timeoutMs: WRITE_MS,
        signal,
      })

      if (!alive() || signal.aborted) return { cancelled: true }
      if ('error' in answer) {
        return {
          failure: { error: answer.missing ? 'noProvider' : 'failed', detail: answer.error },
        }
      }
      const page = pageOf(answer.output)
      const saved = await host.service.save({
        id: null,
        page,
        note: '',
        author: 'ai',
        palette: ask.palette,
        project: ask.projectPath
          ? { name: basename(ask.projectPath), path: ask.projectPath }
          : null,
      })
      if (saved.ok) return { done: true }
      last = { page, problems: saved.problems }
    }

    return { failure: { error: 'refused', detail: last?.problems.join('\n') ?? '' } }
  }

  return new AiWritings<ArtifactAsk, ArtifactWritingFailure>({
    write: (id, ask, alive) => {
      const controller = new AbortController()
      asked.set(id, controller)

      return write(ask, controller.signal, alive).finally(() => asked.delete(id))
    },
    cancel: (id) => asked.get(id)?.abort(),
    crashed: { error: 'failed', detail: '' },
    onChange: host.onChange,
    now: host.now,
  })
}

export type ArtifactWriter = ReturnType<typeof artifactWriter>
