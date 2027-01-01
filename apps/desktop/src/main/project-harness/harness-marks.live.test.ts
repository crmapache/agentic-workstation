import { execFileSync } from 'node:child_process'
import { rm, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'

import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type { Conversation } from '@shared/conversation'

import type { ClaudeService } from '../claude/claude-service'
import { forkOriginFor } from '../claude/fork-origin'
import { forgetLoginShellEnv } from '../process/shell-env'
import { keepIdeSkill } from '../skills/ide-skill'
import type { AgentHost } from '../agents/conversation/agent-parts'
import { ConversationRuntime } from '../agents/conversation/conversation-runtime'
import { freshConversation } from '../agents/panel/panel-state'
import { locateClaudeCli } from '../claude/cli/cli-locator'
import type { ClaudeHost } from '../claude/conversation/claude-conversation'
import { claudeDriver } from '../claude/conversation/claude-driver'
import { ClaudeIsolation } from '../claude/isolation/claude-isolation'
import { CodexCatalog } from '../codex/catalog/codex-catalog'
import { locateCodexCli } from '../codex/cli/codex-locator'
import type { CodexHost } from '../codex/conversation/codex-conversation'
import { codexOf } from '../codex/conversation/codex-conversation'
import { codexDriver } from '../codex/conversation/codex-driver'
import { CodexIsolation } from '../codex/isolation/codex-isolation'
import { CodexTokens } from '../codex/isolation/codex-tokens'
import { claudeSessions } from '../providers/claude/claude-sessions'
import { askCodexOnce } from '../providers/codex/codex-ask'
import type { CodexRunHost } from '../providers/codex/codex-run-process'
import { CodexRunProcess } from '../providers/codex/codex-run-process'
import type { SessionSpec, SessionSpawn } from '../scenarios/engine/scenario-session'
import { readHarnessFile } from './harness-file'
import type { HarnessRuntime } from './harness-runtime'
import { loadHarnessRuntime } from './harness-runtime'
import { providerHarness } from './provider-harness'
import type { MarkedHome } from './__fixtures__/marked-home'
import {
  addWorktree,
  installPlugin,
  makeMarkedHome,
  fakeCodexCommand,
} from './__fixtures__/marked-home'
import type { MockModel } from './__fixtures__/mock-model'
import { marksIn, startMockModel } from './__fixtures__/mock-model'

/**
 * «Только проектный харнес» на настоящих Claude Code и Codex этой машины (ADR 0319). Домашняя папка -
 * временная, с метками во всех местах личного харнеса, модель - заглушка: ни аккаунта, ни сети, ни
 * токенов. Нужны установленные CLI, поэтому по переменной: `AGENTIC_WORKSTATION_HARNESS_LIVE=1`.
 */
const STEP_MS = 60_000

const CLAUDE_PROJECT = [
  'mark-project-agent',
  'mark-project-claudemd',
  'mark-project-hook',
  'mark-project-rule',
  'mark-project-skill',
]
const CODEX_PROJECT = ['mark-project-agentsmd', 'mark-project-hook', 'mark-project-sharedskill']

const commandPath = (name: string) =>
  execFileSync('/bin/sh', ['-lc', `command -v ${name}`], { encoding: 'utf8' }).trim()

const userMessage = (text: string) => ({
  type: 'user',
  message: { role: 'user', content: [{ type: 'text', text }] },
})

describe.skipIf(process.env['AGENTIC_WORKSTATION_HARNESS_LIVE'] !== '1')(
  'метки харнеса на настоящих CLI',
  () => {
    const before = { ...process.env }
    let places: MarkedHome
    let model: MockModel
    let runtime: HarnessRuntime
    let isolation: ClaudeIsolation
    let codexIsolation: CodexIsolation
    let catalog: CodexCatalog

    beforeAll(async () => {
      const binaries = { claude: commandPath('claude'), codex: commandPath('codex') }

      places = await makeMarkedHome()
      installPlugin(binaries.claude, places.home)
      model = await startMockModel()

      const bin = join(dirname(places.home), 'bin')

      await fakeCodexCommand(bin, binaries.codex, model.url)
      // Команды IDE ищет в PATH оболочки входа: заглушка должна стоять раньше настоящего Codex.
      await writeFile(join(places.home, '.zshrc'), `export PATH='${bin}':$PATH\n`)

      for (const name of Object.keys(process.env)) {
        if (/^(CLAUDE|ANTHROPIC|CODEX|OPENAI)/.test(name)) delete process.env[name]
      }

      Object.assign(process.env, {
        HOME: places.home,
        ZDOTDIR: places.home,
        PATH: [bin, dirname(binaries.claude), process.env['PATH']].join(':'),
        ANTHROPIC_BASE_URL: model.url,
        ANTHROPIC_API_KEY: 'sk-nobody',
        CODEX_REFRESH_TOKEN_URL_OVERRIDE: `${model.url}/oauth/token`,
      })
      forgetLoginShellEnv()
      await mkdir(places.data, { recursive: true })
      await keepIdeSkill(
        { name: 'canvas', text: '---\nname: canvas\ndescription: IDE-SKILL\n---\nx' },
        places.data,
      )
      runtime = await loadHarnessRuntime(places.data)
      isolation = new ClaudeIsolation(runtime)
      catalog = new CodexCatalog({
        cli: () => locateCodexCli(),
        version: '0.0.0',
        cwd: places.home,
      })
      codexIsolation = new CodexIsolation(runtime, {
        cli: () => locateCodexCli(),
        tokens: new CodexTokens(() => catalog),
        children: (threadId, projectPath) => catalog.children(threadId, projectPath),
        version: '0.0.0',
      })
    }, STEP_MS)

    afterAll(async () => {
      await catalog.dispose()
      await model.close()
      for (const name of Object.keys(process.env)) delete process.env[name]
      Object.assign(process.env, before)
      forgetLoginShellEnv()
      await rm(dirname(places.home), { recursive: true, force: true })
    })

    /** Что дошло до модели за это дело и какие личные хуки сработали. */
    const watched = async (work: () => Promise<unknown>) => {
      await rm(places.fired, { force: true })

      const from = model.requests.length

      await work()

      const requests = model.requests.slice(from)

      expect(requests.length).toBeGreaterThan(0)

      return {
        marks: marksIn(requests),
        body: requests.map((request) => request.body).join('\n'),
        fired: await readFile(places.fired, 'utf8').catch(() => ''),
      }
    }

    const personalMarks = (marks: readonly string[]) =>
      marks.filter((mark) => !mark.startsWith('mark-project-'))

    const conversation = (projectPath: string, patch: Partial<Conversation> = {}) =>
      freshConversation({
        id: crypto.randomUUID(),
        projectPath,
        sessionId: '',
        title: 'named',
        model: null,
        effort: null,
        permissionMode: 'bypassPermissions',
        queue: [],
        fork: null,
        updatedAt: 0,
        ...patch,
      })

    /** Сообщение в вкладку - до конца хода, потом процесс гаснет, как во сне вкладки. */
    const say = async (tab: ConversationRuntime, text: string) => {
      const asked = model.requests.length

      await tab.send({ text, images: [] })
      await expect
        .poll(() => tab.meta.error !== null || model.requests.length > asked, { timeout: STEP_MS })
        .toBe(true)
      expect(tab.meta.error, JSON.stringify(tab.meta.refusal)).toBeNull()
      await expect.poll(() => tab.turnActive, { timeout: STEP_MS }).toBe(false)
    }

    const sleep = async (tab: ConversationRuntime) => {
      await tab.session?.stop()
      await expect.poll(() => tab.session?.isAlive ?? false).toBe(false)
      // Отметка о чистом журнале ставится вслед за выходом процесса.
      await new Promise((resolve) => setTimeout(resolve, 300))
    }

    const notices = (tab: ConversationRuntime) =>
      tab.feed.builder.items.flatMap((item) =>
        item.kind === 'notice' ? [`${item.code}:${item.detail}`] : [],
      )

    const common = {
      onFeedPatch: () => undefined,
      onChange: () => undefined,
      onCommands: () => undefined,
      thumbnail: () => '',
      accountId: () => '',
      onCall: () => undefined,
    } satisfies Partial<AgentHost> & { onFeedPatch: () => void }

    describe('Claude Code', () => {
      const tab = (projectPath: string, patch: Partial<Conversation> = {}) => {
        const host: ClaudeHost = {
          ...common,
          driver: claudeDriver(() => host),
          harness: providerHarness('claude', () => runtime.harness),
          prepareHarness: (request) => isolation.prepare(request),
          cli: () => locateClaudeCli(),
          onModels: () => undefined,
          knownCommands: () => [],
          onUsageHint: () => undefined,
          mcpConfig: () => Promise.resolve(null),
          remote: () => null,
          contextWindow: () => null,
        }

        return new ConversationRuntime(
          conversation(projectPath, { sessionId: crypto.randomUUID(), model: 'haiku', ...patch }),
          host,
        )
      }

      const spawn: SessionSpawn = (spec, wires) =>
        sessions().spawn(spec, { cwd: places.only, projectPath: places.only }, wires)
      const sessions = () =>
        claudeSessions({
          cli: { locate: () => locateClaudeCli() },
          accounts: { drawerFor: () => '', envOn: (_drawer: string, env: object) => env },
          connectors: { configFor: () => Promise.resolve(null) },
          contextWindow: null,
          isolation,
        } as unknown as ClaudeService)

      /** Прогон без вкладки: задание или голова сценария. */
      const run = async (patch: Partial<SessionSpec>, cwd = places.only) => {
        const service = sessions()
        let isDone = false

        await service.prepare()

        const process = service.spawn(
          {
            sessionId: crypto.randomUUID(),
            resume: false,
            model: 'haiku',
            effort: '',
            permissionMode: 'default',
            briefing: 'Answer in one word.',
            accountId: '',
            ...patch,
          },
          { cwd, projectPath: places.only },
          {
            onMessage: (message) => (isDone ||= message.type === 'result'),
            onControlRequest: () => undefined,
            onExit: () => undefined,
          },
        )

        process?.write(userMessage('say ok'))
        await expect.poll(() => isDone, { timeout: STEP_MS }).toBe(true)
        await process?.stop()
      }

      it('обычный проект получает всё, как раньше', { timeout: STEP_MS }, async () => {
        const chat = tab(places.plain)
        const { marks, fired } = await watched(() => say(chat, 'hello'))

        await sleep(chat)
        expect(marks).toEqual(expect.arrayContaining([...CLAUDE_PROJECT, 'mark-above-claudemd']))
        expect(personalMarks(marks)).toEqual(
          expect.arrayContaining([
            'mark-user-agent',
            'mark-user-claudemd',
            'mark-user-hook',
            'mark-user-pluginskill',
            'mark-user-rule',
            'mark-user-skill',
          ]),
        )
        expect(fired).toMatch(/claude/)
      })

      it('старый чат, продолжение, форк и новая вкладка', { timeout: STEP_MS * 3 }, async () => {
        const old = tab(places.only)
        const full = await watched(() => say(old, 'before the switch'))

        expect(personalMarks(full.marks)).toContain('mark-user-claudemd')

        // Переключили при живом процессе: он доживает, следующий запуск - уже без личного.
        await runtime.harness.set(places.only, true)

        const forked = tab(places.only, { fork: await forkOriginFor(old.meta, null) })
        const fork = await watched(() => say(forked, 'in the fork'))

        await sleep(old)

        const resumed = await watched(() => say(old, 'after the switch'))
        const fresh = tab(places.only)
        const started = await watched(() => say(fresh, 'new chat'))

        for (const { marks, fired } of [fork, resumed, started]) {
          expect(marks).toEqual(CLAUDE_PROJECT)
          expect(fired).toBe('')
        }

        // Разговор при этом цел, скилл IDE на месте, смена сказана строкой.
        expect(resumed.body).toContain('before the switch')
        expect(fork.body).toContain('before the switch')
        expect(started.body).toContain('IDE-SKILL')
        expect(notices(old)).toContain('harness-changed:project')
        expect(notices(fresh)).toEqual([])
        await Promise.all([old, forked, fresh].map(sleep))
      })

      it(
        'задание, сценарий, продолжение прогона и worktree',
        { timeout: STEP_MS * 3 },
        async () => {
          const worktree = join(dirname(places.only), 'only-worktree')
          const sessionId = crypto.randomUUID()

          addWorktree(places.only, worktree)

          const works = [
            await watched(() => run({ instructions: 'full' })),
            await watched(() => run({ sessionId })),
            await watched(() => run({ sessionId, resume: true })),
            await watched(() => run({}, worktree)),
            await watched(async () => {
              const chat = tab(worktree)

              await say(chat, 'in the worktree')
              await sleep(chat)
            }),
          ]

          for (const { marks, fired } of works) {
            expect(marks).toEqual(CLAUDE_PROJECT)
            expect(fired).toBe('')
          }

          const bare = await watched(() => run({ instructions: 'taskOnly' }))

          expect(bare.marks).toEqual([])
        },
      )

      it(
        'отпечаток подтверждённого HARNESS.md видит хук проекта',
        { timeout: STEP_MS },
        async () => {
          const file = await readHarnessFile(places.only)
          const none = await watched(() => run({}))

          await runtime.harness.approve(places.only, file?.hash ?? '')

          const approved = await watched(() => run({}))

          expect(none.body).toContain('mark-project-hook approved=.')
          expect(approved.body).toContain(`mark-project-hook approved=${file?.hash}.`)
        },
      )

      it('настройки не записались - процесс не поднимается', { timeout: STEP_MS }, async () => {
        const from = model.requests.length
        const broken = new ClaudeIsolation({ ...runtime, dataDir: '/dev/null' })

        await expect(
          broken.prepare({
            cwd: places.only,
            projectPath: places.only,
            sessionId: crypto.randomUUID(),
            resume: false,
          }),
        ).rejects.toMatchObject({ code: 'settings' })
        expect(model.requests.length).toBe(from)
        expect(spawn).toBeTypeOf('function')
      })
    })

    describe('Codex', () => {
      const tab = (projectPath: string, patch: Partial<Conversation> = {}) => {
        const host: CodexHost = {
          ...common,
          driver: codexDriver(() => host),
          harness: providerHarness('codex', () => runtime.harness),
          isolation: () => codexIsolation,
          cli: () => locateCodexCli(),
          remote: () => null,
          guestHarness: () => null,
          version: () => '0.0.0',
          model: () => null,
          turns: (threadId, cursor) => catalog.turns(threadId, cursor),
          onUsageChanged: () => undefined,
          connectors: () => null,
          userMcpServers: () => Promise.resolve([]),
          titles: { ask: () => Promise.resolve(null) },
        }

        return new ConversationRuntime(conversation(projectPath, patch), host)
      }
      const runHost = (): CodexRunHost => ({
        cli: () => locateCodexCli(),
        gateway: () => null,
        userMcpServers: () => Promise.resolve([]),
        isolation: codexIsolation,
        version: () => '0.0.0',
        models: () => [],
        journalDir: join(places.data, 'runs'),
      })

      const run = async (sessionId: string, resume: boolean, cwd = places.only) => {
        let isDone = false
        const process = new CodexRunProcess(
          runHost(),
          {
            sessionId,
            resume,
            model: '',
            effort: '',
            permissionMode: 'bypassPermissions',
            briefing: 'Answer in one word.',
            accountId: '',
          },
          { cwd, projectPath: places.only },
          {
            onMessage: (message) => (isDone ||= message.type === 'result'),
            onControlRequest: () => undefined,
            onExit: () => undefined,
          },
        )

        process.write(userMessage('say ok'))
        await expect.poll(() => isDone, { timeout: STEP_MS }).toBe(true)
        await process.stop()
        await new Promise((resolve) => setTimeout(resolve, 300))
      }

      const auth = () => readFile(join(places.home, '.codex', 'auth.json'), 'utf8')

      it('обычный проект получает всё, как раньше', { timeout: STEP_MS }, async () => {
        const chat = tab(places.plain)
        const { marks } = await watched(() => say(chat, 'hello'))

        await sleep(chat)
        expect(personalMarks(marks)).toEqual(
          expect.arrayContaining([
            'mark-user-agentsmd',
            'mark-user-codexskill',
            'mark-user-sharedskill',
          ]),
        )
      })

      it('старый поток, продолжение, форк и новая вкладка', { timeout: STEP_MS * 3 }, async () => {
        await runtime.harness.set(places.only, false)

        const entry = await auth()
        const old = tab(places.only)
        const full = await watched(() => say(old, 'before the switch'))

        expect(personalMarks(full.marks)).toContain('mark-user-agentsmd')

        await runtime.harness.set(places.only, true)

        const waiting = (await codexIsolation.hooks(policy())) ?? []

        expect(waiting).toMatchObject([{ state: 'new' }])

        const unapproved = tab(places.only)
        const silent = await watched(() => say(unapproved, 'hook waits'))

        expect(silent.marks).not.toContain('mark-project-hook')
        expect(notices(unapproved)).toEqual(['hooks-waiting:1'])

        await runtime.harness.approveCodexHooks(
          places.only,
          Object.fromEntries(waiting.map((hook) => [hook.key, hook.hash])),
        )
        expect(await codexIsolation.hooks(policy())).toMatchObject([{ state: 'approved' }])

        const at = codexOf(old).feed.turns.lastSettled(false)
        const forked = tab(places.only, {
          fork: { sourceSessionId: old.meta.sessionId, sourceTitle: '', at: at ?? '' },
        })
        const fork = await watched(() => say(forked, 'in the fork'))

        await sleep(old)

        const resumed = await watched(() => say(old, 'after the switch'))
        const fresh = tab(places.only)
        const started = await watched(() => say(fresh, 'new chat'))

        for (const { marks, fired } of [fork, resumed, started]) {
          expect(marks).toEqual(CODEX_PROJECT)
          expect(fired).toBe('')
        }

        expect(resumed.body).toContain('before the switch')
        expect(fork.body).toContain('before the switch')
        expect(started.body).toContain('canvas')
        expect(notices(old)).toContain('harness-changed:project')

        // История у обычного профиля - та же, вход - нетронутый.
        const ids = (await catalog.history(places.only, new Set())).map((one) => one.sessionId)

        expect(ids).toEqual(
          expect.arrayContaining([old.meta.sessionId, forked.meta.sessionId, fresh.meta.sessionId]),
        )
        expect(await auth()).toBe(entry)
        await Promise.all([old, unapproved, forked, fresh].map(sleep))
      })

      it(
        'задание, продолжение прогона, worktree и служебный вопрос',
        { timeout: STEP_MS * 3 },
        async () => {
          const worktree = join(dirname(places.only), 'only-codex-worktree')
          const sessionId = crypto.randomUUID()

          addWorktree(places.only, worktree)

          const works = [
            await watched(() => run(sessionId, false)),
            await watched(() => run(sessionId, true)),
            await watched(() => run(crypto.randomUUID(), false, worktree)),
          ]

          for (const { marks, fired } of works) {
            expect(marks).toEqual(CODEX_PROJECT)
            expect(fired).toBe('')
          }

          const question = await watched(() =>
            askCodexOnce(runHost(), '', {
              prompt: 'name it',
              model: '',
              effort: '',
              cwd: join(places.data, 'titles'),
              projectPath: places.only,
              timeoutMs: STEP_MS,
            }),
          )

          expect(question.marks).toEqual([])
        },
      )

      it('сервер не принял токен - процесс берёт свежий у IDE', { timeout: STEP_MS }, async () => {
        const chat = tab(places.only)

        model.rejectOnce()

        const from = model.requests.length

        await say(chat, 'hello')
        await sleep(chat)
        expect(model.requests.length - from).toBeGreaterThan(1)
      })

      it(
        'папка выше проекта с git в корне домашней не читается',
        { timeout: STEP_MS },
        async () => {
          const nested = join(places.only, 'packages')

          await mkdir(nested, { recursive: true })
          await runtime.harness.set(nested, true)

          const chat = tab(nested)
          const { marks } = await watched(() => say(chat, 'hello'))

          await sleep(chat)
          expect(marks).toEqual([])
        },
      )

      const policy = () => {
        const found = runtime.harness.policyOf(places.only)

        if (!found) throw new Error('the project is not isolated')

        return found
      }
    })
  },
)
