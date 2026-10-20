import type { Conversation } from '@shared/claude'
import type { StatsView } from '@shared/claude-stats'

import { setConversationStats } from './conversation-stats'
import { projectKeyOf } from './edit-lines'
import { StatsCollector } from './stats-collector'
import { StatsLedger } from './stats-ledger'
import { buildStatsView } from './stats-view'
import { STATS_NOTIFY_MS } from './stats.constants'
import { TranscriptTokens } from './transcript-tokens'

export type StatsServiceHost = {
  /** Книга изменилась (уже после паузы): окну - повод перечитать вкладку и строку меню. */
  onChange: (revision: number) => void
  /** Папка транскриптов CLI (~/.claude/projects или из CLAUDE_CONFIG_DIR). */
  projectsDir: () => Promise<string>
}

type Lookup = () => readonly Conversation[]

/**
 * Статистика панели Claude Code: книга машины, сборщик, который пишет в неё по событиям
 * разговоров, и токены из транскриптов. Одна на IDE: цифры - про человека, а не про проект
 * или окно. Разговоры сервис не держит - спрашивает их у ClaudeService (attach).
 */
export class StatsService {
  readonly collector: StatsCollector
  readonly tokens: TranscriptTokens
  private lookup: Lookup = () => []
  private revision = 0
  private notifyTimer: NodeJS.Timeout | null = null

  private constructor(
    private readonly ledger: StatsLedger,
    private readonly host: StatsServiceHost,
  ) {
    this.collector = new StatsCollector({
      ledger,
      conversations: () => this.lookup(),
    })
    this.tokens = new TranscriptTokens(ledger, host.projectsDir)
  }

  static async load(path: string, host: StatsServiceHost): Promise<StatsService> {
    let service: StatsService | null = null
    const ledger = await StatsLedger.load(path, { onChange: () => service?.scheduleNotify() })

    service = new StatsService(ledger, host)

    return service
  }

  /**
   * Подключиться к разговорам ClaudeService: разговоры сообщают сборщику живой поток и
   * сообщения человека (conversation-stats.ts), сервис берёт отсюда живые разговоры.
   */
  attach(lookup: Lookup): void {
    setConversationStats(this.collector)
    this.lookup = lookup
  }

  /**
   * Вкладка статистики. Первое чтение транскриптов начинается здесь, если счётчик у поля до
   * него ещё не дошёл: история токенов входа в аккаунт не ждёт.
   */
  async view(projectPath: string | null): Promise<StatsView> {
    await this.tokens.readIfNever()

    return buildStatsView(
      this.ledger,
      projectPath ? projectKeyOf(projectPath) : '',
      this.tokens.isReading,
    )
  }

  /** Выход из IDE: дописать книгу и остановить тикер. */
  async flush(): Promise<void> {
    this.collector.dispose()

    if (this.notifyTimer) clearTimeout(this.notifyTimer)

    await this.ledger.flush()
  }

  private scheduleNotify() {
    if (this.notifyTimer) return

    this.notifyTimer = setTimeout(() => {
      this.notifyTimer = null
      this.revision += 1
      this.host.onChange(this.revision)
    }, STATS_NOTIFY_MS)
    this.notifyTimer.unref()
  }
}
