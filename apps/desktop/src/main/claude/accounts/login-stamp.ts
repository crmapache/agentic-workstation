import { execFile } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'

import { IS_MAC } from '../../platform'
import { keychainService } from './account-drawers'

/** Время правки записи из вывода `security`: `"mdat"<timedate>=0x...  "20270101063349Z\000"`. */
export const keychainStampFrom = (output: string): string =>
  /"mdat"<timedate>=0x[0-9A-Fa-f]+\s+"(\d{14}Z)/.exec(output)?.[1] ?? ''

/** Только свойства записи: без `-g` и `-w` система не отдаёт секрет и не спрашивает человека. */
const keychainStamp = (drawer: string) =>
  new Promise<string>((done) => {
    execFile('security', ['find-generic-password', '-s', keychainService(drawer)], (_error, out) =>
      done(keychainStampFrom(out)),
    )
  })

/** Вход файлом: так его держит CLI на Windows и там, где Keychain недоступен. */
const fileStamp = async (drawer: string) => {
  const info = await stat(join(drawer, '.credentials.json')).catch(() => null)

  return info ? String(info.mtimeMs) : ''
}

/**
 * Когда вход в хранилище последний раз писали; пусто - входа нет. CLI пишет его при входе и раз в
 * несколько часов, обновляя токен. Отметка та же - вход тот же, и спрашивать, чей он, незачем: сам
 * вопрос (identity-probe.ts) - процесс CLI, а отметку можно смотреть каждую минуту.
 */
export const loginStamp = async (drawer: string): Promise<string> =>
  (IS_MAC ? await keychainStamp(drawer) : '') || (await fileStamp(drawer))
