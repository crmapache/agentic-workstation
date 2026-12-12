import { join } from 'node:path'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { tildeOf } from '../../scan/harness-files'
import { metaText, firstLineOf } from '../../scan/harness-markdown'
import { markdownFiles } from '../../scan/markdown-files'

/**
 * Свои промпты Codex (`prompts/*.md`, только верхний уровень): человек зовёт их
 * `/prompts:<имя>`. App-server, через который IDE ведёт Codex, их не разворачивает - в
 * разговорах IDE они не работают.
 */
export const promptItems = async (codexHome: string, home: string): Promise<FoundItem[]> => {
  const dir = join(codexHome, 'prompts')
  const group = tildeOf(dir, home)

  return (await markdownFiles(dir, 0)).map((prompt) => {
    const command = `/prompts:${prompt.stem}`

    return foundItem({
      provider: 'codex',
      level: 'user',
      kind: 'command',
      name: command,
      group,
      file: prompt.file,
      realFile: prompt.realFile,
      trigger: { type: 'invoke', command, model: false },
      rawDescription: metaText(prompt.meta, 'description') || firstLineOf(prompt.body),
      inactive: { reason: 'ide-unsupported' },
      content: prompt.text,
    })
  })
}
