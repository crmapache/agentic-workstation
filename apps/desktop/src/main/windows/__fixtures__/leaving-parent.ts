import { readFileSync } from 'node:fs'

import { startLastingPowerShell } from '../lasting-powershell'
import type { LastingScript } from '../lasting-powershell'
import type { InstallWatchPlan } from '../../updates/win-install-watch'
import { watchInstaller } from '../../updates/win-update'

/**
 * Родитель, который уходит, - вместо IDE в проверках на настоящей Windows: поднимает скрипт или
 * сторожа обновления, печатает номер его процесса и сразу выходит.
 */
export type LeavingTask = { script: LastingScript } | { update: InstallWatchPlan }

const task = JSON.parse(readFileSync(process.argv[2] ?? '', 'utf8')) as LeavingTask
const pid =
  'script' in task ? await startLastingPowerShell(task.script) : await watchInstaller(task.update)

process.stdout.write(String(pid), () => process.exit(0))
