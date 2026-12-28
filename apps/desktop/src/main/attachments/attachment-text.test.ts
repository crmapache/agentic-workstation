import { execFileSync } from 'node:child_process'
import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import { secretIn, isSecretName } from './attachment-secrets'
import { wordsOfXml, readFileText } from './attachment-text'

// Что проверяющий прочтёт из файла и какие файлы полка не возьмёт (ADR 0302).

let dir = ''

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aw-text-'))
})

afterAll(() => rm(dir, { recursive: true, force: true }))

/** Архив zip тем же tar, которым читает IDE. */
const zip = async (name: string, files: Record<string, string>) => {
  const root = join(dir, `${name}-files`)

  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true })
    await writeFile(join(root, path), content)
  }

  const target = join(dir, name)

  execFileSync('tar', ['--format', 'zip', '-cf', target, '-C', root, ...Object.keys(files)])

  return target
}

describe('текст файла', () => {
  it('текстовый файл - как есть, картинка - пусто', async () => {
    await writeFile(join(dir, 'a.csv'), 'имя,сумма')
    await writeFile(join(dir, 'b.png'), Buffer.from([0x89, 0x50, 0, 1]))

    expect((await readFileText(join(dir, 'a.csv'))).text).toBe('имя,сумма')
    expect((await readFileText(join(dir, 'b.png'))).text).toBe('')
  })

  it('документ Office - словами, вместе с примечаниями', async () => {
    const path = await zip('letter.docx', {
      'word/document.xml': '<w:p><w:t>Dear Vlad &amp; team</w:t></w:p><w:p><w:t>MZ4</w:t></w:p>',
      'word/comments.xml': '<w:p><w:t>remove before sending</w:t></w:p>',
      'word/styles.xml': '<w:style>ignored</w:style>',
    })
    const { text, members } = await readFileText(path)

    expect(text).toContain('Dear Vlad & team\nMZ4')
    expect(text).toContain('remove before sending')
    expect(text).not.toContain('ignored')
    expect(members).toEqual([])
  })

  it('архив - именами внутри, а его содержимое проверяется на ключи', async () => {
    const path = await zip('pack.zip', {
      'readme.txt': 'hello',
      'keys/server.txt': '-----BEGIN PRIVATE KEY-----',
    })
    const { members, inside } = await readFileText(path)

    expect(members.sort()).toEqual(['keys/server.txt', 'readme.txt'])
    expect(secretIn({ name: 'pack.zip', members, text: inside }, null)).toMatch(/private key/)
  })

  it('абзацы, строки и ячейки не слипаются', () => {
    expect(wordsOfXml('<row><c><v>1</v></c><c><v>2</v></c></row><row><c><v>3</v></c></row>')).toBe(
      '1\t2\n3',
    )
  })
})

describe('файлы ключей и паролей', () => {
  it('узнаются по имени, образец окружения и открытый сертификат - нет', () => {
    for (const name of ['.env', '.env.local', 'id_ed25519', 'cert.p12', 'base.kdbx', '.npmrc']) {
      expect(isSecretName(`/work/${name}`), name).toBe(true)
    }
    for (const name of ['.env.example', 'bank.pem', 'slides.key', 'environment.pdf']) {
      expect(isSecretName(`/work/${name}`), name).toBe(false)
    }
  })

  it('ключ в архиве назван', () => {
    expect(secretIn({ name: 'a.zip', members: ['app/.env'], text: '' }, null)).toMatch(/app\/\.env/)
  })
})
