import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

import type { LabAsk, LabReport } from './canvas-visit'

/** Папка черновика с этими файлами. */
export const draftFolder = async (files: Record<string, string | Buffer>): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'aw-canvas-'))
  for (const [path, body] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), body)
  }

  return root
}

export const PROTOTYPE = {
  'index.html': '<!doctype html><title>Card variants</title><script src="app.js"></script>',
  'app.js': 'document.body.textContent = "A"',
}

/** Невидимое окно без Electron: запоминает, что его просили открыть, и отвечает заданным. */
export const fakeLab = (answer: Partial<LabReport> = {}) => {
  const asks: LabAsk[] = []

  return {
    asks,
    answer,
    check: (ask: LabAsk): Promise<LabReport> => {
      asks.push(ask)

      return Promise.resolve({
        problems: [],
        notes: [],
        pages: [],
        shots: [],
        cover: Buffer.from('picture'),
        ...answer,
      })
    },
  }
}
