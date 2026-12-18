import { join } from 'node:path'

import { powerMonitor } from 'electron'
import type { BrowserWindow } from 'electron'

import { CLOUD_URL } from '@agentic-workstation/cloud-protocol/api'

import { broadcast } from '../ipc/broadcast'
import { ELECTRON_CIPHER } from '../storage/electron-cipher'
import { JsonFile } from '../storage/json-file'
import { Vault } from '../storage/vault'
import { CloudBooks } from './cloud-books'
import type { CloudBook } from './cloud-books'
import { httpTransport } from './cloud-client'
import { revealAccountKey, confirmAccountSwitch } from './cloud-dialogs'
import { httpParts } from './cloud-parts'
import type { StoredCloud } from './cloud-service'
import { CloudService } from './cloud-service'

export type CloudRuntime = {
  cloud: CloudService
  /** Выход из IDE: последний заход дописывает книги и гаснет. */
  shutdown: () => Promise<void>
}

/** Что книге нужно знать о сверке с облаком (трекеру - для срока архива и запуска в срок). */
export type CloudWatcher = {
  /** Книги сверены на момент startedAt. */
  synced: (startedAt: number) => void
  /** Копия устарела (подъём синхронизации, обрыв связи, сон): сверка ещё впереди. */
  stale: () => void
  /** Облака нет или оно не может работать: сверяться не с чем, своя книга - правда. */
  local: () => void
}

/** Адрес облака: копия IDE для проверок может подставить свой сервер. */
const cloudUrl = () => process.env.AGENTIC_WORKSTATION_CLOUD_URL || CLOUD_URL

/**
 * Копия IDE со своим профилем (окно агента, проверки) без своего адреса облака не включает
 * облако сама: иначе каждый её запуск заводил бы пустой аккаунт в боевом облаке.
 */
const cloudOnByDefault = () =>
  !process.env.AGENTIC_WORKSTATION_PROFILE_DIR || Boolean(process.env.AGENTIC_WORKSTATION_CLOUD_URL)

/**
 * Облако IDE (ADR 0102, 0168, 0208): один аккаунт и один шифр на все книги - трекер и хранилище
 * секретов. Своё у облака - ключ (`cloud.vault`), состояние (`cloud.json`), системные окна ключа и
 * пробуждение компьютера; книги приходят готовыми, о сверке узнаёт watcher.
 */
export const startCloud = async (setup: {
  dataDir: string
  getWindow: () => BrowserWindow | null
  books: readonly CloudBook[]
  watcher: CloudWatcher
}): Promise<CloudRuntime> => {
  const cloud = await CloudService.load({
    vault: await Vault.load(join(setup.dataDir, 'cloud.vault'), ELECTRON_CIPHER),
    file: new JsonFile<StoredCloud>(join(setup.dataDir, 'cloud.json')),
    book: new CloudBooks(setup.books),
    transportFor: (account) => httpTransport(cloudUrl(), account),
    partsFor: (account) => httpParts(cloudUrl(), account),
    onState: (state) => broadcast('cloud:changed', state),
    revealKey: (key) => revealAccountKey(setup.getWindow, key),
    confirmSwitch: (from, to) => confirmAccountSwitch(setup.getWindow, from, to),
    enabledByDefault: cloudOnByDefault(),
    onSynced: setup.watcher.synced,
    onStale: setup.watcher.stale,
    onLocal: setup.watcher.local,
  })
  // Проснулся компьютер: за сон другой мог что-то отметить - сверка заново.
  const handleResume = () => cloud.wake()

  powerMonitor.on('resume', handleResume)

  return {
    cloud,
    shutdown: async () => {
      powerMonitor.off('resume', handleResume)
      await cloud.close()
    },
  }
}
