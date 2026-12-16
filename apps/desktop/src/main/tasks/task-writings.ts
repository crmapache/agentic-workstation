import { worksUnattended } from '@shared/providers'
import type {
  TaskWriting,
  TaskWritingAsk,
  TaskWritingFailure,
  TaskWritingStarted,
} from '@shared/task-author'
import type { TaskDraft, TaskSaved } from '@shared/tasks'

import { AiWritings } from '../agents/ai-writings'
import type { WritingResult } from '../agents/ai-writings'
import type { TaskAuthor } from './task-author'

export type TaskWritingsHost = {
  author: Pick<TaskAuthor, 'write' | 'cancel'>
  /** Сохранить задание - тем же путём, что Save формы: проверки и сроки - у сервиса заданий. */
  save: (draft: TaskDraft) => Promise<TaskSaved>
  /** Папка - проект, который IDE знает: окну не верим. */
  folderKnown: (path: string) => boolean
  onChange: (writings: TaskWriting[]) => void
  now: () => number
}

/** Написать задание и сохранить поверх формы; убранное, пока ИИ писал, не сохраняется. */
const writeTask =
  (host: TaskWritingsHost) =>
  async (
    id: string,
    { draft, description }: TaskWritingAsk,
    alive: () => boolean,
  ): Promise<WritingResult<TaskWritingFailure>> => {
    const outcome = await host.author.write(draft.projectPath, id, description)

    if (!outcome.ok) {
      return outcome.cancelled
        ? { cancelled: true }
        : { failure: { error: outcome.error, detail: outcome.detail } }
    }

    if (!alive()) return { cancelled: true }

    const saved = await host.save({ ...draft, ...outcome.task })

    return saved.ok ? { done: true } : { failure: { error: 'notSaved', code: saved.code } }
  }

/**
 * Задания, которые ИИ пишет в фоне (ADR 0213): окно «New task» закрывается сразу, в списке
 * проекта стоит плашка с отменой, а написанное сохраняется само - проверить и поправить его
 * человек может потом, как любое задание. Плашки и повтор - общие (AiWritings), здесь - только
 * проверка просьбы и что значит «написать задание».
 */
export const taskWritings = (host: TaskWritingsHost) => {
  const writings = new AiWritings<TaskWritingAsk, TaskWritingFailure>({
    write: writeTask(host),
    cancel: (id) => host.author.cancel(id),
    crashed: { error: 'failed', detail: '' },
    onChange: host.onChange,
    now: host.now,
  })

  return {
    view: () => writings.view(),
    /**
     * Проект и провайдер проверяются сразу, а не через минуту в отказе плашки: их человек видит
     * в форме и может поправить, пока окно открыто.
     */
    start: (draft: TaskDraft, description: string): TaskWritingStarted => {
      if (!host.folderKnown(draft.projectPath)) return { ok: false, code: 'badFolder' }
      if (!worksUnattended(draft.provider)) return { ok: false, code: 'chatOnly' }

      return { ok: true, writings: writings.start({ description, draft: { ...draft, id: null } }) }
    },
    retry: (id: string) => writings.retry(id),
    drop: (id: string) => writings.drop(id),
    stopAll: () => writings.stopAll(),
  }
}

export type TaskWritings = ReturnType<typeof taskWritings>
