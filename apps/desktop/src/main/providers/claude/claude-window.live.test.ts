import { rm, mkdir, mkdtemp } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import type { TaskInstructions } from '@shared/tasks'

import type { ClaudeService } from '../../claude/claude-service'
import { DRAWER_VARIABLE } from '../../claude/accounts/account-env'
import { locateClaudeCli } from '../../claude/cli/cli-locator'
import type { CliMessage } from '../../claude/cli/cli-messages'
import { transcriptDirs } from '../../claude/history/transcript-paths'
import { claudeSessions } from './claude-sessions'

/**
 * Окно контекста у прогонов на настоящем Claude Code (ADR 0267). Тратит лимит аккаунта (один
 * короткий ход Haiku на уровень), поэтому только по переменной
 * `AGENTIC_WORKSTATION_CLAUDE_LIVE=1`. Число выбрано такое, какого нет в настройках человека, а
 * спрашивается окно после ответа модели: до него CLI называет окно модели при любом выборе.
 */
const WINDOW = 500_000
const LIVE_MS = 120_000

describe
  .skipIf(process.env['AGENTIC_WORKSTATION_CLAUDE_LIVE'] !== '1')
  .concurrent('окно контекста прогонов вживую', () => {
    const run = async (instructions: TaskInstructions, contextWindow: number | null) => {
      const dir = await mkdtemp(join(homedir(), '.aw-window-live-'))
      const project = join(dir, 'project')

      await mkdir(project)

      const claude = {
        cli: { locate: () => locateClaudeCli() },
        // Вход - того терминала, из которого запущен тест.
        accounts: { drawerFor: () => process.env[DRAWER_VARIABLE] ?? null },
        connectors: { configFor: () => Promise.resolve(null) },
        contextWindow,
      } as unknown as ClaudeService
      const sessions = claudeSessions(claude, join(dir, 'data'))
      const results: CliMessage[] = []

      expect(await sessions.prepare()).toBeNull()

      const session = sessions.spawn(
        {
          sessionId: crypto.randomUUID(),
          resume: false,
          model: 'haiku',
          effort: '',
          permissionMode: 'default',
          briefing: 'Answer in one word.',
          accountId: '',
          instructions,
        },
        { cwd: project, projectPath: project },
        {
          onMessage: (message) => message.type === 'result' && results.push(message),
          onControlRequest: () => undefined,
          onExit: () => undefined,
        },
      )

      try {
        session?.write({
          type: 'user',
          message: { role: 'user', content: [{ type: 'text', text: 'Say OK.' }] },
        })
        await expect.poll(() => results.length, { timeout: LIVE_MS }).toBe(1)
        expect(results[0]?.['is_error']).toBe(false)

        return await session?.control({ subtype: 'get_context_usage' })
      } finally {
        await session?.stop()

        // Разговор проверки в истории Claude Code человека не остаётся.
        for (const leftover of [...(await transcriptDirs(project)), dir])
          await rm(leftover, { recursive: true, force: true })
      }
    }

    it.each(['full', 'project', 'taskOnly'] as const)(
      'уровень %s: после первого хода окно - выбранное',
      { timeout: LIVE_MS },
      async (instructions) => {
        expect(await run(instructions, WINDOW)).toMatchObject({ maxTokens: WINDOW })
      },
    )

    it('не выбрано - окно решает сам CLI', { timeout: LIVE_MS }, async () => {
      expect(await run('taskOnly', null)).not.toMatchObject({ maxTokens: WINDOW })
    })
  })
