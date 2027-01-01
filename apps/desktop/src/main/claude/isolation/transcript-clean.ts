import { randomUUID } from 'node:crypto'
import { rm, open, stat, mkdir, rename, readdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'

import { forEachLine } from '../history/transcript-lines'
import { findTranscript } from '../history/transcript-paths'
import type { CleanBook } from '../../project-harness/clean-book'
import { orRefuse } from '../../project-harness/harness-refusal'
import { ideSkillsRoot } from '../../skills/ide-skill'
import { TranscriptSieve } from '../../sharing/host/transcript-sieve'
import { isConversationLine, withoutForeignText } from './transcript-context'

/** Сколько знаков копить до записи: транскрипт с картинками дорастает до гигабайта. */
const BATCH_CHARS = 4_000_000

/** Копия транскрипта без чужого контекста; file и target могут совпасть - замена целиком. */
const sieveInto = async (
  file: string,
  target: string,
  allowed: readonly string[],
): Promise<TranscriptSieve> => {
  const sieve = new TranscriptSieve(withoutForeignText(allowed), isConversationLine)
  const temporary = `${target}.${randomUUID()}.tmp`
  const handle = await open(temporary, 'wx', (await stat(file)).mode & 0o777)
  let batch: string[] = []
  let size = 0
  let writing = Promise.resolve()
  const flush = () => {
    const text = batch.join('')

    batch = []
    size = 0
    writing = writing.then(async () => {
      await handle.writeFile(text, 'utf8')
    })
  }

  try {
    await forEachLine(file, (line) => {
      const kept = line && sieve.pass(line)

      if (!kept) return

      batch.push(`${kept}\n`)
      size += kept.length
      if (size > BATCH_CHARS) flush()
    })
    flush()
    await writing
    await handle.close()
    await rename(temporary, target)
  } catch (error) {
    await writing.catch(() => undefined)
    await handle.close().catch(() => undefined)
    await rm(temporary, { force: true })
    throw error
  }

  return sieve
}

/** Разговоры субагентов сессии: модель может позвать прежнего агента, и он вернётся со своими. */
const agentJournals = async (transcript: string): Promise<string[]> => {
  const dir = join(transcript.slice(0, -'.jsonl'.length), 'subagents')
  const names = await readdir(dir, { recursive: true }).catch(() => [])

  return names.filter((name) => name.endsWith('.jsonl')).map((name) => join(dir, name))
}

/** Форк до строки, которую унесло сито, начинается с ближайшей оставшейся. */
export type CleanFork = { sourceSessionId: string; at: string }

export type CleanPlace = {
  /** Папка процесса: по ней CLI кладёт транскрипт. */
  cwd: string
  /** Исходный проект: его скиллы - проектные и в worktree. */
  root: string
  dataDir: string
}

/** Очистка транскриптов Claude Code для проекта «только проектный харнес». */
export class TranscriptCleaner {
  constructor(private readonly book: CleanBook) {}

  /**
   * Сессию сейчас продолжат: из её транскрипта и разговоров её субагентов уходит контекст прежних
   * запусков. Процесса у сессии в этот момент нет, файл заменяется целиком. Не вышло - отказ.
   */
  beforeResume(sessionId: string, place: CleanPlace): Promise<void> {
    return orRefuse('journal', async () => {
      const transcript = await findTranscript(place.cwd, sessionId)

      if (!transcript) return

      for (const file of [transcript, ...(await agentJournals(transcript))]) {
        if (await this.book.isClean(file)) continue

        await sieveInto(file, file, allowedOf(place))
        await this.book.note(file)
      }
    })
  }

  /**
   * Форк поднимается от источника, а в источнике ещё может работать его процесс: чужой файл не
   * трогаем, CLI ответвляется от чистой копии рядом с данными IDE. done - убрать её.
   */
  beforeFork(
    fork: CleanFork,
    place: CleanPlace,
  ): Promise<{ fork: CleanFork; done: () => Promise<void> }> {
    return orRefuse('journal', async () => {
      const source = await findTranscript(place.cwd, fork.sourceSessionId)

      if (!source) throw new Error(`no transcript of ${fork.sourceSessionId}`)

      const copy = join(forksDir(place.dataDir), `${randomUUID()}.jsonl`)

      await mkdir(dirname(copy), { recursive: true })

      const sieve = await sieveInto(source, copy, allowedOf(place))

      return {
        fork: { sourceSessionId: copy, at: sieve.kept(fork.at) ?? fork.at },
        done: () => rm(copy, { force: true }),
      }
    })
  }

  /** Процесс без личного слоя кончился: всё, что он дописал, уже чистое. */
  async afterExit(sessionId: string, cwd: string): Promise<void> {
    const transcript = await findTranscript(cwd, sessionId)

    if (!transcript) return

    for (const file of [transcript, ...(await agentJournals(transcript))])
      await this.book.note(file)
  }
}

const allowedOf = ({ cwd, root, dataDir }: CleanPlace): string[] => [
  cwd,
  root,
  ideSkillsRoot(dataDir),
]

const forksDir = (dataDir: string) => join(dataDir, 'project-harness', 'forks')

/** Копии форков, которые не убрал оборванный запуск IDE. */
export const dropForkCopies = (dataDir: string): Promise<void> =>
  rm(forksDir(dataDir), { recursive: true, force: true })
