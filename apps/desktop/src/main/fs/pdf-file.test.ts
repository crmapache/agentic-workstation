import { rm, mkdir, mkdtemp, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type { ProjectPdfRead } from '@shared/pdf-file'

import { fitsPdfTab, readPdfFile, readOutsidePdfFile } from './pdf-file'
import { PDF_FILE_MAX_BYTES } from './pdf-file.constants'

const PDF = Buffer.from('%PDF-1.7\n%%EOF\n')

let base = ''
let root = ''

const versionOf = (read: ProjectPdfRead) => (read.kind === 'pdf' ? read.version : null)

const bytesOf = (read: ProjectPdfRead) => (read.kind === 'pdf' ? Buffer.from(read.data) : null)

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'agentic-workstation-pdf-'))
  root = join(base, 'project')
  await mkdir(join(root, 'docs'), { recursive: true })
  await writeFile(join(root, 'docs', 'report.pdf'), PDF)
  await writeFile(join(root, '.env'), 'SECRET=1')
  await writeFile(join(base, 'outside.pdf'), PDF)
  await symlink(join(base, 'outside.pdf'), join(root, 'docs', 'escape.pdf'))
  await symlink(join(root, '.env'), join(root, 'docs', 'fake.pdf'))
  await symlink(join(root, 'docs', 'report.pdf'), join(root, 'alias.pdf'))
  await mkdir(join(root, 'folder.pdf'))
  await writeFile(join(root, 'huge.pdf'), '')
  await truncate(join(root, 'huge.pdf'), PDF_FILE_MAX_BYTES + 1)
})

afterAll(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('readPdfFile', () => {
  it('PDF проекта - байты ровно по файлу, размер и версия', async () => {
    const read = await readPdfFile(root, 'docs/report.pdf')

    expect(read).toMatchObject({ kind: 'pdf', size: PDF.length, realPath: null })
    expect(bytesOf(read)).toEqual(PDF)
    expect(read.kind === 'pdf' && read.data.byteLength).toBe(PDF.length)
    expect(versionOf(read)).toEqual(expect.any(String))
  })

  it('та же версия - unchanged, байты не пересылаются', async () => {
    const first = await readPdfFile(root, 'docs/report.pdf')

    expect(await readPdfFile(root, 'docs/report.pdf', versionOf(first))).toEqual({
      kind: 'unchanged',
    })
  })

  it('ссылка внутри проекта - документ и его настоящий путь', async () => {
    expect(await readPdfFile(root, 'alias.pdf')).toMatchObject({
      kind: 'pdf',
      realPath: 'docs/report.pdf',
    })
  })

  it('не PDF - ни по имени, ни по настоящему файлу', async () => {
    expect(await readPdfFile(root, '.env')).toEqual({ kind: 'notPdf' })
    expect(await readPdfFile(root, 'docs/fake.pdf')).toEqual({ kind: 'notPdf' })
  })

  it('нет файла, папка с именем PDF - missing', async () => {
    expect(await readPdfFile(root, 'docs/missing.pdf')).toEqual({ kind: 'missing' })
    expect(await readPdfFile(root, 'folder.pdf')).toEqual({ kind: 'missing' })
  })

  it('за проект не выходит: ни путём, ни ссылкой', async () => {
    expect(await readPdfFile(root, '../outside.pdf')).toEqual({ kind: 'failed', reason: 'outside' })
    expect(await readPdfFile(root, 'docs/escape.pdf')).toEqual({
      kind: 'failed',
      reason: 'outside',
    })
  })

  it('больше потолка - tooLarge с размером', async () => {
    expect(await readPdfFile(root, 'huge.pdf')).toEqual({
      kind: 'tooLarge',
      size: PDF_FILE_MAX_BYTES + 1,
      limit: PDF_FILE_MAX_BYTES,
    })
  })
})

describe('readOutsidePdfFile', () => {
  it('PDF вне проекта по абсолютному пути - байты и версия, повтор - unchanged', async () => {
    const read = await readOutsidePdfFile(join(base, 'outside.pdf'))

    expect(read).toMatchObject({ kind: 'pdf', size: PDF.length, realPath: null })
    expect(bytesOf(read)).toEqual(PDF)
    expect(await readOutsidePdfFile(join(base, 'outside.pdf'), versionOf(read))).toEqual({
      kind: 'unchanged',
    })
  })

  it('не PDF, нет файла, путь не абсолютный или сетевой', async () => {
    expect(await readOutsidePdfFile(join(root, 'docs', 'fake.pdf'))).toEqual({ kind: 'notPdf' })
    expect(await readOutsidePdfFile(join(base, 'gone.pdf'))).toEqual({ kind: 'missing' })
    expect(await readOutsidePdfFile('docs/report.pdf')).toEqual({
      kind: 'failed',
      reason: 'outside',
    })
    expect(await readOutsidePdfFile('//server/share/report.pdf')).toEqual({
      kind: 'failed',
      reason: 'outside',
    })
  })
})

describe('fitsPdfTab', () => {
  it('обычный файл до потолка - да; больше потолка, папка, нет файла - нет', async () => {
    expect(await fitsPdfTab(join(base, 'outside.pdf'))).toBe(true)
    expect(await fitsPdfTab(join(root, 'huge.pdf'))).toBe(false)
    expect(await fitsPdfTab(join(root, 'folder.pdf'))).toBe(false)
    expect(await fitsPdfTab(join(base, 'gone.pdf'))).toBe(false)
  })
})
