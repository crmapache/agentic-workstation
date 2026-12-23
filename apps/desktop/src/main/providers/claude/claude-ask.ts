import { randomUUID } from 'node:crypto'
import { rm, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import type { AskOnce, AskOnceResult } from '../run-stream/ask-once'
import type { ClaudeService } from '../../claude/claude-service'
import { askStructured } from '../../claude/structured-ask'
import { writeMcpConfig, claudeMcpConfig } from '../../connectors/gateway/mcp-config'

/** Веб разового вопроса: страница сайта и поиск. Браузер человека - нет: он не для фона. */
const ASK_WEB = ['WebFetch', 'WebSearch']

/** Чтение проекта: ни команд, ни правок - только посмотреть файлы. */
const ASK_READ = ['Read', 'Glob', 'Grep']

/** Конфиг шлюза для `--mcp-config` и инструменты из него, разрешённые поимённо. */
type AskMcp = { config: string; tools: readonly string[]; done: () => Promise<void> }

/**
 * Шлюз вопроса. Ключ с допуском выдал спросивший (календарь): Claude берёт серверы только
 * файлом, поэтому файл пишется рядом с вопросом и стирается после. Вопрос по проекту
 * (взгляд поручения) - свой ключ проекта со своим разговором: коннекторы ключуют по разговору.
 */
const mcpOf = async (claude: ClaudeService, ask: AskOnce): Promise<AskMcp | null> => {
  if (ask.gateway) {
    const config = join(ask.cwd, `.mcp-${randomUUID()}.json`)

    await writeMcpConfig(config, claudeMcpConfig(ask.gateway.servers, ask.gateway.token))

    return { config, tools: ask.gateway.allowed, done: () => rm(config, { force: true }) }
  }

  const mcp = ask.tools?.mcp

  if (!mcp) return null

  const launch = await claude.connectors.configFor(mcp.projectPath).catch(() => null)

  if (!launch) return null

  launch.own({
    conversationId: `ask-${randomUUID()}`,
    workDir: mcp.projectPath,
    provider: 'claude',
  })

  return {
    config: launch.path,
    tools: mcp.tools,
    done: () => Promise.resolve(launch.release()),
  }
}

/**
 * Разовый вопрос Claude Code (ADR 0093: развилка провайдера - в его же коде): `claude -p` с
 * ответом по схеме, на аккаунте панели - его он и оплачивает, в своей пустой папке. Веб -
 * WebFetch и WebSearch, чтение проекта - Read, Glob и Grep, коннекторы - поимённо из допуска или
 * чтения проекта, всё прочее модели отказано. Цену называет (бюджет поручения), отсутствие CLI - признаком missing.
 */
export const claudeAskOnce =
  (claude: ClaudeService) =>
  async (ask: AskOnce): Promise<AskOnceResult> => {
    const cli = await claude.cli.onAccount()

    if (!cli) return { error: 'Claude Code is not found on this machine.', missing: true }
    if (!ask.schema) return { error: 'Claude Code answers a one-off question only by a schema.' }

    await mkdir(ask.cwd, { recursive: true })

    const mcp = await mcpOf(claude, ask)
    const timeout = AbortSignal.timeout(ask.timeoutMs)

    try {
      const result = await askStructured(cli, {
        // Своих системных указаний у вопроса со схемой нет: указания автора едут началом промпта.
        prompt: ask.system ? `${ask.system}\n\n${ask.prompt}` : ask.prompt,
        schema: ask.schema,
        tools: [...(ask.readProject ? ASK_READ : []), ...(ask.tools?.web ? ASK_WEB : [])],
        ...(ask.model && { model: ask.model }),
        ...(ask.effort && { effort: ask.effort }),
        ...(mcp && { mcpConfig: mcp.config, mcpTools: mcp.tools }),
        cwd: ask.cwd,
        timeoutMs: ask.timeoutMs,
        signal: ask.signal ? AbortSignal.any([ask.signal, timeout]) : timeout,
      })

      return 'output' in result
        ? { text: JSON.stringify(result.output), output: result.output, costUsd: result.costUsd }
        : {
            error: result.detail || result.failure,
            costUsd: result.costUsd,
            ...(result.failure === 'cli-missing' && { missing: true }),
          }
    } finally {
      await mcp?.done()
    }
  }
