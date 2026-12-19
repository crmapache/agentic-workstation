import { join } from 'node:path'

import type { TaskRun } from '@shared/tasks'

import { HiddenBook } from '../scenarios/store/hidden-book'
import { LockedFile, projectKey } from '../scenarios/store/locked-file'

/**
 * Книжки скрытых разговоров прогонов, по проекту: разговоры заданий не встают в историю и поиск
 * панели, пока человек не открыл прогон чатом. Своя книжка у каждого проекта - в userData.
 */
export class TaskHiddenBooks {
  private readonly books = new Map<string, HiddenBook>()

  constructor(
    private readonly dataDir: string,
    private readonly runs: () => readonly TaskRun[],
  ) {}

  of(projectPath: string): HiddenBook {
    let book = this.books.get(projectPath)

    if (!book) {
      const file = new LockedFile(
        join(this.dataDir, 'task-conversations', projectKey(projectPath), 'conversations.json'),
      )

      book = new HiddenBook(file, () =>
        Promise.resolve(
          this.runs()
            .filter((run) => run.projectPath === projectPath && run.sessionId)
            .map((run) => run.sessionId),
        ),
      )
      this.books.set(projectPath, book)
    }

    return book
  }
}
