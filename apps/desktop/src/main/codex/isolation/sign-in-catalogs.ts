import type { CodexCatalog } from '../catalog/codex-catalog'

/**
 * Процессы-каталоги, которые отдают вход своих аккаунтов (codex-tokens.ts): по одному на аккаунт, на
 * котором сейчас идёт работа без личного слоя. Сам процесс поднимается по вопросу и гаснет без дела.
 */
export class SignInCatalogs {
  private readonly byAccount = new Map<string, CodexCatalog>()

  constructor(private readonly create: (accountId: string) => CodexCatalog) {}

  of(accountId: string): CodexCatalog {
    const known = this.byAccount.get(accountId)

    if (known) return known

    const catalog = this.create(accountId)

    this.byAccount.set(accountId, catalog)

    return catalog
  }

  /** Вход сменился: чей каталог чей, решается заново, прежние процессы гаснут. */
  reset(): void {
    const catalogs = [...this.byAccount.values()]

    this.byAccount.clear()
    for (const catalog of catalogs) catalog.reset()
  }

  async dispose(): Promise<void> {
    await Promise.all([...this.byAccount.values()].map((catalog) => catalog.dispose()))
  }
}
