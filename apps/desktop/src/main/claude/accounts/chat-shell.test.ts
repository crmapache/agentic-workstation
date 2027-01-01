import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { IS_WINDOWS } from '../../platform'
import { DRAWER_VARIABLE } from './account-env'
import { chatEnvScript, withChatShell, writeChatShell } from './chat-shell'
import { keychainStampFrom } from './login-stamp'

const run = promisify(execFile)
const DRAWER = '/accounts/s-work'

describe.skipIf(IS_WINDOWS)('команды чата и вход его аккаунта', () => {
  let root = ''
  let file = ''

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "chat shell's-"))
    file = await writeChatShell(join(root, 'accounts'))
    await mkdir(join(root, 'bin'))
    // Вместо CLI - программа, которая говорит, с каким хранилищем и словами её позвали.
    await writeFile(
      join(root, 'bin', 'claude'),
      `#!/bin/sh\necho "\${${DRAWER_VARIABLE}-none}|$*"\n`,
      { mode: 0o700 },
    )
  })

  afterEach(() => rm(root, { recursive: true, force: true }))

  /** Команда агента так, как её выполняет CLI: сперва файл окружения, потом сама команда. */
  const agent = async (command: string, env: Record<string, string> = {}) => {
    const chat = withChatShell(
      { PATH: `${join(root, 'bin')}:/usr/bin:/bin`, [DRAWER_VARIABLE]: DRAWER, ...env },
      file,
    )
    const { stdout } = await run('/bin/sh', ['-c', `. "$CLAUDE_ENV_FILE"\n${command}`], {
      env: chat,
    })

    return stdout.trim()
  }

  it('вход в отдельную папку не ложится в хранилище чата - и через вложенную оболочку', async () => {
    // Команда из случая 31 декабря: так вход Trilon лёг поверх рабочего аккаунта IDE.
    expect(
      await agent(
        `CLAUDE_CONFIG_DIR="${root}/trilon" /bin/sh -c 'command claude auth login --claudeai'`,
      ),
    ).toBe('none|auth login --claudeai')
    expect(await agent('claude --effort xhigh auth logout')).toBe('none|--effort xhigh auth logout')
    expect(await agent('claude setup-token')).toBe('none|setup-token')
  })

  it('работа и вопрос «кто вошёл» остаются на аккаунте чата', async () => {
    expect(await agent('claude -p "login to the site"')).toBe(`${DRAWER}|-p login to the site`)
    expect(await agent('claude auth status')).toBe(`${DRAWER}|auth status`)
    expect(await agent(`CLAUDE_CONFIG_DIR="${root}/empty" claude -p hi`)).toBe(`${DRAWER}|-p hi`)
  })

  it('папка, у которой есть свой вход, работает на нём', async () => {
    await mkdir(join(root, 'own'))
    await writeFile(join(root, 'own', '.credentials.json'), '{}')

    expect(await agent(`CLAUDE_CONFIG_DIR="${root}/own" claude -p hi`)).toBe('none|-p hi')
  })

  it('хранилище, названное командой самой, не трогается', async () => {
    expect(await agent(`${DRAWER_VARIABLE}=/other claude auth login`)).toBe('/other|auth login')
  })

  it('файл окружения самого человека выполняется первым', async () => {
    await writeFile(join(root, 'person.sh'), 'export FROM_PERSON=yes\n')

    expect(await agent('echo "$FROM_PERSON"', { CLAUDE_ENV_FILE: join(root, 'person.sh') })).toBe(
      'yes',
    )
    // IDE из своего же чата: свой файл сам себя не зовёт.
    expect(await agent('echo ok', { CLAUDE_ENV_FILE: file })).toBe('ok')
  })
})

describe('обёртка и отметка входа', () => {
  it('на Windows путь переводится для Git Bash', () => {
    expect(chatEnvScript('C:\\Users\\me\\bin', true)).toContain(
      `PATH="$(cygpath -u 'C:\\Users\\me\\bin')"":$PATH"`,
    )
  })

  it('отметка - время правки записи Keychain; записи нет - пусто', () => {
    expect(
      keychainStampFrom(
        '    "cdat"<timedate>=0x3230  "20261116235305Z\\000"\n' +
          '    "mdat"<timedate>=0x32303237303130313036333334395A00  "20270101063349Z\\000"\n',
      ),
    ).toBe('20270101063349Z')
    expect(keychainStampFrom('')).toBe('')
  })

  it('имя записи CLI - первые восемь знаков хеша пути, как считает обёртка', async () => {
    const { keychainService } = await import('./account-drawers')
    const hash = createHash('sha256').update('/x/y').digest('hex').slice(0, 8)

    expect(keychainService('/x/y')).toBe(`Claude Code-credentials-${hash}`)
  })
})
