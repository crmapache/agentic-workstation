/**
 * Разовый запуск CLI, который не оставляет разговора в истории: и список настроек, и
 * правка - команды, на которые CLI отвечает сам, без модели (около трёх секунд в
 * проекте с MCP-серверами).
 */
export const CONFIG_CLI_ARGS: readonly string[] = ['-p', '--no-session-persistence']

/** Потолок одного запуска: дольше - CLI завис, экран скажет, что не прочёл. */
export const CONFIG_RUN_TIMEOUT_MS = 30_000

/** Ответ CLI на правку - фраза; длиннее строки ряда он не нужен. */
export const CONFIG_MESSAGE_LIMIT = 400

/** Настройка, которую процесс читает только на старте, - её смена поднимает процессы заново. */
export const RESTARTING_KEY = 'checkpoints'

/** Правка личных настроек в проекте «только проектный харнес» (ADR 0319): там они не действуют. */
export const ISOLATED_MESSAGE =
  'This project works only with its own harness: your Claude Code settings do not apply here.'
