import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { IS_WINDOWS } from '../../platform'
import type { Environment } from '../../process/shell-env'
import { DRAWER_VARIABLE } from './account-env'
import { quote } from './console-script'

/** Файл, который CLI выполняет перед каждой командой агента, уже после настроек оболочки человека. */
const ENV_FILE_VARIABLE = 'CLAUDE_ENV_FILE'

/** Такой же файл самого человека: наш встаёт на его место и выполняет его первым. */
const PERSON_ENV_FILE = 'AGENTIC_WORKSTATION_PERSON_ENV_FILE'

/** Хранилище, на котором идёт чат: обёртка отпускает только его, а названное командой не трогает. */
const CHAT_DRAWER = 'AGENTIC_WORKSTATION_CHAT_DRAWER'

/** Папка для оболочки: у Git Bash на Windows пути свои, `C:\...` в PATH он не поймёт. */
const shellPath = (path: string, windows: boolean) =>
  windows ? `"$(cygpath -u ${quote(path)})"` : quote(path)

/** Строки перед командой агента: файл человека, потом наша обёртка `claude` первой в PATH. */
export const chatEnvScript = (bin: string, windows = IS_WINDOWS): string =>
  [
    `if [ -n "\${${PERSON_ENV_FILE}-}" ] && [ -r "$${PERSON_ENV_FILE}" ]; then . "$${PERSON_ENV_FILE}"; fi`,
    `PATH=${shellPath(bin, windows)}":$PATH"`,
    'export PATH',
    '',
  ].join('\n')

/**
 * Обёртка `claude` для команд агента (ADR 0318). Чат идёт на своём хранилище входа, и его команды
 * наследуют переменную: `claude auth login` агента, даже с другой CLAUDE_CONFIG_DIR, ложился в вход
 * аккаунта IDE и молча переводил на чужой счёт все чаты. Вход, выход и запуск в папке, у которой
 * есть свой вход, идут мимо хранилища чата; всё прочее остаётся на аккаунте, который выбрал человек.
 */
export const claudeShim = (bin: string, windows = IS_WINDOWS): string =>
  `#!/bin/sh
# Agentic Workstation: a chat must not overwrite the sign-in it runs on (ADR 0318).
here=${shellPath(bin, windows)}
own=

if [ -n "\${${DRAWER_VARIABLE}-}" ] && [ "$${DRAWER_VARIABLE}" = "\${${CHAT_DRAWER}-}" ]; then
  before=
  for arg in "$@"; do
    case "$before $arg" in 'auth login' | 'auth logout') own=1 ;; esac
    case "$arg" in setup-token | /login | /logout) own=1 ;; esac
    before=$arg
  done

  if [ -z "$own" ] && [ -n "\${CLAUDE_CONFIG_DIR-}" ]; then
    if [ -f "$CLAUDE_CONFIG_DIR/.credentials.json" ]; then
      own=1
    elif [ -x /usr/bin/security ]; then
      name=$(printf %s "$CLAUDE_CONFIG_DIR" | shasum -a 256 | cut -c1-8)
      /usr/bin/security find-generic-password -s "Claude Code-credentials-$name" >/dev/null 2>&1 && own=1
    fi
  fi
fi

[ -n "$own" ] && unset ${DRAWER_VARIABLE}

set -f
IFS=:
for dir in $PATH; do
  [ "$dir" = "$here" ] && continue
  [ -f "$dir/claude" ] && [ -x "$dir/claude" ] && exec "$dir/claude" "$@"
done

echo 'claude: command not found' >&2
exit 127
`

/** Положить обёртку и файл окружения в папку аккаунтов; путь файла - для CLI. */
export const writeChatShell = async (dir: string): Promise<string> => {
  const home = join(dir, 'chat-shell')
  const bin = join(home, 'bin')
  const file = join(home, 'env.sh')

  await mkdir(bin, { recursive: true, mode: 0o700 })
  await writeFile(join(bin, 'claude'), claudeShim(bin), { mode: 0o700 })
  await writeFile(file, chatEnvScript(bin), { mode: 0o600 })

  return file
}

/** То же на старте IDE: не записалась (диск полон) - null, чаты важнее обёртки. */
export const prepareChatShell = (dir: string): Promise<string | null> =>
  writeChatShell(dir).catch((error: unknown) => {
    console.warn('[claude] обёртка claude для чатов не записалась:', error)

    return null
  })

/** Окружение работы на хранилище аккаунта: команды агента получают обёртку. */
export const withChatShell = (env: Environment, file: string): Environment => {
  const person = env[ENV_FILE_VARIABLE]

  return {
    ...env,
    [CHAT_DRAWER]: env[DRAWER_VARIABLE] ?? '',
    [ENV_FILE_VARIABLE]: file,
    // IDE, запущенная из своего же чата, унаследовала наш файл: сам себя он не выполняет.
    ...(person && person !== file && { [PERSON_ENV_FILE]: person }),
  }
}
