import { join } from 'node:path'

import { isRecord } from '@shared/records'

import { eachLine } from '../journal-lines'
import { projectSlug } from '../../claude/history/transcript-paths'
import type { JournalPlace } from './journal-desk'
import { JournalTail } from './journal-tail'
import { TranscriptSieve } from './transcript-sieve'

/** Вид строки с куском переписки: IDE гостя складывает их в свой файл. */
export const JOURNAL_LINE = 'aw_journal'

export const transcriptFile = (configDir: string, cwd: string, sessionId: string): string =>
  join(configDir, 'projects', projectSlug(cwd), `${sessionId}.jsonl`)

/** Инструменты, которых у хозяина нет: по их вызовам Claude Code перечитывал бы файлы с его диска. */
const NATIVE_TOOLS: readonly unknown[] = [
  'Read',
  'Write',
  'Edit',
  'NotebookEdit',
  'Bash',
  'Glob',
  'Grep',
]

const withGuestHands = (block: unknown): unknown =>
  isRecord(block) && block['type'] === 'tool_use' && NATIVE_TOOLS.includes(block['name'])
    ? { ...block, name: `mcp__hands__${block['name'] as string}` }
    : block

/** Строка чужой переписки: слова и вызовы; прочитанное состояние файлов и папка гостя - мимо. */
const forHost = (cwd: string) => (entry: Record<string, unknown>) => {
  const { toolUseResult: _files, ...rest } = entry
  const message = isRecord(rest['message']) ? rest['message'] : null
  const content = message?.['content']

  return {
    ...rest,
    ...('cwd' in rest && { cwd }),
    ...(message && {
      message: {
        ...message,
        ...(Array.isArray(content) && { content: content.map(withGuestHands) }),
      },
    }),
  }
}

/** Переписка, которую гость начал не здесь (на своём аккаунте): по ней сессия продолжится. */
export const transcriptPlace = (file: string, cwd: string): JournalPlace => ({
  file,
  shape: new TranscriptSieve(forHost(cwd)).pass,
})

/**
 * Переписка сессии для гостя с места, где он остановился. Начало файла просеивается заново: новые
 * строки ссылаются на старые, в том числе на выброшенные.
 */
export const transcriptTail = async (
  file: string,
  from: number,
  translate: (text: string) => string,
): Promise<JournalTail> => {
  const sieve = new TranscriptSieve()

  await eachLine(file, sieve.pass, from)

  return new JournalTail(file, from, (line) => {
    const kept = sieve.pass(line)

    return kept === null ? null : translate(kept)
  })
}
