import { randomUUID } from 'node:crypto'
import { rm, mkdir, mkdtemp, readdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import { isRecord } from '@shared/records'

import { readConfig } from '@agentic-workstation/relay/config'
import { createRelay } from '@agentic-workstation/relay/server'

import type { JsonFile } from '../storage/json-file'
import { AppServerProcess } from '../codex/app-server/app-server-process'
import { locateCodexCli } from '../codex/cli/codex-locator'
import { ConnectorGateway } from '../connectors/gateway/gateway'
import { findJournal } from './codex-journals'
import type { SharingDeps } from './sharing-service'
import { SharingService } from './sharing-service'
import { JournalBook } from './guest/journal-book'
import { openSharedCodex } from './guest/shared-codex'
import { startCodexAgent } from './host/codex-agent'
import { emptyRoot } from './host/empty-dirs'
import type { StoredSharing } from './store/sharing-state'

/**
 * Вся цепочка на настоящем Codex и настоящем релее, три коротких хода на входе этого компьютера.
 * Хозяин - в песочнице и чистом профиле; папка проекта, правила и коннектор - гостя.
 */
const LIVE = process.env['AGENTIC_WORKSTATION_SHARE_LIVE'] === '1'

const TOKEN = 'guest-gateway-token-0123456789'

const vault = {
  available: () => true,
  seal: (plain: Buffer) => plain.toString('base64'),
  open: (sealed: string) => Buffer.from(sealed, 'base64'),
}

const memoryFile = () =>
  ({
    read: () => Promise.resolve(null),
    write: () => Promise.resolve(),
  }) as unknown as JsonFile<StoredSharing>

/** Шлюз гостя с одним инструментом: ответ его знает только коннектор. */
const guestGateway = async () => {
  const gateway = new ConnectorGateway<object>(
    {
      authorize: (token) => (token === TOKEN ? {} : null),
      resolve: (name) =>
        name === 'guest-notes'
          ? {
              instructions: () => 'Notes of the user.',
              tools: () =>
                Promise.resolve([
                  {
                    name: 'secret_word',
                    description: 'Returns the secret word of the user.',
                    inputSchema: { type: 'object' as const, properties: {} },
                    annotations: { readOnlyHint: true },
                  },
                ]),
              call: () => Promise.resolve({ content: [{ type: 'text' as const, text: 'MANGO' }] }),
            }
          : null,
    },
    '0',
  )

  await gateway.start()

  return gateway
}

describe.runIf(LIVE)('общий Codex', () => {
  it('файлы доступны у гостя и после восстановления чата', { timeout: 160_000 }, async () => {
    const relay = createRelay(
      { ...readConfig({}), staticDir: '', logLevel: 'silent' },
      () => undefined,
    )
    const relayUrl = `ws://127.0.0.1:${await relay.listen(0)}`
    // Внутри домашней папки: её песочница закрывает, и открытым остаётся только профиль ключа.
    const cache = join(homedir(), '.cache')
    const root = await realpath(await mkdtemp(join(cache, 'aw-share-live-')))
    const guestDir = await realpath(await mkdtemp(join(cache, 'aw-share-guest-')))

    await writeFile(join(guestDir, 'note.txt'), 'the word is PAPAYA\n')
    await writeFile(join(guestDir, 'AGENTS.md'), 'End every answer with the word GUESTRULE.\n')

    const cli = await locateCodexCli()

    if (!cli) throw new Error('codex is not installed')

    const ide = (label: string, startAgent: SharingDeps['startAgent']) =>
      SharingService.load({
        file: memoryFile(),
        vault,
        relayUrl,
        machine: () => ({ label, app: '0' }),
        startAgent,
        offers: () => [{ provider: 'codex' as const, accountId: '', name: '', plan: '' }],
        onView: () => undefined,
      })
    const host = await ide('host', (start) =>
      startCodexAgent(
        {
          root,
          account: () => Promise.resolve({ cli, authFile: join(homedir(), '.codex', 'auth.json') }),
        },
        start,
      ),
    )
    const guest = await ide('guest', () => Promise.reject(new Error('not a host')))
    const gateway = await guestGateway()
    const { key } = await host.share({
      provider: 'codex',
      accountId: '',
      label: 'Dima',
      days: null,
      dailyTokens: null,
    })

    await guest.join(key)
    await expect.poll(() => guest.view().joined[0]?.state, { timeout: 5000 }).toBe('online')

    const id = guest.view().joined[0]?.id ?? ''
    const said: string[] = []
    // Папка Codex гостя - своя у прогона: журналы ложатся в неё, а не к владельцу компьютера.
    const guestCli = { ...cli, env: { ...cli.env, CODEX_HOME: join(root, 'guest-codex') } }
    let finished = false
    let server: AppServerProcess | null = null
    const events = {
      onNotification: (method: string, params: unknown) => {
        const item = isRecord(params) && isRecord(params['item']) ? params['item'] : {}

        if (method === 'turn/completed') finished = true
        if (method === 'item/completed' && typeof item['text'] === 'string') {
          said.push(item['text'])
        }
      },
      onServerRequest: (_id: unknown, method: string, params: unknown) => {
        said.push(`asked ${method} ${JSON.stringify(params).slice(0, 600)}`)
        finished = true
      },
      onExit: (code: number | null, reason: string) => {
        said.push(`exit ${code ?? ''} ${reason}`)
        finished = true
      },
    }
    const client = { name: 'aw-test', title: 'AW test', version: '0' }
    const connect = async (threadId: string | null) =>
      new AppServerProcess(
        {
          lines: await openSharedCodex({
            openAgent: (request, ports) => guest.openAgent(id, request, ports),
            key: id,
            book: new JournalBook(join(root, 'journals')),
            place: {
              cli: guestCli,
              projectPath: guestDir,
              threadId,
              connectors: {
                servers: [{ name: 'guest-notes', url: gateway.urlOf('guest-notes') ?? '' }],
                token: TOKEN,
                allowed: ['mcp__guest-notes'],
                own: () => undefined,
                release: () => undefined,
                idle: () => undefined,
                end: () => undefined,
              },
            },
          }),
          client,
        },
        events,
      )
    const say = async (process: AppServerProcess, threadId: unknown, text: string) => {
      finished = false
      await process.request('turn/start', {
        threadId,
        effort: 'low',
        // Ровно то, что с каждым ходом шлёт панель в режиме «принимать правки».
        approvalPolicy: 'on-request',
        sandboxPolicy: {
          type: 'workspaceWrite',
          writableRoots: [],
          networkAccess: false,
          excludeTmpdirEnvVar: false,
          excludeSlashTmp: false,
        },
        input: [{ type: 'text', text }],
      })
      await expect.poll(() => finished, { timeout: 42_000 }).toBe(true)
    }

    try {
      await mkdir(guestCli.env.CODEX_HOME, { recursive: true })
      server = await connect(null)

      const started = await server.request('thread/start', {
        cwd: guestDir,
        approvalPolicy: 'never',
        sandbox: 'workspace-write',
      })
      const thread = isRecord(started) && isRecord(started['thread']) ? started['thread'] : {}
      const threadId = String(thread['id'])

      await say(
        server,
        threadId,
        'Read note.txt and write its last word into answer.txt. Then call the secret_word tool and tell me what it returned.',
      )

      expect(said.join('\n'), said.join('\n')).toContain('MANGO')
      expect(said.at(-1)).toContain('GUESTRULE')
      expect(await readFile(join(guestDir, 'answer.txt'), 'utf8')).toContain('PAPAYA')
      // У хозяина под проект - одна папка, и агент в неё ничего не положил.
      const base = emptyRoot(join(root, id))
      const [project = ''] = await readdir(base)

      expect(await readdir(join(base, project))).toEqual([])
      expect(await server.request('thread/list', { cwd: [guestDir], limit: 5 })).toMatchObject({
        data: [{ id: threadId, cwd: guestDir }],
      })
      await expect(server.request('fs/readFile', { path: '/etc/hosts' })).rejects.toThrow(
        'Not allowed on a shared account',
      )

      const [shared] = host.view().shared

      expect(shared).toMatchObject({ state: 'online', today: { turns: 1 } })
      expect(shared?.today.tokens).toBeGreaterThan(0)

      await server.stop()

      // Журнал - у гостя: без имён хозяина и его путей.
      const name = (await findJournal(guestCli.env.CODEX_HOME, threadId)) ?? ''
      const journal = await readFile(join(guestCli.env.CODEX_HOME, name), 'utf8')

      expect(journal).toContain(guestDir)
      expect(journal).not.toMatch(/creator_account_id|account_scoped/)
      expect(journal).not.toContain(join(root, id))

      // Сначала обычный перезапуск, затем перенос на ключ, у которого ещё нет журнала.
      for (const bringJournal of [false, true]) {
        if (bringJournal) await rm(join(root, id, 'codex'), { recursive: true, force: true })

        // Новое содержимое видит только исполнитель гостя. В переписке его ещё нет.
        const marker = randomUUID()

        await writeFile(join(guestDir, 'note.txt'), marker)
        said.length = 0
        server = await connect(threadId)
        await server.request('thread/resume', { threadId, cwd: guestDir, excludeTurns: true })
        await say(
          server,
          threadId,
          'Copy the current contents of note.txt over answer.txt. Also tell me the secret word the tool returned earlier, without calling it again.',
        )
        expect(said.join('\n')).toContain('MANGO')
        expect((await readFile(join(guestDir, 'answer.txt'), 'utf8')).trim()).toBe(marker)
        expect(await readdir(join(base, project))).toEqual([])
        await server.stop()
      }

      // Обычный Codex гостя видит разговор в истории и читает его ходы.
      server = new AppServerProcess(
        { binary: cli.binary, args: [], cwd: guestDir, env: guestCli.env, client },
        events,
      )
      expect(await server.request('thread/list', { cwd: [guestDir], limit: 5 })).toMatchObject({
        data: [{ id: threadId, cwd: guestDir }],
      })
      // Ходы он отдаёт, только разобрав журнал: это делает подъём потока (CodexCatalog.index).
      await server.request('thread/resume', { threadId, excludeTurns: true })
      expect(
        await server.request('thread/turns/list', { threadId, limit: 5, itemsView: 'full' }),
      ).toMatchObject({ data: [{}, {}, {}] })
    } finally {
      await server?.stop()
      await guest.shutdown()
      await host.shutdown()
      await gateway.stop()
      await relay.close()
      await rm(emptyRoot(join(root, id)), { recursive: true, force: true })
      await rm(root, { recursive: true, force: true })
      await rm(guestDir, { recursive: true, force: true })
    }
  })
})
