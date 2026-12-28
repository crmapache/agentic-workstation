import { rm, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { AttachmentLink } from '../attachment-desk'
import { AttachmentGuard } from '../attachment-guard'
import { AttachmentService } from '../attachment-service'
import type { LastWord } from '../attachment-service'
import { AttachmentShelf } from '../attachment-shelf'
import type { AskOnce, AskOnceResult } from '../../providers/run-stream/ask-once'

export const PROJECT = '/work/bank'

/** Полка во временной папке: проверяющий, буфер, часы и последние слова человека - по команде теста. */
export const shelfKit = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aw-shelf-'))
  const guard = await AttachmentGuard.open(dir)
  const shelf = await AttachmentShelf.open(join(dir, 'attachments'))
  const world = {
    answer: { text: '', output: { ok: true, seen: 'Invoice MZ4', problem: '' } } as AskOnceResult,
    asked: [] as AskOnce[],
    clipboard: { files: [] as string[], image: false },
    lastWord: 'nobody' as LastWord,
    now: 1_000,
    vault: null as RegExp | null,
  }
  const service = new AttachmentService({
    shelf,
    ask: (_provider, ask) => {
      world.asked.push(ask)

      return Promise.resolve(world.answer)
    },
    choice: () => ({ provider: 'claude', model: '' }),
    vault: () => world.vault,
    preview: () => Promise.resolve(null),
    lastWord: () => Promise.resolve(world.lastWord),
    clipboard: () => Promise.resolve(world.clipboard),
    now: () => world.now,
  })
  const link = new AttachmentLink(guard)

  link.service = service
  await guard.set(PROJECT, true)

  const desk = (conversationId: string | null = 'chat') => {
    const found = link.deskFor({ projectPath: PROJECT, conversationId })

    if (!found) throw new Error('The project is not guarded')

    return found
  }

  return {
    dir,
    guard,
    link,
    service,
    shelf,
    world,
    desk,
    /** Файл человека на диске. */
    file: async (name: string, content: string | Buffer = 'Invoice MZ4') => {
      const path = join(dir, name)

      await writeFile(path, content)

      return path
    },
    dispose: () => rm(dir, { recursive: true, force: true }),
  }
}
