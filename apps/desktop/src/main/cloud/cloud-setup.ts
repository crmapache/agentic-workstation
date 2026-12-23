import { hostname } from 'node:os'
import { join } from 'node:path'

import { app, powerMonitor } from 'electron'
import type { BrowserWindow } from 'electron'

import type { AccountState } from '@shared/account'
import type { CloudState } from '@shared/cloud'

import type { DeviceInfo } from '@agentic-workstation/cloud-protocol/account-api'
import { CLOUD_URL } from '@agentic-workstation/cloud-protocol/api'

import { broadcast } from '../ipc/broadcast'
import { ELECTRON_CIPHER } from '../storage/electron-cipher'
import { JsonFile } from '../storage/json-file'
import { Vault } from '../storage/vault'
import { guestClient, memberClient } from './account-client'
import type { StoredAccount } from './account-service'
import { AccountService } from './account-service'
import { CloudBooks } from './cloud-books'
import type { CloudBook } from './cloud-books'
import { httpTransport } from './cloud-client'
import {
  revealAccountKey,
  confirmAccountJoin,
  confirmNewComputer,
  confirmAccountDelete,
  confirmAccountSwitch,
} from './cloud-dialogs'
import { CloudKeys } from './cloud-keys'
import { httpPages } from './cloud-pages'
import { httpParts } from './cloud-parts'
import type { StoredCloud } from './cloud-service'
import { CloudService } from './cloud-service'

export type CloudRuntime = {
  cloud: CloudService
  /** Аккаунт по почте (ADR 0276): вход, компьютеры, место. */
  account: AccountService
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

/** Как компьютер назовёт себя в списке аккаунта: его сетевое имя словами. */
const deviceInfo = (): DeviceInfo => ({
  name:
    hostname()
      .replace(/\.(local|lan|home)$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim()
      .slice(0, 80) || 'Computer',
  platform:
    process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux',
  app: app.getVersion(),
})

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
  /** Гости написали к публичным страницам (ADR 0279). */
  onPages: (revision: number) => void
  /** Аккаунт по почте, с которым идёт синхронизация; null - не вошли или она выключена. */
  onMember: (account: string | null) => void
  /** Что нужно входу по почте: своё на этом компьютере и файлы прежнего аккаунта. */
  own: {
    tracker: { book: CloudBook; boardCount: () => number }
    secrets: { readonly aliveCount: number }
    artifacts: { count: () => number }
    /** Скачать файлы, которых здесь нет: ключ нового аккаунта их уже не откроет; сколько не вышло. */
    gatherFiles: () => Promise<number>
  }
}): Promise<CloudRuntime> => {
  const keys = new CloudKeys(await Vault.load(join(setup.dataDir, 'cloud.vault'), ELECTRON_CIPHER))
  const watch: { account: AccountService | null } = { account: null }
  const tellMember = (cloud: CloudState, account: AccountState | undefined) => {
    const isIn = account?.step.kind === 'signedIn' && !account.loss && cloud.status !== 'off'

    setup.onMember(isIn ? cloud.accountId : null)
  }
  const cloud = await CloudService.load({
    keys,
    file: new JsonFile<StoredCloud>(join(setup.dataDir, 'cloud.json')),
    book: new CloudBooks(setup.books),
    transportFor: (signer) => httpTransport(cloudUrl(), signer),
    partsFor: (signer) => httpParts(cloudUrl(), signer),
    pagesFor: (signer) => httpPages(cloudUrl(), signer, httpParts(cloudUrl(), signer)),
    onPages: setup.onPages,
    onState: (state) => {
      broadcast('cloud:changed', state)
      watch.account?.cloudChanged(state)
      tellMember(state, watch.account?.state())
    },
    revealKey: (key) => revealAccountKey(setup.getWindow, key),
    confirmSwitch: (from, to) => confirmAccountSwitch(setup.getWindow, from, to),
    enabledByDefault: cloudOnByDefault(),
    onSynced: setup.watcher.synced,
    onStale: setup.watcher.stale,
    onLocal: setup.watcher.local,
  })
  const account = await AccountService.load({
    cloud,
    keys,
    file: new JsonFile<StoredAccount>(join(setup.dataDir, 'account.json'), { mode: 0o600 }),
    guest: (device, life) => guestClient(cloudUrl(), device, life),
    member: (own, device) => memberClient(cloudUrl(), own, device),
    device: deviceInfo,
    holdings: () => ({
      boards: setup.own.tracker.boardCount(),
      secrets: setup.own.secrets.aliveCount,
      artifacts: setup.own.artifacts.count(),
    }),
    isBoards: (book) => book === setup.own.tracker.book,
    gatherFiles: setup.own.gatherFiles,
    confirmJoin: (email, merge, holdings) =>
      confirmAccountJoin(setup.getWindow, email, merge, holdings),
    confirmComputer: (name, number, signal) =>
      confirmNewComputer(setup.getWindow, name, number, signal),
    confirmDelete: (email) => confirmAccountDelete(setup.getWindow, email),
    onState: (state) => {
      broadcast('account:changed', state)
      tellMember(cloud.state(), state)
    },
  })

  watch.account = account
  account.cloudChanged(cloud.state())
  tellMember(cloud.state(), account.state())

  // Проснулся компьютер: за сон другой мог что-то отметить - сверка заново.
  const handleResume = () => cloud.wake()

  powerMonitor.on('resume', handleResume)

  return {
    cloud,
    account,
    shutdown: async () => {
      powerMonitor.off('resume', handleResume)
      account.close()
      await cloud.close()
    },
  }
}
