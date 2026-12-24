import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { SecretDraft, SecretsView } from '@shared/secrets'

import { Vault } from '../storage/vault'
import type { VaultCipher } from '../storage/vault'
import { ProjectPlaces } from '../workspace/project-places'
import { SecretAccess } from './secret-access'
import { SecretBook } from './secret-book'
import { SecretClipboard } from './secret-clipboard'
import { SecretsService } from './secrets-service'

/** Проекты для проверок хранилища: Home, проект с origin и проект без git. */
export const HOME = '/home/aw'
export const APP = '/work/app'
export const OTHER = '/work/other'

/** Подставной шифр: переворачивает байты - на диске не должно быть открытого текста. */
export const REVERSING: VaultCipher = {
  available: () => true,
  encrypt: (text) => Buffer.from(text, 'utf8').reverse(),
  decrypt: (data) => Buffer.from(data).reverse().toString('utf8'),
}

/** Черновик входа на сайт: поля по умолчанию, остальное - из patch. */
export const loginDraft = (patch: Partial<SecretDraft> = {}): SecretDraft => ({
  id: null,
  scope: 'project',
  folder: null,
  kind: 'login',
  icon: null,
  title: 'GitHub',
  urls: ['https://github.com'],
  username: 'me@example.org',
  password: 'hunter2-Very$ecret',
  fields: [],
  vars: [],
  access: 'allow',
  ...patch,
})

/**
 * Хранилище на временной папке с настоящим файлом под подставным шифром: книга, места с
 * подставным origin, сервис окна, доступ ИИ, буфер в памяти и виды, ушедшие в окно.
 */
export const secretsKit = async (
  options: { now?: () => number; dir?: string; remotes?: Record<string, string> } = {},
) => {
  const dir = options.dir ?? (await mkdtemp(join(tmpdir(), 'aw-secrets-')))
  const now = options.now ?? Date.now
  const vault = await Vault.load(join(dir, 'secrets.vault'), REVERSING)
  const book = SecretBook.load(vault, now)
  const remotes = options.remotes ?? { [APP]: 'github.com/me/app' }
  const places = new ProjectPlaces(
    () => HOME,
    now,
    (path) => Promise.resolve(remotes[path] ?? null),
  )
  const clipboard = { text: '', cleared: 0 }
  const secretClipboard = new SecretClipboard(
    {
      write: (text) => {
        clipboard.text = text

        return Promise.resolve()
      },
      readText: () => Promise.resolve(clipboard.text),
      clear: () => {
        clipboard.text = ''
        clipboard.cleared += 1
      },
    },
    now,
  )
  const views: SecretsView[] = []
  const service = new SecretsService({
    book,
    places,
    clipboard: secretClipboard,
    openProjects: () => [APP],
    onView: (view) => views.push(view),
    now,
  })
  const access = new SecretAccess(service, now)
  /** Сохранить черновик в проекте и вернуть id: отказ - исключение. */
  const save = async (draft: SecretDraft, projectPath = APP) => {
    const outcome = await service.save(projectPath, draft)

    if (!outcome.ok || !outcome.id) throw new Error(`отказ ${outcome.ok ? 'без id' : outcome.code}`)

    return outcome.id
  }

  return { dir, vault, book, places, service, access, clipboard, views, save }
}
