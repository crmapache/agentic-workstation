import type { CodexCatalog } from '../catalog/codex-catalog'
import { locateCodexCli } from '../cli/codex-locator'
import type { HarnessRuntime } from '../../project-harness/harness-runtime'
import { CodexIsolation } from './codex-isolation'
import { CodexTokens } from './codex-tokens'
import { SignInCatalogs } from './sign-in-catalogs'

/** Что Codex без личного слоя берёт у панели Codex: её процессы-каталоги. */
export type IsolationCatalogs = {
  /** Свой аккаунт в работе: его вход отдаёт журнальный каталог - процесс у него уже есть. */
  own: () => string
  journals: CodexCatalog
  catalogOf: (accountId: string) => CodexCatalog
}

export const codexIsolationOf = (
  runtime: HarnessRuntime,
  version: string,
  { own, journals, catalogOf }: IsolationCatalogs,
): CodexIsolation => {
  const signIns = new SignInCatalogs(catalogOf)

  return new CodexIsolation(runtime, {
    cli: () => locateCodexCli(),
    tokens: new CodexTokens((accountId) =>
      accountId === own() ? journals : signIns.of(accountId),
    ),
    children: (threadId, projectPath) => journals.children(threadId, projectPath),
    version,
    signIns,
  })
}
