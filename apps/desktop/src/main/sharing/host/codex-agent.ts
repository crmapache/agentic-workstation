import { join } from 'node:path'

import { isRecord } from '@shared/records'

import { THREAD_ID, isJournalName } from '../codex-journals'
import { parseAgentRequest } from '../guest-request'
import type { HostAgentStart } from '../host-desk'
import type { CodexCli } from '../../codex/cli/codex-locator'
import { connectorArgs, GATEWAY_TOKEN_ENV } from '../../codex/conversation/codex-connectors'
import { codexJournalPlace } from './codex-journal'
import { codexSpent } from './codex-meter'
import { nativeCodex } from './codex-native'
import { codexPlaces, codexRecipe } from './codex-recipe'
import { projectDir } from './empty-dirs'
import { HostProcess } from './host-process'
import { HostRefusal } from './host-refusal'
import { answerJournal } from './journal-desk'
import { translator } from './journal-tail'
import { mouthTo } from './tunnel-mouth'

export type CodexHostPlace = {
  /** Чистые профили ключей: папка в данных IDE. */
  root: string
  /** Codex аккаунта, которым делятся, и файл его входа; аккаунта больше нет - null. */
  account: (accountId: string) => Promise<{ cli: CodexCli; authFile: string } | null>
}

/** Вопрос гостя о журнале потока. */
const answerThread = async (
  place: CodexHostPlace,
  { key, channel, request }: HostAgentStart,
): Promise<void> => {
  const { threadId, name, guestDir } = request

  if (
    typeof threadId !== 'string' ||
    !THREAD_ID.test(threadId) ||
    !isJournalName(name, threadId) ||
    typeof guestDir !== 'string'
  ) {
    return channel.close({ reason: 'protocol', code: null })
  }

  const { home, hostDir } = await codexPlaces(join(place.root, key.id))
  const paths = [{ from: guestDir, to: projectDir(hostDir, guestDir) }]

  answerJournal(channel, request, codexJournalPlace(join(home, name), translator(paths)))
}

const journalOf = (value: unknown): { threadId: string; from: number } | null => {
  const { threadId, from } = isRecord(value) ? value : {}

  return typeof threadId === 'string' && THREAD_ID.test(threadId) && Number.isSafeInteger(from)
    ? { threadId, from: Math.max(0, from as number) }
    : null
}

/** Поднять Codex для гостя: туннели к его службам, чистый профиль, процесс за забором. */
export const startCodexAgent = async (
  place: CodexHostPlace,
  start: HostAgentStart,
): Promise<void> => {
  const { key, channel, request, spend, refusal } = start

  if (request['ask'] !== undefined) return answerThread(place, start)

  const asked = parseAgentRequest(request)
  const account = await place.account(key.accountId)
  const codex = account && (await nativeCodex(account.cli.binary))

  if (!asked) throw new HostRefusal('This version of the app cannot use the shared account.')
  if (!account || !codex) throw new HostRefusal('Codex is not available on the other computer.')

  const hands = asked.handsToken ? await mouthTo(start, 'hands') : null
  const gateway = asked.gateway ? await mouthTo(start, 'gateway') : null
  const entries = (gateway && asked.gateway?.servers) ?? []
  const recipe = await codexRecipe({
    codex,
    env: account.cli.env,
    root: join(place.root, key.id),
    authFile: account.authFile,
    hands: hands && { port: hands.port, token: asked.handsToken },
    connectors: {
      args: connectorArgs(
        entries.map((name) => ({
          name,
          url: `http://127.0.0.1:${gateway?.port ?? 0}/mcp/${name}`,
        })),
        [],
        { allowed: asked.gateway?.allowed },
      ),
      env: asked.gateway ? { [GATEWAY_TOKEN_ENV]: asked.gateway.token } : {},
      ports: gateway ? [gateway.port] : [],
    },
    journal: journalOf(request['journal']),
  })

  // Пока профиль готовился, ключ могли отозвать: процесс без канала гасить было бы некому.
  if (!channel.isOpen) return

  new HostProcess(channel, recipe, {
    onAgent: (message) => {
      const spent = codexSpent(message)

      if (spent) spend(spent)
    },
    refusal,
    lost: `The agent could not reach this computer. Update Codex on both computers to the same version: the other one has ${account.cli.version || 'an unknown one'}.`,
  })
}
