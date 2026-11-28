import { schemaNote } from '../run-stream/ask-once'
import type { EnginePrompt } from '../run-stream/claude-stream'
import type { AcpContentBlock } from '../../acp/protocol/acp-types'

/**
 * Сообщение прогона блоками ACP: бриф головы - первым блоком (агенту, который не принимает
 * указаний сессией), схема ответа - словами в каждом сообщении, картинки - блоками.
 */
export const runBlocksOf = (
  briefing: string,
  prompt: EnginePrompt,
  outputSchema: Record<string, unknown> | undefined,
): AcpContentBlock[] => {
  const text = [prompt.text, outputSchema ? schemaNote(outputSchema) : '']
    .filter(Boolean)
    .join('\n\n')

  return [
    ...[briefing, text]
      .filter(Boolean)
      .map((one): AcpContentBlock => ({ type: 'text', text: one })),
    ...prompt.images.map((image): AcpContentBlock => ({
      type: 'image',
      data: image.data,
      mimeType: image.mediaType,
    })),
  ]
}
