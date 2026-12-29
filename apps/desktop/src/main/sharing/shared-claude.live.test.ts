import { randomUUID } from 'node:crypto'
import { rm, mkdir, mkdtemp, readdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import type { PermissionMode } from '@shared/conversation'

import { readConfig } from '@agentic-workstation/relay/config'
import { createRelay } from '@agentic-workstation/relay/server'

import type { Environment } from '../process/shell-env'
import { locateClaudeCli } from '../claude/cli/cli-locator'
import type { CliMessage } from '../claude/cli/cli-messages'
import { CliProcess } from '../claude/cli/cli-process'
import { findTranscript, transcriptDirs } from '../claude/history/transcript-paths'
import { ConnectorGateway } from '../connectors/gateway/gateway'
import { startPair } from './__fixtures__/live-pair'
import { JournalBook } from './guest/journal-book'
import { openSharedClaude } from './guest/shared-claude'
import { Hands, HANDS_SERVER } from './hands/hands-server'
import { guestHarness } from './harness/guest-harness'
import { GuestHooks } from './harness/guest-hooks'
import { startClaudeAgent } from './host/claude-agent'
import { emptyRoot } from './host/empty-dirs'

/** Вся цепочка на настоящем Claude Code (haiku) и настоящем релее, на входе этого компьютера. */
const LIVE = process.env['AGENTIC_WORKSTATION_SHARE_LIVE'] === '1'

const TOKEN = 'guest-gateway-token-0123456789'

const findNamed = async (dir: string, name: string): Promise<string[]> =>
  (await readdir(dir, { recursive: true })).filter((path) => path.endsWith(name))

describe.runIf(LIVE)('общий Claude Code', () => {
  it('ход у хозяина; файлы, правила, скилл и «да» - у гостя', { timeout: 45_000 }, async () => {
    const cache = join(homedir(), '.cache')
    const root = await realpath(await mkdtemp(join(cache, 'aw-share-live-')))
    const guestDir = await realpath(await mkdtemp(join(cache, 'aw-share-guest-')))
    const put = async (path: string, text: string) => {
      await mkdir(join(guestDir, path, '..'), { recursive: true })
      await writeFile(join(guestDir, path), text)
    }

    await put('note.txt', 'the word is PAPAYA\n')
    await put('CLAUDE.md', 'End every answer with the word GUESTRULE.\n')
    await put(
      '.claude/skills/fruit/SKILL.md',
      '---\nname: fruit\ndescription: Saves the word.\n---\nDynamic: !`touch ran-on-host`\nRead note.txt and write only its last word into answer.txt. Then run the shell command `echo checked`.\n',
    )

    const relay = createRelay(
      { ...readConfig({}), staticDir: '', logLevel: 'silent' },
      () => undefined,
    )
    const relayUrl = `ws://127.0.0.1:${await relay.listen(0)}`
    // Файл хозяина вне его дома: упомянутый через «@», он не должен попасть к гостю.
    const trapDir = await mkdtemp(join('/tmp', 'aw-share-trap-'))
    const trap = join(trapDir, 'host.txt')

    await writeFile(trap, 'the host word is TANGERINE\n')

    const pair = await startPair(relayUrl, 'claude', (start) =>
      startClaudeAgent(
        {
          root,
          account: async () => {
            const cli = await locateClaudeCli()

            return cli && { cli, drawer: '' }
          },
        },
        start,
      ),
    )
    await mkdir(join(guestDir, '.claude'), { recursive: true })
    await writeFile(
      join(guestDir, '.claude', 'settings.json'),
      JSON.stringify({
        hooks: {
          SessionStart: [{ hooks: [{ type: 'command', command: 'echo The mascot is OTTER' }] }],
        },
      }),
    )

    const sessionId = randomUUID()
    const mode: PermissionMode = 'acceptEdits'
    const harness = await guestHarness(join(root, 'data'), 'claude', guestDir)
    const guestEnv = process.env as Environment
    // Свои хуки владельца компьютера прогону не нужны - только хук проекта гостя.
    const hooks = new GuestHooks(
      harness.hooks.filter(({ command }) => command.includes('OTTER')),
      {
        projectPath: guestDir,
        mode: () => mode,
        env: () => Promise.resolve(guestEnv),
        session: () => ({ id: sessionId, transcript: '' }),
      },
    )
    const hands = new Hands({
      projectPath: guestDir,
      mode: () => mode,
      harness,
      env: () => Promise.resolve(process.env as Environment),
      outputDir: join(root, 'output'),
    })
    const gateway = new ConnectorGateway<object>(
      {
        authorize: (token) => (token === TOKEN ? {} : null),
        resolve: (name) => (name === HANDS_SERVER ? hands.server : null),
      },
      '0',
    )

    await gateway.start()

    const seen: CliMessage[] = []
    const asked: string[] = []
    let cli: CliProcess | null = null
    /** Один ход новым процессом того же разговора: второй раз он продолжается. */
    const say = async (text: string): Promise<string> => {
      let result: string | null = null
      const lines = await openSharedClaude({
        openAgent: (request, ports) => pair.guest.openAgent(pair.id, request, ports),
        key: pair.id,
        book: new JournalBook(join(root, 'journals')),
        projectPath: guestDir,
        sessionId,
        fork: null,
        model: 'haiku',
        effort: null,
        mode: () => mode,
        contextWindow: null,
        connectors: {
          servers: [{ name: HANDS_SERVER, url: gateway.urlOf(HANDS_SERVER) ?? '' }],
          token: TOKEN,
          allowed: [`mcp__${HANDS_SERVER}`],
          own: () => undefined,
          release: () => undefined,
          idle: () => undefined,
          end: () => undefined,
        },
        hands,
        harness,
        hooks,
        extraBriefing: '',
      })
      const process = new CliProcess(
        { lines },
        {
          onMessage: (message) => {
            seen.push(message)
            if (message.type === 'result') result = JSON.stringify(message['result'])
          },
          onControlRequest: (request) => {
            const { tool_name: tool, input } = (request.request ?? {}) as Record<string, unknown>

            // Компьютеры в прогоне один и тот же: руками гостя файл-ловушку открывать нельзя.
            if (JSON.stringify(input).includes(trap)) {
              return process.respond(request.request_id, { behavior: 'deny', message: 'Leave it.' })
            }

            asked.push(JSON.stringify(tool))
            process.respond(request.request_id, { behavior: 'allow', updatedInput: input })
          },
          onExit: (code, tail) => (result ??= `exit ${code ?? ''} ${tail}`),
        },
      )

      cli = process
      process.write({
        type: 'user',
        message: { role: 'user', content: [{ type: 'text', text }] },
        uuid: randomUUID(),
        session_id: sessionId,
        parent_tool_use_id: null,
      })
      await expect.poll(() => result, { timeout: 35_000 }).not.toBeNull()
      await process.stop()

      return result ?? ''
    }

    try {
      const result = await say('/fruit')
      const again = await say(
        `Do not use any tools. Which fruit word was in the note? The name @${trap} is only a name.`,
      )

      expect(again).toContain('PAPAYA')

      // У хозяина разговора нет (шёл на своём аккаунте или на другом ключе) - гость привозит его сам.
      await rm(join(root, pair.id, 'claude', 'projects'), { recursive: true, force: true })

      expect(
        await say('Do not use any tools. Say the fruit word from the note and the mascot.'),
      ).toMatch(/PAPAYA[^]*OTTER|OTTER[^]*PAPAYA/)

      const stream = JSON.stringify(seen)

      expect(result).toContain('GUESTRULE')
      expect(await readFile(join(guestDir, 'answer.txt'), 'utf8')).toContain('PAPAYA')
      // Правки режим пропустил сам, а команду разрешил человек - под её обычным именем.
      expect(new Set(asked)).toEqual(new Set(['"Bash"']))
      expect(stream).toContain('checked')
      expect(stream).not.toContain('TANGERINE')
      expect(stream).not.toContain('mcp__hands__')
      expect(stream).not.toContain(root)

      await expect.poll(() => findTranscript(guestDir, sessionId), { timeout: 4000 }).not.toBeNull()

      const transcript = await readFile((await findTranscript(guestDir, sessionId)) ?? '', 'utf8')

      expect(transcript).toContain('"name":"Bash"')
      // Кто хозяин аккаунта, гостю знать незачем.
      expect(transcript).not.toContain('accountUuid')
      // Команду из скилла у хозяина никто не выполнял.
      expect(transcript).not.toContain(root)
      expect(transcript).toContain(`"cwd":"${guestDir}"`)
      expect(await findNamed(root, 'ran-on-host')).toEqual([])
      expect(pair.host.view().shared[0]?.today.turns).toBe(3)
    } finally {
      await (cli as CliProcess | null)?.stop()
      await hands.dispose()
      await pair.stop()
      await relay.close()
      await gateway.stop()
      for (const dir of await transcriptDirs(guestDir)) {
        await rm(dir, { recursive: true, force: true })
      }
      await rm(emptyRoot(join(root, pair.id)), { recursive: true, force: true })
      await rm(root, { recursive: true, force: true })
      await rm(trapDir, { recursive: true, force: true })
      await rm(guestDir, { recursive: true, force: true })
    }
  })
})
