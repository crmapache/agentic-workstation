import { join } from 'node:path'

import { app } from 'electron'

import { broadcast } from '../ipc/broadcast'
import type { HarnessPolicies } from '../project-harness/project-harness'
import { harnessEnv } from '../project-harness/project-harness'
import { loginShell, spawnNodePty } from './node-pty-spawn'
import { terminalEnv } from './terminal-env'
import { TerminalService } from './terminal-service'
import { withZshIntegration } from './zsh-integration'
import { ZSH_INTEGRATION_DIR } from './zsh-integration.constants'

/**
 * Терминалы под панелью Claude Code (ADR 0037): оболочка в корне проекта, вывод и список
 * вкладок - окну, обёртка zsh - в userData. Закрытый проект гасит свои (index.ts). Отпечаток
 * HARNESS.md (ADR 0319) оболочка получает один раз: подтвердил новую версию - нужна новая вкладка.
 */
export const createTerminalService = (policies: HarnessPolicies): TerminalService =>
  new TerminalService(
    {
      output: (output) => broadcast('terminal:output', output),
      sessions: (sessions) => broadcast('terminal:sessions', sessions),
    },
    {
      spawn: spawnNodePty,
      shell: loginShell,
      env: withZshIntegration(join(app.getPath('userData'), ZSH_INTEGRATION_DIR), (rootPath) => ({
        ...terminalEnv(process.env, app.getVersion()),
        ...harnessEnv(policies, rootPath),
      })),
    },
  )
