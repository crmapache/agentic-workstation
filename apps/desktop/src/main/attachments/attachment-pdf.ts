import { stat, readFile } from 'node:fs/promises'

/** Больше - слов оттуда не достать за разумное время: файл посмотрит сам проверяющий. */
const PDF_MAX_BYTES = 60 * 1024 * 1024

/**
 * pdf.js без окна: обработчик, который в окне живёт в worker, встаёт в тот же процесс - библиотека
 * берёт его из globalThis. Грузится на первом PDF: разбирать мегабайт кода на старте IDE незачем.
 */
const loadPdf = async () => {
  // @ts-expect-error -- обработчик типов не везёт: он целиком отдаётся библиотеке.
  const worker: unknown = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')

  Object.assign(globalThis, { pdfjsWorker: worker })

  return import('pdfjs-dist/legacy/build/pdf.mjs')
}

/**
 * Слова из PDF, не больше max знаков (ADR 0302). Скан слов не отдаёт, битый файл - тоже: ответ пустой,
 * и проверяющий смотрит на картинку страницы.
 */
export const pdfText = async (
  path: string,
  max: number,
): Promise<{ text: string; isCut: boolean }> => {
  const { size } = await stat(path)

  if (size > PDF_MAX_BYTES) return { text: '', isCut: true }

  try {
    const { getDocument, VerbosityLevel } = await loadPdf()
    const data = new Uint8Array(await readFile(path))
    const task = getDocument({ data, verbosity: VerbosityLevel.ERRORS })

    try {
      const document = await task.promise
      let text = ''

      for (let page = 1; page <= document.numPages; page += 1) {
        const { items } = await (await document.getPage(page)).getTextContent()

        text += `${items.map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ''}` : '')).join('')}\n`

        if (text.length > max) return { text: text.slice(0, max), isCut: true }
      }

      return { text: text.trim(), isCut: false }
    } finally {
      await task.destroy()
    }
  } catch (error) {
    console.warn('[attachments] PDF не прочитан:', error)

    return { text: '', isCut: false }
  }
}
