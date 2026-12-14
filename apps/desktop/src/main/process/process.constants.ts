/** Сколько ждать оболочку, у которой спрашиваем окружение. Тяжёлый .zshrc бывает медленным. */
export const SHELL_ENV_TIMEOUT_MS = 10_000

/** Метка перед окружением в выводе оболочки: профиль может напечатать что-то своё. */
export const SHELL_ENV_MARKER = '__AGENTIC_WORKSTATION_ENV__'

/**
 * Папки от домашней, куда CLI ставят установщики, даже если их нет в PATH. Установщик
 * Claude Code на Windows кладёт claude.exe туда же, в .local/bin.
 */
export const EXTRA_BIN_DIRS = [
  '.local/bin',
  '.claude/local',
  '.bun/bin',
  '.volta/bin',
  '.npm-global/bin',
]

/** Системные папки мака, где бывает CLI из Homebrew и npm. */
export const SYSTEM_BIN_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']

/** Пауза между SIGTERM и SIGKILL: CLI успевает закрыть MCP-серверы и записать транскрипт. */
export const KILL_GRACE_MS = 3_000

/**
 * Процесс JSON-RPC (Codex, агенты ACP): сколько ждать выхода после закрытия stdin, прежде чем
 * слать сигнал. Агент дописывает разговор на диск, а SIGKILL сразу оставил бы процесс Codex,
 * который держит замок писателя разговора (опыт amazing-codex).
 */
export const RPC_STDIN_CLOSE_GRACE_MS = 3_000

/** Хвост stderr процесса JSON-RPC для причины падения: последние строки - самые полезные. */
export const RPC_STDERR_TAIL_CHARS = 4_000

/** Ответ JSON-RPC на запрос, которого сторона не знает. */
export const RPC_METHOD_NOT_FOUND = -32_601
