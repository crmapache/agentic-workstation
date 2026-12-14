import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { isRecord } from '@shared/records'

import { stringField } from '../cli/cli-messages'
import { transcriptDirs } from '../history/transcript-paths'
import { isAgentName } from './fleet-transcript'

/** Сведения CLI об агенте или null: файла нет, он не прочитался или это не JSON. */
const readMeta = async (file: string): Promise<Record<string, unknown> | null> => {
  try {
    const meta: unknown = JSON.parse(await readFile(file, 'utf8'))

    return isRecord(meta) ? meta : null
  } catch {
    return null
  }
}

/**
 * id вызова Agent, которым агент запущен впервые: под ним CLI шлёт строки агента и после
 * продолжения сообщением (`AgentLines`). Поток его не называет - только сведения агента рядом с
 * транскриптом, `<разговор>/subagents/agent-<id>.meta.json`, поле toolUseId (CLI 2.1.331).
 * Сначала папка своего разговора, потом источника форка. Не нашлось - null: карточка остаётся
 * с одними шагами из task_progress. Имя проверяется до того, как встанет в путь.
 */
export const readAgentLaunch = async (
  projectPath: string,
  sessionIds: readonly string[],
  agentId: string,
): Promise<string | null> => {
  if (!isAgentName(agentId)) return null

  for (const dir of await transcriptDirs(projectPath)) {
    for (const sessionId of sessionIds) {
      const meta = await readMeta(join(dir, sessionId, 'subagents', `agent-${agentId}.meta.json`))
      const launchId = meta ? stringField(meta, 'toolUseId') : ''

      if (launchId) return launchId
    }
  }

  return null
}
