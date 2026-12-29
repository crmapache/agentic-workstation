import { createReadStream } from 'node:fs'

import { LineSplitter } from './wire/line-splitter'

/**
 * Строки журнала по одной, до байта end: переписка с картинками - десятки мегабайт, и целиком в память
 * главного процесса ей нельзя.
 */
export const eachLine = async (
  file: string,
  onLine: (line: string) => void,
  end = Infinity,
): Promise<void> => {
  if (end <= 0) return

  const lines = new LineSplitter(onLine)

  // end у потока - последний байт включительно.
  for await (const chunk of createReadStream(file, { end: end - 1 })) lines.push(chunk as Buffer)
}
