import type { VaultSources } from '../bridge/desk-ports'
import { loginDraft, secretsKit } from '../../secrets/secret-test-kit'
import { PROJECT_PATH } from './fake-scenarios'

/**
 * Хранилище для тестов моста (ADR 0260): настоящая книга и SecretsService на временной папке под
 * подставным шифром - проверка записи и потолки те же, что у окна. Вызовы - в calls.
 */
export const fakeVault = async () => {
  const kit = await secretsKit({ remotes: {} })
  const calls: string[] = []
  const sources: VaultSources = {
    view: (path) => {
      calls.push('view')

      return kit.service.view(path)
    },
    save: (path, draft) => {
      calls.push('save')

      return kit.service.save(path, draft)
    },
  }

  return { kit, calls, sources, save: (draft = loginDraft()) => kit.save(draft, PROJECT_PATH) }
}
